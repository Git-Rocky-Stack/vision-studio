"""DirectVideoGenerator device placement mirrors DirectGenerator exactly.

_apply_plan_runtime_flags is the seam: offload rides the resolved device
explicitly (diffusers defaults to CUDA, which would break the macOS/MPS
bundle) and degrades to plain CPU placement when no accelerator exists.
Torch-free - runs in the lightweight CI env.
"""

import pathlib
import sys
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils import direct_video_generator as dvg  # noqa: E402


def _gen(device):
    gen = dvg.DirectVideoGenerator.__new__(dvg.DirectVideoGenerator)
    gen.device = device
    return gen


def _plan(**kw):
    base = dict(offload=False, vae_tiling=False)
    base.update(kw)
    return mock.MagicMock(**base)


def test_offload_plan_rides_the_resolved_cuda_device():
    pipeline = mock.MagicMock()
    _gen("cuda")._apply_plan_runtime_flags(pipeline, _plan(offload=True), False)
    pipeline.enable_model_cpu_offload.assert_called_once_with(device="cuda")
    pipeline.to.assert_not_called()


def test_offload_plan_rides_the_resolved_mps_device():
    pipeline = mock.MagicMock()
    _gen("mps")._apply_plan_runtime_flags(pipeline, _plan(offload=True), False)
    pipeline.enable_model_cpu_offload.assert_called_once_with(device="mps")
    pipeline.to.assert_not_called()


def test_offload_plan_on_cpu_only_machine_places_on_cpu():
    pipeline = mock.MagicMock()
    _gen("cpu")._apply_plan_runtime_flags(pipeline, _plan(offload=True), False)
    pipeline.enable_model_cpu_offload.assert_not_called()
    pipeline.to.assert_called_once_with("cpu")


def test_non_offload_plan_places_on_the_resolved_device():
    pipeline = mock.MagicMock()
    _gen("mps")._apply_plan_runtime_flags(pipeline, _plan(), False)
    pipeline.enable_model_cpu_offload.assert_not_called()
    pipeline.to.assert_called_once_with("mps")


def test_a_decoder_without_tiling_loads_and_decodes_in_small_groups():
    # Stable Video Diffusion's decoder has no tiling and raises when asked, which
    # failed every run on a card small enough to need the low-memory plan.
    pipeline = mock.MagicMock()
    pipeline.vae.enable_tiling.side_effect = NotImplementedError("Tiling doesn't seem to be implemented")
    order = mock.Mock()
    order.attach_mock(pipeline.enable_model_cpu_offload, "offload")
    with mock.patch.object(dvg, "fit_svd_to_small_card") as fit:
        order.attach_mock(fit, "fit")
        loaded = _gen("cuda")._apply_plan_runtime_flags(pipeline, _plan(offload=True, vae_tiling=True), False)
    assert dvg.frames_per_decode(loaded) == 2
    assert order.mock_calls == [mock.call.fit(pipeline, "cuda"), mock.call.offload(device="cuda")]


def test_a_decoder_with_tiling_or_a_roomy_plan_decodes_8_frames_at_a_time():
    tiled = _gen("cuda")._apply_plan_runtime_flags(mock.MagicMock(), _plan(offload=True, vae_tiling=True), False)
    roomy = _gen("cuda")._apply_plan_runtime_flags(mock.MagicMock(), _plan(), False)
    assert (dvg.frames_per_decode(tiled), dvg.frames_per_decode(roomy)) == (8, 8)


def test_the_real_decoders_are_told_apart():
    pytest.importorskip("torch")
    from types import SimpleNamespace

    from diffusers import AutoencoderKL, AutoencoderKLTemporalDecoder
    from utils.direct_generator import enable_vae_tiling

    small = dict(block_out_channels=(32,), layers_per_block=1, latent_channels=4)
    svd = AutoencoderKLTemporalDecoder(down_block_types=("DownEncoderBlock2D",), **small)
    assert enable_vae_tiling(SimpleNamespace(vae=svd)) is False
    assert enable_vae_tiling(SimpleNamespace(vae=AutoencoderKL(**small))) is True
