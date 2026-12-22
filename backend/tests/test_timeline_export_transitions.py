"""Timeline export: the wipe and zoom transitions a layer carries.

The renderer resolves a wipe as a layer revealed between two vertical edges
(inset_left / inset_right, fractions of the frame width hidden from each side)
and a zoom as a layer scaled about the frame centre (scale). The export draws
those layers the way the playback preview does.

Unit tier.
"""
import pathlib
import sys

import pytest
from PIL import Image
from pydantic import ValidationError

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import main  # noqa: E402

WIDTH, HEIGHT = 80, 40
RED, BLUE, GREEN, BLACK = (255, 0, 0), (0, 0, 255), (0, 255, 0), (0, 0, 0)


def _solid(path: pathlib.Path, color) -> str:
    Image.new("RGB", (WIDTH, HEIGHT), color).save(path, "PNG")
    return str(path)


def _render(layers):
    frame = main.TimelineExportFrameRequest(layers=layers)
    return main.render_timeline_export_frame(frame, WIDTH, HEIGHT)


def _near(pixel, color, tolerance=40):
    return all(abs(channel - expected) <= tolerance for channel, expected in zip(pixel, color))


def test_inset_left_reveals_the_layer_only_right_of_the_edge(tmp_path):
    red = _solid(tmp_path / "red.png", RED)
    blue = _solid(tmp_path / "blue.png", BLUE)

    image = _render([
        {"source_path": red, "media_type": "image"},
        {"source_path": blue, "media_type": "image", "inset_left": 0.5},
    ])

    assert image.getpixel((10, 20)) == RED
    assert image.getpixel((39, 20)) == RED
    assert image.getpixel((40, 20)) == BLUE
    assert image.getpixel((70, 20)) == BLUE


def test_inset_right_reveals_the_layer_only_left_of_the_edge(tmp_path):
    red = _solid(tmp_path / "red.png", RED)
    blue = _solid(tmp_path / "blue.png", BLUE)

    image = _render([
        {"source_path": red, "media_type": "image"},
        {"source_path": blue, "media_type": "image", "inset_left": 0.0, "inset_right": 0.75},
    ])

    assert image.getpixel((10, 20)) == BLUE
    assert image.getpixel((19, 20)) == BLUE
    assert image.getpixel((20, 20)) == RED
    assert image.getpixel((70, 20)) == RED


def test_scale_zooms_the_layer_about_the_frame_centre(tmp_path):
    # A 20 x 20 green square centred on black: at twice the size it covers
    # x 20-59 and the full height.
    square = Image.new("RGB", (WIDTH, HEIGHT), BLACK)
    square.paste(GREEN, (30, 10, 50, 30))
    path = tmp_path / "square.png"
    square.save(path, "PNG")

    unscaled = _render([{"source_path": str(path), "media_type": "image"}])
    zoomed = _render([{"source_path": str(path), "media_type": "image", "scale": 2.0}])

    assert _near(unscaled.getpixel((24, 4)), BLACK)
    assert _near(zoomed.getpixel((24, 4)), GREEN)
    assert _near(zoomed.getpixel((40, 20)), GREEN)
    assert _near(zoomed.getpixel((10, 20)), BLACK)


def test_a_layer_without_transition_fields_renders_as_before(tmp_path):
    blue = _solid(tmp_path / "blue.png", BLUE)
    layer = main.TimelineExportLayerRequest(source_path=blue, media_type="image")

    assert (layer.inset_left, layer.inset_right, layer.scale) == (0.0, 0.0, 1.0)
    assert _render([layer.model_dump()]).getpixel((0, 0)) == BLUE


@pytest.mark.parametrize("field, value", [
    ("inset_left", -0.1),
    ("inset_left", 1.1),
    ("inset_right", 1.5),
    ("scale", 0.5),
    ("scale", 4.5),
])
def test_transition_fields_are_bounded(field, value):
    with pytest.raises(ValidationError):
        main.TimelineExportLayerRequest(source_path="a.png", media_type="image", **{field: value})
