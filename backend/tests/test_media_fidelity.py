"""What comes out of the media code is what the app showed, checked on real files."""

import asyncio
import pathlib
import subprocess
import sys
import wave

import numpy as np
import pytest
from PIL import Image

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import main  # noqa: E402
from edit_tools.faces import restore_faces  # noqa: E402
from edit_tools.upscale import upscale  # noqa: E402
from tests.comfy_fixtures import CLIP_OUTPUT, webp_clip  # noqa: E402
from utils.image_ops import apply_crop_and_transform  # noqa: E402

RATE = 48000


# --- video frames -------------------------------------------------------------

@pytest.fixture
def clip(tmp_path):
    """One second at 24 fps; frame N is a grey of brightness 10 * N."""
    path = tmp_path / "clip.mp4"
    writer = main.imageio.get_writer(str(path), fps=24)
    for index in range(24):
        writer.append_data(np.full((64, 64, 3), index * 10, np.uint8))
    writer.close()
    return str(path)


def brightness(image):
    return float(np.asarray(image.convert("RGB")).mean())


@pytest.mark.parametrize("time_ms", [1000, 5000])
def test_a_frame_past_the_end_is_the_last_one(clip, tmp_path, time_ms):
    result = main.extract_video_frame_file(clip, str(tmp_path / "frame.png"), time_ms)
    assert result["frame_index"] == 23
    assert brightness(Image.open(tmp_path / "frame.png")) == pytest.approx(230, abs=6)


def test_an_export_holds_the_last_frame_of_a_clip(clip):
    sources = main.TimelineVideoSources()
    try:
        shades = [brightness(sources.frame_at(clip, time_ms)) for time_ms in (0, 500, 958, 983, 1000, 1017)]
    finally:
        sources.close()
    assert shades == [pytest.approx(value, abs=6) for value in (0, 120, 230, 230, 230, 230)]


def test_one_damaged_frame_does_not_freeze_the_rest():
    class Reader:
        def get_meta_data(self):
            return {"fps": 10.0}

        def count_frames(self):
            return 20

        def get_data(self, index):
            if index == 8:
                raise RuntimeError("damaged")
            return np.full((2, 2, 3), index * 10, np.uint8)

        def close(self):
            pass

    source = main.TimelineVideoSource("clip.mp4", lambda _path: Reader())
    assert [brightness(source.frame_at(time_ms)) for time_ms in (700, 800, 900, 1500)] == [70, 70, 90, 150]


def test_a_clip_with_no_readable_frame_says_so():
    class Reader:
        def get_meta_data(self):
            return {"fps": 10.0}

        def count_frames(self):
            return 0

        def get_data(self, index):
            raise RuntimeError("not a video")

        def close(self):
            pass

    with pytest.raises(RuntimeError, match="not a video"):
        main.TimelineVideoSource("clip.mp4", lambda _path: Reader()).frame_at(0)


def test_an_export_layer_uses_its_time_and_opacity(clip):
    def pixel(**layer):
        frame = main.TimelineExportFrameRequest(
            layers=[{"source_path": clip, "media_type": "video", **layer}])
        return brightness(main.render_timeline_export_frame(frame, 64, 64))
    assert pixel(source_time_ms=500) == pytest.approx(120, abs=6)
    assert pixel(source_time_ms=500, opacity=0.5) == pytest.approx(60, abs=6)


def test_an_export_fills_the_frame_like_the_preview():
    canvas = main.fit_media_to_canvas(Image.new("RGB", (512, 288), "red"), 1920, 1080, 1.0)
    assert canvas.getpixel((5, 5)) == canvas.getpixel((1914, 1074)) == (255, 0, 0, 255)
    # Another shape keeps its own, centred.
    canvas = main.fit_media_to_canvas(Image.new("RGB", (100, 100), "red"), 1920, 1080, 1.0)
    assert canvas.getpixel((960, 5))[3] == 255 and canvas.getpixel((400, 540))[3] == 0


# --- timeline audio -----------------------------------------------------------

