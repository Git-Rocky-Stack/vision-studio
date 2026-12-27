"""Prompt weights through real diffusers pipelines: tiny, random and on the CPU.

Every text-to-image and text-to-video family the runtime resolver can load is
here, because each hands its text encoders' output over in its own layout.
"""
import inspect
import pathlib
import sys

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

torch = pytest.importorskip("torch")
diffusers = pytest.importorskip("diffusers")
transformers = pytest.importorskip("transformers")

from foundry.runtime_resolver import PIPELINE_BY_FAMILY  # noqa: E402
from utils import prompt_weights  # noqa: E402
from utils.prompt_weights import apply_prompt_weights, clip_skip_supported  # noqa: E402

CHARS = [chr(code) for code in range(33, 127)]


def _clip_tokenizer():
    vocab = {}
    for token in [*CHARS, *(f"{char}</w>" for char in CHARS), "re", "red</w>", "<|startoftext|>", "<|endoftext|>"]:
        vocab.setdefault(token, len(vocab))
    return transformers.CLIPTokenizer(vocab=vocab, merges=[("r", "e"), ("re", "d</w>")], model_max_length=77)


def _t5_tokenizer():
    pieces = [("<pad>", 0.0), ("</s>", 0.0), ("<unk>", 0.0), ("▁", -2.0), ("▁a", -1.0), ("▁red", -1.0)]
    return transformers.T5Tokenizer(vocab=pieces + [(char, -3.0) for char in CHARS], extra_ids=0)


def _clip(cls=None, hidden=32):
    tokenizer = _clip_tokenizer()
    config = transformers.CLIPTextConfig(
        vocab_size=len(tokenizer), hidden_size=hidden, intermediate_size=37, projection_dim=32,
        num_hidden_layers=3, num_attention_heads=4, max_position_embeddings=77,
        bos_token_id=tokenizer.bos_token_id, eos_token_id=tokenizer.eos_token_id,
        pad_token_id=tokenizer.pad_token_id)
    return (cls or transformers.CLIPTextModel)(config), tokenizer


def _t5(d_model=32):
    tokenizer = _t5_tokenizer()
    config = transformers.T5Config(
        vocab_size=len(tokenizer), d_model=d_model, d_kv=8, d_ff=37, num_layers=2, num_heads=4)
    return transformers.T5EncoderModel(config), tokenizer


def _vae(latent_channels=4, **config):
    return diffusers.AutoencoderKL(
        block_out_channels=(32, 64), in_channels=3, out_channels=3, latent_channels=latent_channels,
        down_block_types=("DownEncoderBlock2D",) * 2, up_block_types=("UpDecoderBlock2D",) * 2, **config)


def _unet(cross_attention_dim=32, **config):
    return diffusers.UNet2DConditionModel(
        block_out_channels=(32, 64), layers_per_block=1, sample_size=32, in_channels=4, out_channels=4,
        down_block_types=("DownBlock2D", "CrossAttnDownBlock2D"),
        up_block_types=("CrossAttnUpBlock2D", "UpBlock2D"),
        cross_attention_dim=cross_attention_dim, **config)


def _sd15():
    text_encoder, tokenizer = _clip()
    return diffusers.StableDiffusionPipeline(
        vae=_vae(), text_encoder=text_encoder, tokenizer=tokenizer, unet=_unet(),
        scheduler=diffusers.DDIMScheduler(), safety_checker=None, feature_extractor=None,
        requires_safety_checker=False)


def _sdxl():
    text_encoder, tokenizer = _clip()
    text_encoder_2, tokenizer_2 = _clip(transformers.CLIPTextModelWithProjection)
    unet = _unet(
        64, attention_head_dim=(2, 4), use_linear_projection=True, addition_embed_type="text_time",
        addition_time_embed_dim=8, transformer_layers_per_block=(1, 2),
        projection_class_embeddings_input_dim=80)
    return diffusers.StableDiffusionXLPipeline(
        vae=_vae(), text_encoder=text_encoder, text_encoder_2=text_encoder_2, tokenizer=tokenizer,
        tokenizer_2=tokenizer_2, unet=unet, scheduler=diffusers.EulerDiscreteScheduler())


def _sd35():
    text_encoder, tokenizer = _clip(transformers.CLIPTextModelWithProjection)
    text_encoder_2, tokenizer_2 = _clip(transformers.CLIPTextModelWithProjection)
    text_encoder_3, tokenizer_3 = _t5(64)
    transformer = diffusers.SD3Transformer2DModel(
        sample_size=32, patch_size=1, in_channels=4, out_channels=4, num_layers=1, attention_head_dim=8,
        num_attention_heads=4, caption_projection_dim=32, joint_attention_dim=64, pooled_projection_dim=64)
    return diffusers.StableDiffusion3Pipeline(
        transformer=transformer, scheduler=diffusers.FlowMatchEulerDiscreteScheduler(), vae=_vae(),
        text_encoder=text_encoder, tokenizer=tokenizer, text_encoder_2=text_encoder_2,
        tokenizer_2=tokenizer_2, text_encoder_3=text_encoder_3, tokenizer_3=tokenizer_3)


