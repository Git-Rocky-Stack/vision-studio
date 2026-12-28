"""What a run sets up before the model starts, and puts back afterwards."""

import os
import pathlib
import sys
from types import SimpleNamespace

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.accelerator import AccelerationPlan, AccelerationSettings, apply_acceleration, resolve_acceleration  # noqa: E402
from foundry.runtime_resolver import _ladder  # noqa: E402
from utils.device import offloaded_afterwards  # noqa: E402
from utils.generation_size import fit_size  # noqa: E402


# --- picture and clip sizes ---------------------------------------------------

@pytest.mark.parametrize("family, asked, made", [
    ("ltx", (1920, 1080), (1920, 1056)),
    ("ltx", (768, 512), (768, 512)),
    ("sd35", (1000, 1368), (992, 1360)),
    ("flux", (1000, 1368), (992, 1360)),
    ("sdxl", (1000, 1368), (1000, 1368)),
    (None, (1000, 1368), (1000, 1368)),
    ("ltx", (256, 256), (256, 256)),  # the smallest size stays allowed
])
def test_a_size_fits_the_model(family, asked, made):
    assert fit_size(family, *asked) == made


# --- memory after a run -------------------------------------------------------

class _Offloaded:
    def __init__(self, hooks=("hook",)):
        self._all_hooks = list(hooks)
        self.freed = 0

    def maybe_free_model_hooks(self):
        self.freed += 1


def test_a_stopped_run_gives_the_gpu_back():
    pipeline = _Offloaded()
    with pytest.raises(KeyError):
        with offloaded_afterwards(pipeline, pipeline):
            raise KeyError("cancelled")
    assert pipeline.freed == 1


def test_a_guided_run_gives_the_gpu_back():
    # The variant shares the models but does not know they are offloaded.
    pipeline = _Offloaded()
    with offloaded_afterwards(pipeline, SimpleNamespace()):
        pass
    assert pipeline.freed == 1


def test_a_finished_run_is_left_to_diffusers():
    pipeline = _Offloaded()
    with offloaded_afterwards(pipeline, pipeline):
        pass
    assert pipeline.freed == 0


def test_a_model_that_stays_on_the_gpu_is_left_there():
    pipeline = _Offloaded(hooks=())
    with offloaded_afterwards(pipeline, SimpleNamespace()):
        pass
    assert pipeline.freed == 0


def test_a_failed_clean_up_does_not_hide_the_first_error():
    pipeline = _Offloaded()
    pipeline.maybe_free_model_hooks = lambda: 1 / 0
    with pytest.raises(KeyError):
        with offloaded_afterwards(pipeline, pipeline):
            raise KeyError("the real error")


# --- running out of memory ----------------------------------------------------

def test_only_steps_that_save_memory_are_tried():
    # fp16 is as big as bf16 (and turns FLUX and SD 3.5 into noise), and
    # sliced attention needs more memory than the fused attention in use.
    assert _ladder("fits") == ["offload:cpu", "vae:tiling"]
    assert _ladder("fits-with-offload") == ["vae:tiling"]


def _accel(setting, fit="fits-with-offload"):
    plan = SimpleNamespace(fit=fit, base_architecture="sdxl", precision="bf16", pipeline_class=None)
    profile = SimpleNamespace(gpu_available=True, supports_fp8=False, compute_major=8, compute_minor=9)
    return resolve_acceleration(
        plan, profile, AccelerationSettings(
            attention_slicing=setting, compile="off", quantization="off", tensorrt="off"))


def test_attention_is_sliced_only_when_asked():
    assert _accel("auto").attention_slicing is None
    assert "attention_slicing (not needed, SDPA uses less memory)" in _accel("auto").skipped
    assert _accel("on").attention_slicing == "max"
    assert _accel("off").attention_slicing is None


def test_a_model_without_sliceable_attention_says_so(monkeypatch):
    from foundry import accelerator

    monkeypatch.setattr(accelerator, "torch", SimpleNamespace())

    class Pipeline:
        """FLUX, SD 3.5, LTX, SVD: the call exists on every pipeline and does nothing."""
        components = {"transformer": object()}

        def enable_attention_slicing(self, _size):
            raise AssertionError("not called")

    report = apply_acceleration(Pipeline(), AccelerationPlan(sdpa=False, attention_slicing="max"), "flux")
    assert report.applied == []
    assert "attention_slicing (this model has none)" in report.skipped


# --- the real libraries -------------------------------------------------------

def _tiny_unet(diffusers):
    return diffusers.UNet2DConditionModel(
        sample_size=8, layers_per_block=1, block_out_channels=(32, 64), norm_num_groups=8,
        attention_head_dim=8, cross_attention_dim=32,
        down_block_types=("CrossAttnDownBlock2D", "DownBlock2D"),
        up_block_types=("UpBlock2D", "CrossAttnUpBlock2D"))