def mixed(tmp_path, clip, **layer):
    """The exported audio of a 4 s stereo tone, as loudness per 0.25 s and channel."""
    tone = tmp_path / "tone.wav"
    samples = (np.sin(np.arange(RATE * 4) * 2 * np.pi * 440 / RATE) * 12000).astype(np.int16)
    with wave.open(str(tone), "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(np.column_stack([samples, samples]).tobytes())
    video = tmp_path / "video.mp4"
    writer = main.imageio.get_writer(str(video), fps=4)
    for _ in range(24):
        writer.append_data(np.zeros((64, 64, 3), np.uint8))
    writer.close()
    out = tmp_path / "out.mp4"
    main.mux_timeline_audio_file(str(video), str(out), [main.TimelineExportAudioLayerRequest(
        source_path=str(tone), duration_ms=4000, clip_duration_ms=4000, **layer)], 6000)
    raw = subprocess.run(
        [main.imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", str(out), "-f", "s16le",
         "-ac", "2", "-ar", str(RATE), "-"], capture_output=True, check=True).stdout
    data = np.frombuffer(raw, np.int16).reshape(-1, 2).astype(float)
    step = RATE // 4
    return np.array([np.sqrt((data[i:i + step] ** 2).mean(axis=0)) for i in range(0, len(data) - step + 1, step)])


def test_an_offset_moves_both_channels(tmp_path, clip):
    level = mixed(tmp_path, clip, timeline_offset_ms=2000)
    assert (level[:7] < 100).all()
    assert (level[9:22] > 7000).all()


def test_fades_are_in_the_export(tmp_path, clip):
    level = mixed(tmp_path, clip, fade_in_ms=2000, fade_out_ms=1000)[:, 0]
    assert level[0] < 1500 and level[3] == pytest.approx(8485 * 0.44, rel=0.1)
    assert level[9] == pytest.approx(8485, rel=0.05)
    assert level[15] < 2000


# --- pictures -----------------------------------------------------------------

@pytest.fixture
def phone_photo(tmp_path):
    """A photo shown upright as 200x400, red above blue, stored on its side."""
    shown = Image.new("RGB", (200, 400), "blue")
    shown.paste("red", (0, 0, 200, 200))
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90 degrees clockwise to show
    path = tmp_path / "photo.jpg"
    shown.transpose(Image.Transpose.ROTATE_90).save(path, exif=exif, quality=95)
    return str(path)


def looks_like(pixel, name):
    return max(range(3), key=lambda channel: pixel[channel]) == {"red": 0, "blue": 2}[name]


def test_a_crop_cuts_what_the_app_shows(phone_photo, tmp_path):
    result = apply_crop_and_transform(
        phone_photo, str(tmp_path / "out.png"), {"left": 0, "top": 0, "width": 200, "height": 400})
    out = Image.open(tmp_path / "out.png").convert("RGB")
    assert (result["width"], result["height"]) == (200, 400)
    assert looks_like(out.getpixel((100, 50)), "red") and looks_like(out.getpixel((100, 350)), "blue")


def test_an_export_shows_a_photo_upright(phone_photo):
    frame = main.TimelineExportFrameRequest(layers=[{"source_path": phone_photo, "media_type": "image"}])
    out = main.render_timeline_export_frame(frame, 200, 400)
    assert looks_like(out.getpixel((100, 50)), "red") and looks_like(out.getpixel((100, 350)), "blue")


def test_every_picture_a_run_reads_is_opened_upright():
    # One opener, so a new call site cannot forget the rotation tag.
    allowed = {"utils/image_ops.py", "edit_tools/service.py", "api/edit.py"}  # api/edit.py reads the size only
    offenders = [
        f"{path.relative_to(BACKEND_ROOT).as_posix()}:{number}"
        for folder in ("api", "edit_tools", "guided", "preview", "utils", ".")
        for path in (BACKEND_ROOT / folder).glob("*.py")
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if "Image.open(" in line and "formats=" not in line  # checks an upload, or reads a clip
        and path.relative_to(BACKEND_ROOT).as_posix() not in allowed
    ]
    assert offenders == []


@pytest.fixture
def cutout():
    """A picture after Remove Background: the hidden pixels are still there."""
    image = Image.new("RGBA", (64, 64), (0, 200, 0, 0))
    image.paste((200, 0, 0, 255), (16, 16, 48, 48))
    return image


def test_upscale_keeps_the_background_removed(cutout):
    out = upscale(cutout, 2, run_tile=lambda tile: tile.resize((tile.width * 4, tile.height * 4)))
    assert (out.mode, out.size) == ("RGBA", (128, 128))
    assert out.getpixel((2, 2))[3] == 0 and out.getpixel((64, 64)) == (200, 0, 0, 255)


class _Helper:
    def __init__(self, faces):
        self.cropped_faces = faces

    def __getattr__(self, _name):
        return lambda *args, **kwargs: None

    def read_image(self, bgr):
        self.image = bgr

    def paste_faces_to_input_image(self):
        return self.image


@pytest.mark.parametrize("faces", [[], [np.zeros((8, 8, 3), np.uint8)]])
def test_restore_faces_keeps_the_background_removed(cutout, faces):
    out, count = restore_faces(cutout, 50, helper=_Helper(faces), restore_crop=lambda crop: crop)
    assert count == len(faces)
    assert out.mode == "RGBA" and out.getpixel((2, 2))[3] == 0 and out.getpixel((32, 32))[3] == 255


# --- a clip made on ComfyUI ---------------------------------------------------

def test_a_comfyui_clip_reaches_the_app_as_a_video(tmp_path, monkeypatch):
    class Comfy:
        connected = True

        async def upload_image(self, path, name=None):
            return name

        async def queue_prompt(self, workflow, extra_data=None):
            return "p"

        async def wait_for_prompt_completion(self, prompt_id, **kwargs):
            return [CLIP_OUTPUT]

        async def get_image(self, *_args):
            return webp_clip(frames=14, size=(64, 32))

    monkeypatch.setattr(main, "comfy_client", Comfy())
    monkeypatch.setattr(main, "OUTPUT_DIR", str(tmp_path))
    result = asyncio.run(main.generate_video_with_comfyui("job", main.VideoGenerationRequest(
        prompt="x", model="svd", image_path="C:/frame.png", width=256, height=256, fps=12, duration=5, seed=3)))
    # The shape the built-in engine returns: the app reads result.video.
    assert result["video"] == "/outputs/job/video.mp4"
    assert (result["frames"], result["fps"], result["duration"], result["seed"]) == (14, 12, 1.167, 3)
    reader = main.imageio.get_reader(str(tmp_path / "job" / "video.mp4"))
    try:
        assert reader.count_frames() == 14 and tuple(reader.get_meta_data()["source_size"]) == (64, 32)
    finally:
        reader.close()