def _flux():
    text_encoder, tokenizer = _clip()
    text_encoder_2, tokenizer_2 = _t5()
    transformer = diffusers.FluxTransformer2DModel(
        patch_size=1, in_channels=4, num_layers=1, num_single_layers=1, attention_head_dim=16,
        num_attention_heads=2, joint_attention_dim=32, pooled_projection_dim=32, axes_dims_rope=(4, 4, 8))
    return diffusers.FluxPipeline(
        scheduler=diffusers.FlowMatchEulerDiscreteScheduler(),
        vae=_vae(1, use_quant_conv=False, use_post_quant_conv=False, shift_factor=0.0, scaling_factor=1.0),
        text_encoder=text_encoder, tokenizer=tokenizer, text_encoder_2=text_encoder_2,
        tokenizer_2=tokenizer_2, transformer=transformer)


def _ltx():
    text_encoder, tokenizer = _t5()
    transformer = diffusers.LTXVideoTransformer3DModel(
        in_channels=8, out_channels=8, patch_size=1, patch_size_t=1, num_attention_heads=4,
        attention_head_dim=8, cross_attention_dim=32, num_layers=1, caption_channels=32)
    vae = diffusers.AutoencoderKLLTXVideo(
        in_channels=3, out_channels=3, latent_channels=8, block_out_channels=(8, 8, 8, 8),
        decoder_block_out_channels=(8, 8, 8, 8), layers_per_block=(1, 1, 1, 1, 1),
        decoder_layers_per_block=(1, 1, 1, 1, 1), spatio_temporal_scaling=(True, True, False, False),
        decoder_spatio_temporal_scaling=(True, True, False, False),
        decoder_inject_noise=(False, False, False, False, False), upsample_residual=(False,) * 4,
        upsample_factor=(1,) * 4, timestep_conditioning=False, patch_size=1, patch_size_t=1,
        encoder_causal=True, decoder_causal=False)
    return diffusers.LTXPipeline(
        scheduler=diffusers.FlowMatchEulerDiscreteScheduler(), vae=vae, text_encoder=text_encoder,
        tokenizer=tokenizer, transformer=transformer)


def _animatediff():
    text_encoder, tokenizer = _clip()
    adapter = diffusers.MotionAdapter(
        block_out_channels=(32, 64), motion_layers_per_block=1, motion_norm_num_groups=2,
        motion_num_attention_heads=4)
    return diffusers.AnimateDiffPipeline(
        vae=_vae(), text_encoder=text_encoder, tokenizer=tokenizer, unet=_unet(), motion_adapter=adapter,
        scheduler=diffusers.DDIMScheduler(beta_schedule="linear", clip_sample=False))


IMAGE = {"width": 64, "height": 64, "guidance_scale": 5.0}
VIDEO = {**IMAGE, "num_frames": 2}
# family -> (pipeline, call options, where the third token sits: "a red a" is
# [start, a, red] to CLIP and [a, red] to T5)
FAMILIES = {
    "sd15": (_sd15, IMAGE, [2]),
    "sdxl": (_sdxl, IMAGE, [2]),
    "sd35": (_sd35, IMAGE, [2, 77 + 1]),
    "flux": (_flux, IMAGE, [1]),
    "ltx": (_ltx, {**VIDEO, "num_frames": 9}, [1]),
    "animatediff": (_animatediff, VIDEO, [2]),
}


def _ready(build):
    """As from_pretrained leaves it: in eval mode, so without T5's dropout."""
    torch.manual_seed(0)
    pipeline = build()
    pipeline.set_progress_bar_config(disable=True)
    for component in pipeline.components.values():
        if isinstance(component, torch.nn.Module):
            component.eval()
    return pipeline


@pytest.fixture(scope="module", params=FAMILIES)
def family(request):
    build, options, red = FAMILIES[request.param]
    return request.param, _ready(build), options, red


def _run(pipeline, options, encode=apply_prompt_weights, **prompts):
    kwargs = {**options, **prompts, "num_inference_steps": 2, "output_type": "latent",
              "generator": torch.Generator("cpu").manual_seed(0)}
    with torch.inference_mode():
        output = pipeline(**encode(pipeline, kwargs))
    return (output.images if hasattr(output, "images") else output.frames).float()


