"""Stable Video Diffusion on a card too small to take a whole step at once.

A 25-frame step works on the guided and the unguided half together and needs
far more than 8 GB. One half at a time, with the feed-forward layers in chunks,
gives the same clip from about 7 GB.
"""

import contextlib
import logging

from utils.device import is_out_of_memory

try:
    import torch
except ImportError:  # pragma: no cover - the test environment without torch
    torch = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)


@contextlib.contextmanager
def _inside_card_memory():
    """Windows lets PyTorch spill into normal memory, many times slower, while it
    still holds blocks it could reuse. A limit makes it reuse those first."""
    torch.cuda.empty_cache()
    free, total = torch.cuda.mem_get_info()
    torch.cuda.set_per_process_memory_fraction(min(1.0, (free + torch.cuda.memory_reserved()) / total))
    try:
        yield
    finally:
        torch.cuda.set_per_process_memory_fraction(1.0)


def fit_svd_to_small_card(pipeline, device: str) -> None:
    """Call this before CPU offload is switched on: diffusers takes the offload
    hooks off after every clip, which also undoes any change made after them."""
    unet = pipeline.unet
    unet.enable_forward_chunking()
    forward = unet.forward
    on_cuda = str(device).startswith("cuda")

    def one_half(*args, **kwargs):
        if on_cuda:
            try:
                with _inside_card_memory():
                    return forward(*args, **kwargs)
            except RuntimeError as exc:
                if not is_out_of_memory(exc):
                    raise
                logger.warning("Not enough free GPU memory for this step; continuing in shared memory, slowly")
            torch.cuda.empty_cache()
        return forward(*args, **kwargs)

    def step(sample, timestep, encoder_hidden_states, added_time_ids, return_dict=False):
        halves = zip(sample.split(1), encoder_hidden_states.split(1), added_time_ids.split(1))
        return (torch.cat([
            one_half(part, timestep, encoder_hidden_states=states, added_time_ids=ids, return_dict=False)[0]
            for part, states, ids in halves
        ]),)

    unet.forward = step
