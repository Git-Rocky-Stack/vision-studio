"""Which base model a weights file belongs to, read from its header.

The resolver needs the family to pick a pipeline, and the LoRA mixer to match
a LoRA to a model. Names and tensor shapes decide it, never the file name, and
only layouts the shipped pipelines load are named: a wrong family loads for
minutes and then fails, or draws noise. ``None`` means "not one we can run".
"""

import glob
import json
import os
import re
from typing import Any, Dict, Iterable, List, Optional, Tuple

from foundry.classifier import FAMILY_BY_CLASS, file_is_lora

Header = Dict[str, Any]

_PREFIX = "model.diffusion_model."

# Width of the text features a UNet attends to.
_TEXT_WIDTH_FAMILY = {768: "sd15", 2048: "sdxl"}  # 1024 is SD 2.x, 1280 the SDXL refiner

# Weights packed for another loader (scaled fp8, bitsandbytes, ComfyUI quants).
_PACKED = re.compile(r"(^|\.)(scaled_fp8|scale_weight|comfy_quant|quant_state|absmax)(\.|$)")

_FLUX_WIDTH = 3072
_FLUX_DOUBLE_BLOCKS, _FLUX_SINGLE_BLOCKS = 19, 38
_FLUX_LINEAR1 = 21504
_SD35_WIDTHS = {1536, 2432}  # medium, large
_VIDEO_FAMILIES = {"svd", "ltx", "animatediff"}

_UNET_MARKERS = ("down_blocks", "up_blocks", "mid_block", "input_blocks", "output_blocks", "middle_block")
_LORA_DOWN = re.compile(r"(\.lora_down|\.lora_A(\.default)?|[._]lora\.down|_lora\d?\.down)\.weight$")
_LORA_UP = re.compile(r"(\.lora_up|\.lora_B(\.default)?|[._]lora\.up|_lora\d?\.up)\.weight$")


def _shape(header: Header, name: str) -> List[int]:
    entry = header.get(name)
    shape = entry.get("shape") if isinstance(entry, dict) else None
    return shape if isinstance(shape, list) else []


def _names(header: Header) -> List[str]:
    return [name for name in header if name != "__metadata__"]


def _has(names: Iterable[str], prefix: str) -> bool:
    return any(name.startswith(prefix) for name in names)


def checkpoint_family(header: Header) -> Optional[str]:
    """The family of a single-file checkpoint, or None."""
    names = _names(header)
    if any(_PACKED.search(name) for name in names):
        return None
    prefix = _PREFIX if _has(names, _PREFIX) else ""
    if _has(names, prefix + "double_blocks.") and _has(names, prefix + "single_blocks."):
        # FLUX.2 has no vector_in, nor has Chroma; Fill takes 384 image channels.
        is_flux1 = (_shape(header, prefix + "img_in.weight") == [_FLUX_WIDTH, 64]
                    and _has(names, prefix + "vector_in."))
        return "flux" if is_flux1 else None

    entry = _shape(header, _PREFIX + "input_blocks.0.0.weight")
    channels = entry[1] if len(entry) == 4 else 0
    if channels == 8 and any(".time_stack." in name for name in names):
        return "svd"
    if channels != 4 or not _has(names, "first_stage_model."):
        return None  # inpainting and edit variants; a UNet saved on its own
    width = next((_shape(header, name)[-1] for name in names
                  if name.startswith(_PREFIX) and name.endswith("attn2.to_k.weight") and _shape(header, name)), 0)
    family = _TEXT_WIDTH_FAMILY.get(width)
    text_encoder = {"sd15": "cond_stage_model.", "sdxl": "conditioner.embedders.1."}.get(family or "")
    return family if text_encoder and _has(names, text_encoder) else None


def _highest_block(names: List[str], kind: str) -> int:
    found = (re.search(kind + r"[._](\d+)[._]", name) for name in names)
    return max((int(match.group(1)) for match in found if match), default=-1)


def _is_flux1_lora(header: Header, names: List[str], widths: List[int]) -> bool:
    if widths and any(width != _FLUX_WIDTH for width in widths):
        return False
    if any("to_qkv_mlp_proj" in name for name in names):  # FLUX.2
        return False
    linear1 = [_shape(header, name) for name in names
               if re.search(r"single_blocks[._]\d+[._]linear1", name) and _LORA_UP.search(name)]
    if any(shape and shape[0] != _FLUX_LINEAR1 for shape in linear1):
        return False
    double = max(_highest_block(names, "double_blocks"), _highest_block(names, r"(?<!single_)transformer_blocks"))
    single = max(_highest_block(names, "single_blocks"), _highest_block(names, "single_transformer_blocks"))
    return double < _FLUX_DOUBLE_BLOCKS and single < _FLUX_SINGLE_BLOCKS


def lora_family(header: Header) -> Optional[str]:
    """The family a LoRA was trained on, or None. ``sd-unet-family`` means SD 1.5
    or SDXL when the file never touches the text attention that tells them apart."""
    names = _names(header)
    # LoKr and LoHa files use LoRA names without the pair load_lora_weights reads.
    if not file_is_lora(names) or not any(_LORA_DOWN.search(name) for name in names):
        return None

    def widths(pattern: str) -> List[int]:
        shapes = (_shape(header, name) for name in names if re.search(pattern, name) and _LORA_DOWN.search(name))
        return [shape[-1] for shape in shapes if len(shape) == 2]

    if any(re.search(r"double_blocks|single_blocks|single_transformer_blocks", name) for name in names):
        attention = widths(r"attn[._](qkv|proj|to_[kqv])|processor\.(qkv|proj)")
        return "flux" if _is_flux1_lora(header, names, attention) else None
    joint = widths(r"transformer_blocks[._]\d+[._]attn[._](to|add)_|joint_blocks[._]\d+[._]\w+[._]attn2?[._]")
    if joint:
        return "sd35" if set(joint) <= _SD35_WIDTHS else None

    text = set(widths(r"attn2[._](processor[._])?to_k"))
    if text:
        return _TEXT_WIDTH_FAMILY.get(text.pop()) if len(text) == 1 else None
    if _has(names, "lora_te2_") or any("text_encoder_2" in name for name in names):
        return "sdxl"
    is_unet = any(marker in name for name in names for marker in _UNET_MARKERS)
    return "sd-unet-family" if is_unet or _has(names, "lora_te_") else None


def pipeline_family(model_index: Any, unet_config: Any = None) -> Optional[str]:
    """The family of a diffusers folder, from its model_index.json and UNet config."""
    name = model_index.get("_class_name") if isinstance(model_index, dict) else None
    if not isinstance(name, str) or name == "FluxFillPipeline":  # Fill needs a masked picture
        return None
    family = FAMILY_BY_CLASS.get(name)
    width = unet_config.get("cross_attention_dim") if isinstance(unet_config, dict) else None
    if family == "sd15" and width not in (None, 768):  # SD 2.x uses the same class
        return None
    return family


def _read_json(path: str) -> Any:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return None


def pipeline_folder_family(folder: str) -> Tuple[Optional[str], bool]:
    """(family, whether its weights are safetensors) of a diffusers folder."""
    family = pipeline_family(
        _read_json(os.path.join(folder, "model_index.json")),
        _read_json(os.path.join(folder, "unet", "config.json")))
    safe = any(glob.glob(os.path.join(glob.escape(folder), part, "*.safetensors"))
               for part in ("unet", "transformer"))
    return family, safe


def family_capability(family: Optional[str]) -> str:
    return "video" if family in _VIDEO_FAMILIES else "image"
