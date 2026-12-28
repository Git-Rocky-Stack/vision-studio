"""What the Performance panel shows after a run: every optimization the planner
turned down, with the reason, and FLUX moved through the GPU by layer.

The planner used to write its reasons into a list nothing read.
"""

import pathlib
import sys
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry import accelerator  # noqa: E402
from foundry.accelerator import (  # noqa: E402
    AccelerationSettings,
    CompileEnvironment,
    QuantBackends,
    accelerate_pipeline,
)
from tests.test_accelerator_apply import _FakePipeline, _StubTorch  # noqa: E402
from tests.test_flux_layer_offload import _plan, _profile  # noqa: E402

ALL = QuantBackends(int8=True, fp8=True)
NONE = QuantBackends(int8=False, fp8=False)


def _report(family="sdxl", size="6.9 GB", profile=None, backends=ALL, by_layer=False,
            pipeline_class=None, **settings):
    profile = profile or _profile(vram_free=23)
    plan = _plan(profile, family, size)
    plan.hardware_profile, plan.layer_offload = profile, by_layer
    plan.pipeline_class = pipeline_class or plan.pipeline_class
    with mock.patch.object(accelerator, "torch", _StubTorch), \
            mock.patch.object(accelerator, "_sdpa_processor", lambda: object()), \
            mock.patch.object(accelerator, "_quantize_module", lambda *a: None), \
            mock.patch.object(accelerator, "quant_backends_available", lambda: backends), \
            mock.patch.object(accelerator, "_trt_backend_available", lambda: True), \
            mock.patch.object(accelerator, "compile_environment",
                              lambda: CompileEnvironment(False, "not available in the installed app")):
        return accelerate_pipeline(_FakePipeline(), plan, AccelerationSettings(**settings))


def test_the_report_says_why_the_planner_left_something_out():
    skipped = _report().skipped
    assert "compile (not available in the installed app)" in skipped
    assert "tensorrt (No model family has been verified for TensorRT yet)" in skipped
    assert "attention_slicing (not needed, the model fits)" in skipped


@pytest.mark.parametrize("why, kw", [
    ("needs a supported GPU", dict(profile=_profile(vram_free=0, gpu_available=False))),
    ("not included in this build", dict(backends=NONE)),
    ("not verified for ltx", dict(pipeline_class="LTXPipeline")),
])
@pytest.mark.parametrize("setting", ["auto", "on"])
def test_quantization_that_did_not_run_says_why(why, kw, setting):
    assert f"quantization ({why})" in _report(quantization=setting, **kw).skipped


def test_flux_moved_by_layer_is_reported():
    report = _report("flux", "31.4 GB", _profile(), by_layer=True)
    assert "layer_offload (one layer at a time)" in report.applied
    assert "quantization (the model moves through the GPU one layer at a time)" in report.skipped


def test_other_runs_do_not_claim_it():
    assert not [item for item in _report().applied if "layer" in item]


def test_the_master_switch_is_named():
    report = _report(master_enable=False)
    assert (report.applied, report.skipped) == ([], ["all optimizations (switched off in Performance)"])


def test_what_the_user_switched_off_is_not_listed():
    report = _report(compile="off", tensorrt="off", quantization="off", attention_slicing="off")
    assert report.skipped == []


def test_nothing_is_both_applied_and_skipped():
    report = _report(quantization="on", channels_last="on")
    names = lambda items: {item.split(":")[0].split(" (")[0] for item in items}  # noqa: E731
    assert not names(report.applied) & names(report.skipped)


def test_slicing_forced_by_a_full_card_is_not_also_skipped():
    plan = _plan(_profile(vram_free=23), "sdxl", "6.9 GB")
    accel = accelerator.resolve_acceleration(plan, _profile(vram_free=23), AccelerationSettings(), backends=ALL)
    with mock.patch.object(accelerator, "torch", _StubTorch), \
            mock.patch.object(accelerator, "_sdpa_processor", lambda: object()), \
            mock.patch.object(accelerator, "_quantize_module", lambda *a: None):
        report = accelerator.apply_acceleration(_FakePipeline(), accel, "sdxl", slicing_max=True)
    assert "attention_slicing:max" in report.applied
    assert not [item for item in report.skipped if item.startswith("attention_slicing")]
