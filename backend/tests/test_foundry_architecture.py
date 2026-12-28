"""Which base model a weights file belongs to, from its header alone.

Key names and shapes are taken from published files (named in each case).
"""

import pathlib
import sys
import unittest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.architecture import (  # type: ignore[import-not-found]
    checkpoint_family,
    lora_family,
    pipeline_family,
)

UNET = "model.diffusion_model."


def header(tensors, dtype="F16"):
    return {name: {"dtype": dtype, "shape": shape} for name, shape in tensors.items()}


def unet_checkpoint(context, conditioner, channels=4, extra=None):
    return header({
        UNET + "input_blocks.0.0.weight": [320, channels, 3, 3],
        UNET + "input_blocks.4.1.transformer_blocks.0.attn1.to_k.weight": [640, 640],
        UNET + "input_blocks.4.1.transformer_blocks.0.attn2.to_k.weight": [640, context],
        "first_stage_model.decoder.conv_in.weight": [512, 4, 3, 3],
        conditioner: [77, 768],
        **(extra or {}),
    })


SD15 = unet_checkpoint(768, "cond_stage_model.transformer.text_model.embeddings.position_embedding.weight")
SDXL = unet_checkpoint(2048, "conditioner.embedders.1.model.positional_embedding")


def flux(prefix="", image_channels=64, **extra):
    return header({
        prefix + "img_in.weight": [3072, image_channels],
        prefix + "vector_in.in_layer.weight": [3072, 768],
        prefix + "double_blocks.0.img_attn.qkv.weight": [9216, 3072],
        prefix + "single_blocks.0.linear1.weight": [21504, 3072],
        **extra,
    })


class CheckpointFamilyTests(unittest.TestCase):
    def test_stable_diffusion(self):
        self.assertEqual(checkpoint_family(SD15), "sd15")   # DreamShaper 8, SD 1.5
        self.assertEqual(checkpoint_family(SDXL), "sdxl")   # Juggernaut XL v9, Pony V6

    def test_flux_bare_and_all_in_one(self):
        self.assertEqual(checkpoint_family(flux()), "flux")            # flux1-dev
        self.assertEqual(checkpoint_family(flux(UNET)), "flux")        # Comfy-Org flux1-dev-fp8

    def test_a_layout_no_pipeline_here_loads_is_not_guessed(self):
        cases = {
            "SD 2.1": unet_checkpoint(1024, "cond_stage_model.model.transformer.resblocks.0.attn.in_proj_weight"),
            "SDXL refiner": unet_checkpoint(1280, "conditioner.embedders.0.model.positional_embedding"),
            "SD 1.5 inpainting": unet_checkpoint(
                768, "cond_stage_model.transformer.text_model.embeddings.position_ids", channels=9),
            "FLUX.1 Fill": flux(image_channels=384),
            "FLUX.2": header({"img_in.weight": [6144, 128], "double_blocks.0.img_attn.qkv.weight": [18432, 6144],
                              "single_blocks.0.linear1.weight": [55296, 6144]}),
            "Chroma": header({"img_in.weight": [3072, 64], "distilled_guidance_layer.in_proj.weight": [5120, 64],
                              "double_blocks.0.img_attn.qkv.weight": [9216, 3072],
                              "single_blocks.0.linear1.weight": [21504, 3072]}),
            "SD 3.5": header({UNET + "joint_blocks.0.x_block.attn.qkv.weight": [7296, 2432]}),
            "a UNet with no text encoders": header({
                UNET + "input_blocks.0.0.weight": [320, 4, 3, 3],
                UNET + "input_blocks.4.1.transformer_blocks.0.attn2.to_k.weight": [640, 2048]}),
            "nothing": {},
        }
        for name, value in cases.items():
            with self.subTest(name):
                self.assertIsNone(checkpoint_family(value))

    def test_a_file_quantized_for_another_loader_is_not_offered(self):
        # Plain from_single_file would read the packed weights as pictures of noise.
        for marker in ("scaled_fp8", "double_blocks.0.img_attn.qkv.scale_weight",
                       "double_blocks.0.img_attn.qkv.weight.quant_state.bitsandbytes__nf4",
                       "double_blocks.0.img_attn.qkv.comfy_quant"):
            with self.subTest(marker):
                self.assertIsNone(checkpoint_family(flux(**{marker: [1]})))

    def test_stable_video_diffusion_is_named_so_the_refusal_can_say_why(self):
        svd = unet_checkpoint(1024, "conditioner.embedders.0.open_clip.model.positional_embedding", channels=8,
                              extra={UNET + "input_blocks.1.0.time_stack.in_layers.0.weight": [320]})
        self.assertEqual(checkpoint_family(svd), "svd")


