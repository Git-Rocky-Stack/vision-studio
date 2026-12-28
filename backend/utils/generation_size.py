"""The sizes each model family can make."""

from typing import Optional, Tuple

# Pixels per step of the model's grid. Every family works in steps of 8, which
# the request models already round down to; these need a coarser one. LTX and
# SD 3.5 refuse any other size, and FLUX makes a smaller picture than it reports.
_SIZE_STEP = {"flux": 16, "sd35": 16, "ltx": 32}


def fit_size(family: Optional[str], width: int, height: int) -> Tuple[int, int]:
    """The largest size within ``width`` x ``height`` the model can make."""
    step = _SIZE_STEP.get(family or "", 8)
    return width - width % step, height - height % step
