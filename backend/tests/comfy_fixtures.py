"""What a ComfyUI server hands back for a video job: an animated WebP."""

import io

from PIL import Image

CLIP_OUTPUT = {"filename": "clip.webp", "subfolder": "", "type": "output"}


def webp_clip(frames: int = 14, size=(64, 32)) -> bytes:
    images = [Image.new("RGB", size, (index * 16 % 256, 0, 0)) for index in range(frames)]
    buffer = io.BytesIO()
    images[0].save(buffer, "WEBP", save_all=True, append_images=images[1:], duration=125, lossless=True)
    return buffer.getvalue()
