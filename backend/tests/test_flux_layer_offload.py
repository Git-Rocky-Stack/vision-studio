"""FLUX on a card too small for it even compressed: one layer at a time.

Compressed FLUX is 12 GB. On an 8 GB card what does not fit spills into normal
memory, and a picture took 26 minutes instead of under one.
"""

import pathlib
import sys
from types import SimpleNamespace
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.accelerator import (  # noqa: E402
    AccelerationSettings,
    QuantBackends,
    offload_by_layer,
    resolve_acceleration,
)
from foundry.hardware import HardwareProfile  # noqa: E402
from foundry.runtime_resolver import resolve_model_runtime  # noqa: E402
from utils.device import resident_ram_bytes  # noqa: E402

GB = 10**9
NO_CONSENT = {"pickle": False, "trust_remote_code": False}


def _profile(vram_free=7, ram_available=48, **kw):
    return HardwareProfile(**{**dict(
        gpu_available=True, gpu_name="RTX", vram_total_bytes=(vram_free + 1) * GB, vram_free_bytes=vram_free * GB,
        compute_major=12, compute_minor=0, torch_available=True, system_ram_total_bytes=64 * GB,
        system_ram_available_bytes=ram_available * GB, disk_free_bytes=500 * GB), **kw})


def _plan(profile, family="flux", size="31.4 GB"):
    record = dict(
        id="m", artifact_type="checkpoint", capability="image", base_architecture=family, source="huggingface",
        repo_id="org/m", tier="verified", format="safetensors", trust_remote_code=False, size=f"{size} fp16",
        companions=[], measured_vram_bytes=None, locations=[])
    return resolve_model_runtime(record, profile, NO_CONSENT)


COMPRESSION = QuantBackends(int8=True, fp8=True)
NO_COMPRESSION = QuantBackends(int8=False, fp8=False)


def _by_layer(profile, family="flux", size="31.4 GB", backends=COMPRESSION, **settings):
    return offload_by_layer(_plan(profile, family, size), profile, AccelerationSettings(**settings), backends)


@pytest.mark.parametrize("why, by_layer, args, kw", [
    ("compressed FLUX does not fit an 8 GB card", True, dict(vram_free=7), {}),
    ("compressed FLUX fits a 16 GB card", False, dict(vram_free=15), {}),
    ("uncompressed FLUX does not", True, dict(vram_free=15), dict(quantization="off")),
    ("the master switch turns compression off too", True, dict(vram_free=15), dict(master_enable=False)),
    ("nor when this build cannot compress", True, dict(vram_free=15), dict(backends=NO_COMPRESSION)),
    ("On asks for compression", False, dict(vram_free=7), dict(quantization="on")),
    ("On cannot help without the library", True, dict(vram_free=7), dict(quantization="on", backends=NO_COMPRESSION)),
    ("the whole model must fit in memory", False, dict(ram_available=43), {}),
    ("the card cannot run bf16", False, dict(compute_major=7, compute_minor=5, ram_available=90), {}),
    ("SDXL is small enough to move whole", False, dict(vram_free=7), dict(family="sdxl", size="6.9 GB")),
])
def test_when_a_model_moves_one_layer_at_a_time(why, by_layer, args, kw):
    assert _by_layer(_profile(**args), **kw) is by_layer, why


def test_a_model_moved_by_layer_is_not_compressed():
    # Compressed layers cannot be moved one at a time.
    plan = _plan(_profile())
    plan.layer_offload = True
    assert resolve_acceleration(plan, _profile(), AccelerationSettings(), backends=COMPRESSION).quantization is None


@pytest.mark.parametrize("setting, compressed", [("auto", True), ("on", True), ("off", False)])
def test_quantization_on_compresses(setting, compressed):
    plan = _plan(_profile(vram_free=15))
    accel = resolve_acceleration(
        plan, _profile(vram_free=15), AccelerationSettings(quantization=setting), backends=COMPRESSION)
    assert (accel.quantization is not None) is compressed


def _load(quantization="auto"):
    dg = pytest.importorskip("utils.direct_generator")
    pytest.importorskip("diffusers")
    pipeline = mock.MagicMock()
    generator = dg.DirectGenerator("models", "outputs")
    generator.device = "cuda"
    plan = _plan(_profile())
    plan.checkpoint_path, plan.single_file, plan.hardware_profile = "flux.safetensors", True, _profile()
    with mock.patch.object(dg, "resolve_plan", return_value=plan), \
            mock.patch.object(dg, "load_flux_checkpoint", return_value=pipeline), \
            mock.patch.object(dg, "accelerate_pipeline") as accelerate, \
            mock.patch("foundry.accelerator.quant_backends_available", return_value=COMPRESSION), \
            mock.patch.object(generator, "_evict_for_load"):
        generator.load_model("flux-schnell", acceleration_settings=AccelerationSettings(
            quantization=quantization))
    assert accelerate.call_args.args[1].layer_offload is pipeline.enable_group_offload.called
    return pipeline


def test_the_generator_switches_layer_offload_on():
    pytest.importorskip("torch")
    pipeline = _load()
    options = pipeline.enable_group_offload.call_args.kwargs
    assert (options["offload_type"], str(options["onload_device"])) == ("leaf_level", "cuda")
    pipeline.enable_model_cpu_offload.assert_not_called()


def test_compression_switched_on_by_hand_is_kept():
    pytest.importorskip("torch")
    pipeline = _load(quantization="on")
    pipeline.enable_group_offload.assert_not_called()
    pipeline.enable_model_cpu_offload.assert_called_once_with(device="cuda")


def test_the_memory_a_loaded_model_holds_is_counted():
    torch = pytest.importorskip("torch")
    layer = torch.nn.Linear(100, 10, bias=False).to(torch.float16)
    pipeline = SimpleNamespace(components={"transformer": layer, "tokenizer": object()})
    assert resident_ram_bytes([pipeline]) == 2000
    assert resident_ram_bytes([]) == 0


def test_the_next_render_is_not_called_over_budget_because_flux_is_loaded():
    pytest.importorskip("fastapi")
    from fastapi.testclient import TestClient

    import main

    client = TestClient(main.app, headers={main.BACKEND_AUTH_HEADER: main.BACKEND_AUTH_TOKEN})

    def fit(held_gb):
        with mock.patch.object(main, "probe_hardware", return_value=_profile(ram_available=6)), \
                mock.patch.object(main, "process_reserved_vram_bytes", return_value=0), \
                mock.patch.object(main, "resident_ram_bytes", return_value=held_gb * GB):
            return client.post("/api/models/flux-schnell/resolve-runtime").json()["fit"]

    assert fit(0) == "over-budget"
    assert fit(40) == "fits-with-offload"
