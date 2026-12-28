"""Every setting of a request reaches the engine that makes the picture or clip."""

import asyncio
import pathlib
import sys
from contextlib import nullcontext
from types import SimpleNamespace
from unittest import mock

import pytest
from PIL import Image
from pydantic import ValidationError

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import main  # noqa: E402
from utils import direct_generator as dg  # noqa: E402

LORAS = [{"id": "detail", "weight": 0.4}]
IMAGE = dict(prompt="a fox", negative_prompt="blurry", width=640, height=768, steps=11, cfg_scale=3.5, seed=42,
             model="sd-1-5", scheduler="DDIM", clip_skip=2, loras=LORAS,
             acceleration_settings={"compile": "off", "quantization": "off"})
VIDEO = dict(prompt="waves", negative_prompt="grain", image_path="C:/frame.png", width=768, height=512, fps=30,
             duration=3, steps=9, model="ltx-video", seed=7, loras=LORAS,
             acceleration_settings={"compile": "off", "quantization": "off"})
# What the engines call a field of the request.
ENGINE_NAME = {"model": "model_name"}


def _sent(engine_attribute, method, run, request):
    engine = SimpleNamespace(**{method: mock.AsyncMock(return_value={})})
    with mock.patch.object(main, engine_attribute, engine):
        asyncio.run(run("job", request))
    return getattr(engine, method).call_args.kwargs


@pytest.mark.parametrize("engine, method, run, request_model, values", [
    ("direct_generator", "generate_image", main.generate_direct, main.ImageGenerationRequest, IMAGE),
    ("direct_video_generator", "generate_video", main.generate_video_direct, main.VideoGenerationRequest, VIDEO),
])
def test_the_built_in_engine_gets_every_setting(engine, method, run, request_model, values):
    guided = {"controlnet", "reference_images", "inpaint", "outpaint", "background_replace", "denoising_strength"}
    assert set(request_model.model_fields) - guided == set(values), "a new field needs a value here"
    sent = _sent(engine, method, run, request_model(**values))
    settings = sent.pop("acceleration_settings")
    assert (settings.compile, settings.quantization, settings.sdpa) == ("off", "off", "auto")
    for name, value in values.items():
        if name != "acceleration_settings":
            assert sent[ENGINE_NAME.get(name, name)] == value, name
    # -1 asks for a random seed: the engine draws it and reports it.
    assert _sent(engine, method, run, request_model(**{**values, "seed": -1}))["seed"] is None


def test_a_portrait_clip_may_be_as_large_as_a_landscape_one():
    for width, height in ((1920, 1080), (1080, 1920), (1440, 1440)):
        request = main.VideoGenerationRequest(prompt="x", width=width, height=height)
        assert (request.width, request.height) == (width, height)
    with pytest.raises(ValidationError, match="1920 x 1080"):
        main.VideoGenerationRequest(prompt="x", width=1920, height=1920)


class _Pipeline:
    """A diffusers text-to-image pipeline: runs the steps, makes one picture."""

    def __init__(self):
        self.call = None

    def __call__(self, prompt=None, negative_prompt=None, width=None, height=None, num_inference_steps=None,
                 guidance_scale=None, generator=None, callback_on_step_end=None, clip_skip=None):
        self.call = {key: value for key, value in locals().items() if key not in ("self", "callback_on_step_end")}
        for step in range(num_inference_steps):
            callback_on_step_end(self, step, 0, {"latents": None})
        return SimpleNamespace(images=[Image.new("RGB", (width, height))])


class _Torch:
    """Just enough torch for a run without it: CI has none installed."""

    class Generator:
        def __init__(self, device):
            self.device = device

        def manual_seed(self, seed):
            self.seed = seed
            return self

    @staticmethod
    def inference_mode():
        return nullcontext()


@pytest.fixture
def engine(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    made = dg.DirectGenerator.__new__(dg.DirectGenerator)
    made.device, made.output_dir, made.models_dir = "cpu", str(tmp_path), str(tmp_path)
    made.applied_acceleration, made.executor = {}, ThreadPoolExecutor(max_workers=1)
    made.pipeline, made.schedulers = _Pipeline(), []
    made.load_model = lambda _name, acceleration_settings=None: made.pipeline
    made._configure_scheduler = lambda pipeline, name: made.schedulers.append(name) or pipeline
    monkeypatch.setattr(dg, "torch", _Torch)
    monkeypatch.setattr(dg, "_resolve_record", lambda _id: {"base_architecture": "sd15"})
    monkeypatch.setattr(dg, "apply_prompt_weights", lambda _pipeline, call: call)
    monkeypatch.setattr(dg, "clip_skip_supported", lambda _pipeline: nullcontext())
    yield made
    made.executor.shutdown()


def _generate(engine, **changes):
    progress = []
    result = asyncio.run(engine.generate_image(**{
        "job_id": "job", "prompt": "a fox", "negative_prompt": "blurry", "width": 640, "height": 768, "steps": 4,
        "cfg_scale": 3.5, "seed": 42, "model_name": "sd-1-5", "scheduler": "DDIM", "clip_skip": 2,
        "progress_callback": progress.append, **changes}))
    return result, engine.pipeline.call, progress


def test_the_model_is_called_with_the_settings_asked_for(engine, tmp_path):
    result, call, progress = _generate(engine)
    assert call.pop("generator").seed == 42
    assert call == {"prompt": "a fox", "negative_prompt": "blurry", "width": 640, "height": 768,
                    "num_inference_steps": 4, "guidance_scale": 3.5, "clip_skip": 1}
    assert engine.schedulers == ["DDIM"]
    assert progress == [25.0, 50.0, 75.0, 100.0]
    assert (result["seed"], result["width"], result["height"]) == (42, 640, 768)
    assert Image.open(tmp_path / "job" / "generated.png").size == (640, 768)


def test_a_random_seed_is_the_one_reported(engine):
    first, call, _progress = _generate(engine, seed=None)
    assert first["seed"] == call["generator"].seed
    assert _generate(engine, seed=None)[0]["seed"] != first["seed"]


def test_each_memory_recovery_step_changes_the_plan():
    from foundry.runtime_resolver import _ladder

    steps = {}
    for rung in _ladder("fits"):
        plan = SimpleNamespace(offload=False, vae_tiling=False)
        dg.apply_fallback_rung(plan, rung)
        steps[rung] = vars(plan)
    assert steps == {"offload:cpu": {"offload": True, "vae_tiling": False},
                     "vae:tiling": {"offload": False, "vae_tiling": True}}


def test_a_size_the_model_cannot_make_is_fitted_and_reported(engine, monkeypatch):
    monkeypatch.setattr(dg, "_resolve_record", lambda _id: {"base_architecture": "flux"})
    result, call, _progress = _generate(engine, width=1000, height=1368)
    assert (call["width"], call["height"]) == (result["width"], result["height"]) == (992, 1360)
