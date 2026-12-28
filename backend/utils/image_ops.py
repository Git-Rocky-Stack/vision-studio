"""
Image transformation helpers for crop, rotate, flip, and upscale.
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

from PIL import Image, ImageOps


def open_upright(source) -> Image.Image:
    """A picture the way it is shown. Phones store a photo on its side with a
    tag saying how to turn it; the app follows the tag, so its crop boxes, masks
    and previews are all in the turned picture's pixels."""
    with Image.open(source) as image:
        return ImageOps.exif_transpose(image)


def keep_transparency(result: Image.Image, source: Image.Image) -> Image.Image:
    """``result`` with the transparency of the picture it was made from. The
    models work in RGB, which shows the pixels a removed background still has."""
    if not source.has_transparency_data:
        return result
    alpha = source.convert("RGBA").getchannel("A")
    result = result.convert("RGBA")
    result.putalpha(alpha if alpha.size == result.size else alpha.resize(result.size, Image.Resampling.LANCZOS))
    return result


def _ensure_parent_dir(output_path: str) -> Path:
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    return output


def apply_crop_and_transform(
    source_path: str,
    output_path: str,
    crop_box: Optional[Dict[str, int]] = None,
    rotation: float = 0,
    flip_horizontal: bool = False,
    flip_vertical: bool = False,
) -> Dict[str, object]:
    output = _ensure_parent_dir(output_path)

    edited = open_upright(source_path).convert("RGBA")

    if crop_box:
        left = max(0, int(crop_box["left"]))
        top = max(0, int(crop_box["top"]))
        width = max(1, int(crop_box["width"]))
        height = max(1, int(crop_box["height"]))
        edited = edited.crop((left, top, left + width, top + height))

    if rotation:
        # The default (nearest) resampling leaves stair steps on a slightly
        # turned edge. Quarter turns are a pixel-exact transpose either way.
        edited = edited.rotate(-rotation, resample=Image.Resampling.BICUBIC, expand=True)

    if flip_horizontal:
        edited = edited.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    if flip_vertical:
        edited = edited.transpose(Image.Transpose.FLIP_TOP_BOTTOM)

    edited.save(output, "PNG")

    return {
        "output_path": str(output).replace("\\", "/"),
        "width": edited.width,
        "height": edited.height,
    }