def test_every_family_that_reads_a_prompt_is_covered():
    # Stable Video Diffusion has no text encoder.
    assert set(FAMILIES) == {name for name, _ in PIPELINE_BY_FAMILY} - {"svd"}


def test_weighs_the_marked_word_and_no_other(family):
    _, pipeline, _, red = family
    with torch.inference_mode():
        encoded = apply_prompt_weights(pipeline, {"prompt": "a (red:1.5) a"})
        plain = prompt_weights._encode_weighted(pipeline, "a red a", [1.0] * 7, None)
        empty = prompt_weights._encode_weighted(pipeline, "", [], None)["prompt_embeds"]
    assert "prompt" not in encoded
    before, after = plain["prompt_embeds"], encoded["prompt_embeds"]
    changed = (after != before).any(dim=-1)[0].nonzero().flatten().tolist()
    assert changed == red
    expected = empty[:, red] + 1.5 * (before[:, red] - empty[:, red])
    torch.testing.assert_close(after[:, red], expected)


def test_a_weight_changes_the_output(family):
    _, pipeline, options, _ = family
    plain = _run(pipeline, options, prompt="a red a")
    assert not torch.allclose(_run(pipeline, options, prompt="a (red:1.8) a"), plain)
    assert not torch.allclose(
        _run(pipeline, options, prompt="a [red] a"), _run(pipeline, options, prompt="a (red) a"))


def test_an_encoded_prompt_renders_what_its_text_does(family):
    """Pooled vectors, masks and CFG all arrive as they do from plain text."""
    _, pipeline, options, _ = family

    def encoded(pipe, kwargs):
        text = kwargs.pop("prompt")
        return {**kwargs, **prompt_weights._encode_weighted(pipe, text, [1.0] * len(text), None)}

    prompts = {"prompt": "a red a", "negative_prompt": "a"}
    torch.testing.assert_close(
        _run(pipeline, options, encode=encoded, **prompts), _run(pipeline, options, **prompts),
        rtol=1e-3, atol=1e-3)


def test_marks_that_weigh_nothing_leave_the_run_alone(family):
    _, pipeline, options, _ = family
    kwargs = apply_prompt_weights(pipeline, {"prompt": "a (red:1) \\(a\\)", "negative_prompt": None})
    assert kwargs == {"prompt": "a red (a)", "negative_prompt": None}


def test_weighs_the_negative_prompt(family):
    name, pipeline, options, _ = family
    plain = _run(pipeline, options, prompt="a", negative_prompt="a red a")
    weighted = _run(pipeline, options, prompt="a", negative_prompt="a (red:1.8) a")
    # FLUX is guided by distillation: a negative prompt changes nothing there.
    assert torch.equal(weighted, plain) is (name == "flux")


def test_both_prompts_weighted_at_once(family):
    _, pipeline, options, _ = family
    both = _run(pipeline, options, prompt="a (red:1.8) a", negative_prompt="[red]")
    one = _run(pipeline, options, prompt="a red a", negative_prompt="red")
    assert not torch.allclose(both, one)


def test_clip_skip_still_picks_the_layer():
    pipeline = _ready(_sd15)
    with torch.inference_mode(), clip_skip_supported(pipeline):
        last = apply_prompt_weights(pipeline, {"prompt": "a (red:1.5) a"})
        skipped = apply_prompt_weights(pipeline, {"prompt": "a (red:1.5) a", "clip_skip": 1})
        reference, _ = pipeline.encode_prompt("a red a", "cpu", 1, False, clip_skip=1)
    assert not torch.allclose(skipped["prompt_embeds"], last["prompt_embeds"])
    torch.testing.assert_close(skipped["prompt_embeds"][:, 3:], reference[:, 3:])


def test_the_layers_are_still_counted_from_the_one_before_the_final_norm():
    """CLIP Skip and SDXL index ``hidden_states`` from the end."""
    text_encoder, tokenizer = _clip()
    with torch.inference_mode():
        output = text_encoder.eval()(tokenizer("a red a", return_tensors="pt").input_ids, output_hidden_states=True)
        norm = getattr(text_encoder, "text_model", text_encoder).final_layer_norm
        last_layer = norm(output.hidden_states[-1])
    assert len(output.hidden_states) == text_encoder.config.num_hidden_layers + 1
    torch.testing.assert_close(last_layer, output.last_hidden_state)


def test_a_word_past_the_limit_is_dropped_as_before():
    pipeline = _ready(_sd15)
    with torch.inference_mode():
        kwargs = apply_prompt_weights(pipeline, {"prompt": "a " * 90 + "(red:1.5)"})
        plain, _ = pipeline.encode_prompt("a " * 90 + "red", "cpu", 1, False)
    torch.testing.assert_close(kwargs["prompt_embeds"], plain)