@pytest.mark.parametrize("method", [None, "int8", "fp8"])
def test_a_controlnet_run_leaves_the_loaded_model_as_it_was(method):
    torch = pytest.importorskip("torch")
    diffusers = pytest.importorskip("diffusers")
    pytest.importorskip("optimum.quanto")
    from foundry.accelerator import _quantize_module
    from guided.pipelines import derive_variant

    torch.manual_seed(0)
    size = dict(sample_size=8, patch_size=2, in_channels=4, out_channels=4, num_layers=1, attention_head_dim=8,
                num_attention_heads=4, joint_attention_dim=32, caption_projection_dim=32, pooled_projection_dim=64)
    transformer = diffusers.SD3Transformer2DModel(**size).to(torch.bfloat16)
    pipeline = diffusers.StableDiffusion3Pipeline(
        transformer=transformer, scheduler=diffusers.FlowMatchEulerDiscreteScheduler(), vae=None,
        text_encoder=None, tokenizer=None, text_encoder_2=None, tokenizer_2=None,
        text_encoder_3=None, tokenizer_3=None)
    if method:
        _quantize_module(transformer, method)

    def predict():
        torch.manual_seed(1)
        kind = torch.bfloat16
        with torch.no_grad():
            return transformer(torch.randn(1, 4, 8, 8, dtype=kind), torch.randn(1, 5, 32, dtype=kind),
                               torch.randn(1, 64, dtype=kind), torch.tensor([10])).sample

    before = predict()
    controlnet = diffusers.SD3ControlNetModel(**size).to(torch.bfloat16)
    variant = derive_variant(pipeline, "none", controlnet=controlnet, loader="sd3-controlnet")
    assert variant.transformer is transformer
    assert controlnet.dtype == transformer.dtype == torch.bfloat16
    assert torch.equal(predict(), before)


def test_reference_images_work_with_sliced_attention(tmp_path, monkeypatch):
    torch = pytest.importorskip("torch")
    diffusers = pytest.importorskip("diffusers")
    transformers = pytest.importorskip("transformers")
    from guided import ip_adapter
    from safetensors.torch import save_file

    unet = _tiny_unet(diffusers)
    pipeline = diffusers.StableDiffusionPipeline(
        vae=None, text_encoder=None, tokenizer=None, unet=unet, scheduler=diffusers.DDIMScheduler(),
        safety_checker=None, feature_extractor=None, requires_safety_checker=False)
    pipeline.enable_attention_slicing("max")
    sliced = {name: type(value).__name__ for name, value in unet.attn_processors.items()}
    assert set(sliced.values()) == {"SlicedAttnProcessor"}

    weights = {"image_proj.proj.weight": torch.randn(4 * 32, 16), "image_proj.proj.bias": torch.randn(4 * 32),
               "image_proj.norm.weight": torch.randn(32), "image_proj.norm.bias": torch.randn(32)}
    key = 1
    for name in unet.attn_processors:
        if name.endswith("attn1.processor"):
            continue
        width = unet.get_submodule(name.removesuffix(".processor")).to_q.in_features
        for part in ("to_k_ip", "to_v_ip"):
            weights[f"ip_adapter.{key}.{part}.weight"] = torch.randn(width, 32)
        key += 2
    os.makedirs(tmp_path / "models")
    save_file(weights, str(tmp_path / "models" / "ip.safetensors"))
    encoder = transformers.CLIPVisionModelWithProjection(transformers.CLIPVisionConfig(
        hidden_size=16, intermediate_size=16, projection_dim=16, num_hidden_layers=1, num_attention_heads=2,
        image_size=32, patch_size=16))
    monkeypatch.setattr(ip_adapter, "_cached_image_encoder", lambda *_args: encoder)
    monkeypatch.setattr(ip_adapter, "ip_adapter_scales", lambda _stack: 1.0)
    stack = SimpleNamespace(weight_name="ip.safetensors", instances=1, loader=ip_adapter.LOADER_SD,
                            adapter_subfolder="models")

    with ip_adapter.ip_adapter_applied(pipeline, stack, str(tmp_path), "", "cpu"):
        with torch.no_grad():
            unet(torch.randn(1, 4, 8, 8), 10, torch.randn(1, 5, 32),
                 added_cond_kwargs={"image_embeds": [torch.randn(1, 1, 16)]})
    # Back to what the user chose, for the next run on the loaded model.
    assert {name: type(value).__name__ for name, value in unet.attn_processors.items()} == sliced
