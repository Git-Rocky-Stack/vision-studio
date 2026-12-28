"""A LoRA on a model whose weights are compressed (the default on NVIDIA cards).

Uses the real diffusers, PEFT and optimum-quanto on a tiny SD 1.5 layout. Its
attention blocks start and end with a convolution, and PEFT builds the LoRA
layer for one from the compressed layer's own class.
"""

import pathlib
import sys

import pytest

torch = pytest.importorskip("torch")
diffusers = pytest.importorskip("diffusers")
pytest.importorskip("peft")
pytest.importorskip("optimum.quanto")

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.accelerator import _quantize_module  # type: ignore[import-not-found]
from foundry.lora import loras_applied

BLOCK = "lora_unet_down_blocks_0_attentions_0_"


def tiny_pipeline():
    torch.manual_seed(0)
    unet = diffusers.UNet2DConditionModel(
        sample_size=8, in_channels=4, out_channels=4, layers_per_block=1,
        block_out_channels=(32, 64), norm_num_groups=8, attention_head_dim=8, cross_attention_dim=32,
        down_block_types=("CrossAttnDownBlock2D", "DownBlock2D"),
        up_block_types=("UpBlock2D", "CrossAttnUpBlock2D"))
    return diffusers.StableDiffusionPipeline(
        vae=None, text_encoder=None, tokenizer=None, unet=unet,
        scheduler=diffusers.DDIMScheduler(), safety_checker=None, feature_extractor=None,
        requires_safety_checker=False)


@pytest.fixture
def lora(tmp_path):
    from safetensors.torch import save_file

    torch.manual_seed(1)
    path = tmp_path / "style.safetensors"
    save_file({
        BLOCK + "proj_in.lora_down.weight": torch.randn(4, 32, 1, 1),
        BLOCK + "proj_in.lora_up.weight": torch.randn(32, 4, 1, 1),
        BLOCK + "proj_in.alpha": torch.tensor(4.0),
        BLOCK + "transformer_blocks_0_attn2_to_k.lora_down.weight": torch.randn(4, 32),
        BLOCK + "transformer_blocks_0_attn2_to_k.lora_up.weight": torch.randn(32, 4),
        BLOCK + "transformer_blocks_0_attn2_to_k.alpha": torch.tensor(4.0),
    }, str(path))
    return {"id": "style", "locations": [str(path)]}


def predict(pipeline):
    torch.manual_seed(2)
    with torch.no_grad():
        return pipeline.unet(torch.randn(1, 4, 8, 8), 10, torch.randn(1, 5, 32)).sample


@pytest.mark.parametrize("method", ["int8", "fp8"])
def test_a_lora_changes_the_picture_and_leaves_the_model_as_it_was(lora, method):
    selection, find = [{"id": "style", "weight": 1.0}], lambda _id: lora
    uncompressed = tiny_pipeline()
    with loras_applied(uncompressed, selection, find) as result:
        assert result == {"applied": selection, "skipped": []}
        plain = predict(uncompressed)

    pipeline = tiny_pipeline()
    _quantize_module(pipeline.unet, method)
    base = predict(pipeline)
    with loras_applied(pipeline, selection, find) as result:
        assert result == {"applied": selection, "skipped": []}
        compressed = predict(pipeline)
    effect = (compressed - base).abs().mean()
    assert effect > 0.01
    assert (compressed - plain).abs().mean() < effect / 4  # the same change, to within the compression
    assert torch.equal(predict(pipeline), base)