# --- through the generators --------------------------------------------------------

def _image_generator(monkeypatch, tmp_path, pipeline, architecture="sd15"):
    from utils import direct_generator

    generator = direct_generator.DirectGenerator(str(tmp_path / "models"), str(tmp_path / "out"))
    generator.device = "cpu"
    monkeypatch.setattr(generator, "load_model", lambda *args, **kwargs: pipeline)
    monkeypatch.setattr(direct_generator, "_resolve_record", lambda _id: {"base_architecture": architecture})

    def render(prompt, negative_prompt="", clip_skip=1):
        output_dir = tmp_path / "job"
        output_dir.mkdir(exist_ok=True)
        generator._generate_sync(
            prompt, negative_prompt, 64, 64, 2, 5.0, 0, "tiny", "Euler", lambda *args: None,
            str(output_dir), clip_skip=clip_skip)
        return (output_dir / "generated.png").read_bytes()

    return render


def test_the_image_generator_applies_the_weights(monkeypatch, tmp_path):
    render = _image_generator(monkeypatch, tmp_path, _ready(_sd15))
    plain = render("a red a", "red")
    assert render("a red a", "red") == plain
    assert render("a (red:1.8) a", "red") != plain
    assert render("a red a", "(red:1.8)") != plain


def test_the_image_generator_applies_clip_skip(monkeypatch, tmp_path):
    """transformers 5 has no ``CLIPTextModel.text_model``, which diffusers reads for it."""
    pipeline = _ready(_sd15)
    render = _image_generator(monkeypatch, tmp_path, pipeline)
    skipped = render("a red a", clip_skip=2)
    assert skipped != render("a red a")
    assert render("a (red:1.8) a", clip_skip=2) != skipped
    # diffusers' LoRA loader asks for this attribute to tell the two layouts apart.
    assert hasattr(pipeline.text_encoder, "text_model") == hasattr(_clip()[0], "text_model")


def test_the_video_generator_applies_the_weights(monkeypatch, tmp_path):
    from utils import direct_video_generator

    pipeline = _ready(_ltx)
    generator = direct_video_generator.DirectVideoGenerator(str(tmp_path / "models"), str(tmp_path / "out"))
    generator.device = "cpu"
    monkeypatch.setattr(generator, "load_model", lambda *args, **kwargs: pipeline)
    clips = []
    monkeypatch.setattr(generator, "_export_frames_to_video", lambda frames, *args, **kwargs: clips.append(frames))

    for prompt in ("a red a", "a red a", "a (red:1.8) a"):
        generator._generate_sync(
            prompt, None, 64, 64, 12, 1, 2, "ltx-video", 0, str(tmp_path))

    plain, again, weighted = ([frame.tobytes() for frame in clip] for clip in clips)
    assert plain == again
    assert weighted != plain


def _pipeline_classes():
    from diffusers.pipelines import auto_pipeline
    from guided.pipelines import _CONTROLNET_VARIANT_CLASSES

    names = {entry.pipeline_class for entry in PIPELINE_BY_FAMILY.values()} | set(_CONTROLNET_VARIANT_CLASSES.values())
    # What from_pipe derives for a guided run.
    for mapping in (auto_pipeline.AUTO_IMAGE2IMAGE_PIPELINES_MAPPING, auto_pipeline.AUTO_INPAINT_PIPELINES_MAPPING,
                    auto_pipeline.AUTO_TEXT2IMAGE_PIPELINES_MAPPING):
        for family in ("stable-diffusion", "stable-diffusion-xl", "stable-diffusion-3", "flux"):
            for key in (family, f"{family}-controlnet"):
                if key in mapping:
                    names.add(mapping[key].__name__)
    return sorted(names - {"StableVideoDiffusionPipeline"})


@pytest.mark.parametrize("name", _pipeline_classes())
def test_every_pipeline_the_app_can_build_takes_what_the_encoder_returns(name):
    pipeline = getattr(diffusers, name)
    encode = inspect.signature(pipeline.encode_prompt).parameters
    call = inspect.signature(pipeline.__call__).parameters

    expected = {"prompt_embeds"}
    if "prompt_2" in encode:
        expected.add("pooled_prompt_embeds")
    if "prompt_attention_mask" in encode:
        expected.add("prompt_attention_mask")
    if "do_classifier_free_guidance" in encode:  # all but FLUX
        expected |= {f"negative_{key}" for key in expected}
    assert expected <= set(call)
    assert call["prompt"].default is None
