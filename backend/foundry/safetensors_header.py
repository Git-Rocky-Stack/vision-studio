"""safetensors header reading + artifact-type classification (Model Foundry M3).

Replaces substring-guessing with the real 8-byte-LE-length + JSON header block
(spec section 4.4). This module only assigns artifact_type; the base model
comes from foundry.architecture.
"""

import json
import os
import struct
from typing import Any, Dict

# A real safetensors header is small JSON; anything claiming >100 MB is not one.
_MAX_HEADER_BYTES = 100_000_000


class HeaderError(ValueError):
    """The file is not a readable safetensors artifact."""


def read_safetensors_header(path: str) -> Dict[str, Any]:
    try:
        with open(path, "rb") as handle:
            prefix = handle.read(8)
            if len(prefix) != 8:
                raise HeaderError(f"truncated safetensors prefix: {path}")
            (length,) = struct.unpack("<Q", prefix)
            if length > _MAX_HEADER_BYTES:
                raise HeaderError(f"implausible header length {length}: {path}")
            raw = handle.read(length)
            if len(raw) != length:
                raise HeaderError(f"truncated safetensors header: {path}")
            header = json.loads(raw)
            if not isinstance(header, dict):
                raise HeaderError(f"safetensors header is not a JSON object: {path}")
            return header
    except (OSError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HeaderError(f"unreadable safetensors header: {path}: {exc}") from exc


# LoRA tensors by trainer: kohya, PEFT, older diffusers.
_LORA_PREFIXES = ("lora_unet_", "lora_te", "lora_transformer_")
_LORA_PARTS = (
    ".lora_down.", ".lora_up.", ".lora_A.", ".lora_B.",
    ".lora.down.", ".lora.up.", "_lora.down.", "_lora.up.",
)


def is_lora_key(key: str) -> bool:
    return (
        key.startswith(_LORA_PREFIXES)
        or any(part in key for part in _LORA_PARTS)
        # XLabs flux format: double_blocks.N.processor.qkv_lora{1,2}.{down,up}.weight.
        # Conjunction required: _lora alone is too broad; double_blocks./single_blocks.
        # are Flux DiT architecture markers that make the compound specific (Spike C).
        or ("_lora" in key and ("double_blocks." in key or "single_blocks." in key))
    )


def classify_safetensors(header: Dict[str, Any]) -> str:
    """checkpoint | lora | vae | controlnet | unknown - from tensor-key patterns."""
    keys = [key for key in header if key != "__metadata__"]
    if any(is_lora_key(key) for key in keys):
        return "lora"
    if any(key.startswith("model.diffusion_model.") for key in keys):
        return "checkpoint"
    if any(
        key.startswith(("control_model.", "input_hint_block."))
        # diffusers-layout controlnet (Spike C, measured on real controlnet repos)
        or "controlnet_cond_embedding" in key
        for key in keys
    ):
        return "controlnet"
    # A vae must have BOTH halves: T5/CLIP/BERT text encoders carry only
    # encoder.* keys and must not be mis-typed (Spike C, measured on real
    # text_encoder shards across AuraFlow/CogVideoX/Wan/MiniLM).
    if any(key.startswith("encoder.") for key in keys) and any(
        key.startswith("decoder.") for key in keys
    ):
        return "vae"
    return "unknown"


def detect_diffusers_dir(path: str) -> bool:
    return os.path.isfile(os.path.join(path, "model_index.json"))
