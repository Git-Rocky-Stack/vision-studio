"""AnimateDiff source resolution: the record/default repos must not point at
the deleted runwayml/stable-diffusion-v1-5 repo (its downloads 404).

Gated on torch/diffusers like the other direct_video_generator tests: the
function under test is pure pathlib, but importing its module pulls the video
diffusers stack, so this runs in the real local suite and skips on stub CI
(where test_foundry_catalog.py carries the catalog coverage)."""
import pytest

HAS_DEPS = False
try:
    import torch  # noqa: F401
    import diffusers  # noqa: F401

    HAS_DEPS = True
except Exception:
    pass

pytestmark = pytest.mark.skipif(not HAS_DEPS, reason="requires torch + diffusers")

def test_nothing_installed_means_no_source_never_a_repository(tmp_path):
    from utils.direct_video_generator import resolve_animatediff_sources, resolve_video_model_source

    assert resolve_animatediff_sources(str(tmp_path)) is None
    assert resolve_video_model_source(str(tmp_path), "svd") is None
    assert resolve_video_model_source(str(tmp_path), "svd", default="D:/library/svd") == "D:/library/svd"
