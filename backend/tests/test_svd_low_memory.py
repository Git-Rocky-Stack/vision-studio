"""Stable Video Diffusion on a card too small to take a whole step at once."""

import pathlib
import sys
from types import SimpleNamespace
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

torch = pytest.importorskip("torch")

from utils.svd_low_memory import fit_svd_to_small_card  # noqa: E402


def _tiny_unet():
    from diffusers import UNetSpatioTemporalConditionModel

    torch.manual_seed(0)
    return UNetSpatioTemporalConditionModel(
        sample_size=8, in_channels=8, out_channels=4, block_out_channels=(32, 64),
        down_block_types=("CrossAttnDownBlockSpatioTemporal", "DownBlockSpatioTemporal"),
        up_block_types=("UpBlockSpatioTemporal", "CrossAttnUpBlockSpatioTemporal"),
        layers_per_block=1, transformer_layers_per_block=1, cross_attention_dim=32,
        num_attention_heads=(2, 4), projection_class_embeddings_input_dim=96, addition_time_embed_dim=32,
    ).eval()


def _step(unet):
    torch.manual_seed(1)
    with torch.no_grad():
        return unet(torch.randn(2, 3, 8, 8, 8), 1.0, encoder_hidden_states=torch.randn(2, 1, 32),
                    added_time_ids=torch.tensor([[6.0, 127.0, 0.02]] * 2), return_dict=False)[0]


def _fake_cuda(**kw):
    cuda = mock.MagicMock(**kw)
    cuda.mem_get_info.return_value = (4_000, 10_000)
    cuda.memory_reserved.return_value = 3_000
    return cuda


def _recording_pipeline(forward):
    return SimpleNamespace(unet=SimpleNamespace(forward=forward, enable_forward_chunking=lambda: None))


def _call(pipeline):
    return pipeline.unet.forward(torch.zeros(2, 1), 1.0, encoder_hidden_states=torch.zeros(2, 1),
                                 added_time_ids=torch.zeros(2, 1), return_dict=False)


def test_a_step_gives_the_same_result_with_half_the_batch_at_a_time():
    unet = _tiny_unet()
    whole = _step(unet)
    sizes = []
    unet.conv_in.register_forward_pre_hook(lambda _m, args: sizes.append(args[0].shape[0]))
    fit_svd_to_small_card(SimpleNamespace(unet=unet), "cpu")
    assert torch.allclose(_step(unet), whole, atol=1e-5)
    assert sizes == [3, 3]  # 3 frames, one half of the guidance pair at a time


def test_it_survives_the_offload_hooks_being_removed_after_a_run():
    # diffusers takes the offload hooks off and puts them back after every clip.
    from accelerate.hooks import ModelHook, add_hook_to_module, remove_hook_from_module

    unet = _tiny_unet()
    fit_svd_to_small_card(SimpleNamespace(unet=unet), "cpu")
    add_hook_to_module(unet, ModelHook())
    remove_hook_from_module(unet, recurse=True)
    sizes = []
    unet.conv_in.register_forward_pre_hook(lambda _m, args: sizes.append(args[0].shape[0]))
    _step(unet)
    assert sizes == [3, 3]


def test_the_step_stays_inside_the_card_and_the_limit_is_lifted_after_it():
    cuda = _fake_cuda()
    during = []
    pipeline = _recording_pipeline(
        lambda sample, *_a, **_k: during.append(cuda.set_per_process_memory_fraction.call_args.args) or (sample,))
    with mock.patch.object(torch, "cuda", cuda):
        fit_svd_to_small_card(pipeline, "cuda")
        _call(pipeline)
    assert during == [(0.7,), (0.7,)]  # what is free plus what we already hold
    assert cuda.set_per_process_memory_fraction.call_args.args == (1.0,)


def test_a_clip_too_big_for_the_card_runs_without_the_limit_instead_of_failing():
    cuda = _fake_cuda()
    limits = []

    def forward(sample, *_a, **_k):
        limits.append(cuda.set_per_process_memory_fraction.call_args.args[0])
        if limits[-1] < 1.0:
            raise RuntimeError("CUDA out of memory. Tried to allocate 2.00 GiB")
        return (sample,)

    pipeline = _recording_pipeline(forward)
    with mock.patch.object(torch, "cuda", cuda):
        fit_svd_to_small_card(pipeline, "cuda")
        _call(pipeline)
    # Each half tries the limit again: another program may have freed memory since.
    assert limits == [0.7, 1.0, 0.7, 1.0]


def test_other_errors_are_passed_on_and_still_lift_the_limit():
    cuda = _fake_cuda()

    def forward(*_a, **_k):
        raise RuntimeError("shape mismatch")

    pipeline = _recording_pipeline(forward)
    with mock.patch.object(torch, "cuda", cuda):
        fit_svd_to_small_card(pipeline, "cuda")
        with pytest.raises(RuntimeError, match="shape mismatch"):
            _call(pipeline)
    assert cuda.set_per_process_memory_fraction.call_args.args == (1.0,)