class LoraFamilyTests(unittest.TestCase):
    def test_kohya_unet_loras_by_text_width(self):
        def lora(width):
            return header({
                "lora_unet_down_blocks_1_attentions_0_transformer_blocks_0_attn1_to_k.lora_down.weight": [8, 640],
                "lora_unet_down_blocks_1_attentions_0_transformer_blocks_0_attn2_to_k.lora_down.weight": [8, width],
                "lora_unet_down_blocks_1_attentions_0_transformer_blocks_0_attn2_to_k.lora_up.weight": [640, 8],
            })
        self.assertEqual(lora_family(lora(768)), "sd15")    # sd15-monet-lora
        self.assertEqual(lora_family(lora(2048)), "sdxl")   # pixel-art-xl
        self.assertIsNone(lora_family(lora(1024)))          # SD 2.x

    def test_diffusers_unet_loras(self):
        for key in ("unet.down_blocks.1.attentions.0.transformer_blocks.0.attn2.to_k.lora_A.weight",
                    "unet.down_blocks.1.attentions.0.transformer_blocks.0.attn2.to_k.lora.down.weight",
                    "unet.down_blocks.1.attentions.0.transformer_blocks.0.attn2.processor.to_k_lora.down.weight"):
            with self.subTest(key):
                self.assertEqual(lora_family(header({key: [4, 2048]})), "sdxl")

    def test_a_unet_lora_that_never_touches_text_keeps_the_shared_label(self):
        self.assertEqual(lora_family(header({
            "lora_unet_input_blocks_1_0_emb_layers_1.lora_down.weight": [8, 1280]})), "sd-unet-family")
        self.assertEqual(lora_family(header({
            "lora_te2_text_model_encoder_layers_0_mlp_fc1.lora_down.weight": [8, 1280]})), "sdxl")

    def test_flux(self):
        cases = {
            "kohya": {"lora_unet_double_blocks_0_img_attn_proj.lora_down.weight": [16, 3072],
                      "lora_unet_single_blocks_37_linear1.lora_up.weight": [21504, 16]},
            "ai-toolkit": {"transformer.single_transformer_blocks.0.attn.to_k.lora_A.weight": [16, 3072]},
            "XLabs": {"double_blocks.0.processor.qkv_lora1.down.weight": [16, 3072]},
            "BFL": {"double_blocks.0.img_attn.qkv.lora_A.weight": [128, 3072]},
        }
        for name, tensors in cases.items():
            with self.subTest(name):
                self.assertEqual(lora_family(header(tensors)), "flux")

    def test_sd35(self):
        for width in (1536, 2432):
            for tensors in (
                {"transformer.transformer_blocks.0.attn.add_k_proj.lora_A.weight": [16, width]},
                {"transformer.transformer_blocks.0.attn.to_k.lora_A.weight": [16, width]},  # Shakker-Labs
                {"lora_unet_joint_blocks_0_context_block_attn_qkv.lora_down.weight": [32, width],
                 "lora_unet_joint_blocks_0_context_block_mlp_fc2.lora_down.weight": [32, 4 * width]},
            ):
                with self.subTest(next(iter(tensors)), width=width):
                    self.assertEqual(lora_family(header(tensors)), "sd35")

    def test_an_adapter_the_loader_cannot_read_is_not_named(self):
        # LoKr and LoHa files carry kohya names but no down/up pair.
        self.assertIsNone(lora_family(header({
            "lora_unet_down_blocks_1_attentions_0_transformer_blocks_0_attn2_to_k.lokr_w1": [8, 8]})))

    def test_other_transformers_are_not_mistaken_for_flux(self):
        cases = {
            "FLUX.2 dev": {"lora_unet_double_blocks_0_img_attn_qkv.lora_down.weight": [16, 6144]},
            "FLUX.2 klein 4B": {"lora_unet_double_blocks_0_img_attn_qkv.lora_down.weight": [16, 3072],
                                "lora_unet_single_blocks_0_linear1.lora_up.weight": [27648, 16]},
            "FLUX.2 diffusers": {"transformer.single_transformer_blocks.0.attn.to_qkv_mlp_proj.lora_A.weight": [16, 3072]},
            "HunyuanVideo": {"lora_unet_double_blocks_19_img_attn_qkv.lora_down.weight": [16, 3072]},
            "Qwen-Image": {"transformer.transformer_blocks.0.attn.add_k_proj.lora_A.weight": [16, 3072]},
            "Wan": {"lora_unet_blocks_0_cross_attn_k.lora_down.weight": [16, 5120]},
            "not a LoRA": {"model.diffusion_model.out.2.bias": [4]},
        }
        for name, tensors in cases.items():
            with self.subTest(name):
                self.assertIsNone(lora_family(header(tensors)))


class PipelineFamilyTests(unittest.TestCase):
    def test_reads_the_class_of_a_diffusers_folder(self):
        self.assertEqual(pipeline_family({"_class_name": "StableDiffusionXLPipeline"}), "sdxl")
        self.assertEqual(pipeline_family({"_class_name": "StableVideoDiffusionPipeline"}), "svd")

    def test_stable_diffusion_2_shares_the_class_but_not_the_family(self):
        index = {"_class_name": "StableDiffusionPipeline"}
        self.assertEqual(pipeline_family(index, {"cross_attention_dim": 768}), "sd15")
        self.assertIsNone(pipeline_family(index, {"cross_attention_dim": 1024}))

    def test_a_class_the_app_does_not_ship_is_unknown(self):
        for index in ({"_class_name": "QwenImagePipeline"}, {"_class_name": "FluxFillPipeline"}, {}, [], None,
                      {"_class_name": ["StableDiffusionPipeline"]}):
            self.assertIsNone(pipeline_family(index))


if __name__ == "__main__":
    unittest.main()
