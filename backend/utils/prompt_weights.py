"""Prompt weights: ``(word:1.3)``, ``(word)`` and ``[word]``.

The editor highlights the same syntax (src/utils/promptTokenizer.ts); the cases
in tests/fixtures/prompt-weight-cases.json hold both parsers to one reading.

diffusers pipelines take prompt text as it is, so a weighted prompt is encoded
here and handed over as embeddings. The blend is ComfyUI's: each token moves
away from, or towards, the token at its place in an empty prompt.
"""
from __future__ import annotations

import inspect
import math
import re
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Dict, Iterator, List, Optional, Tuple

MIN_WEIGHT = 0.1
MAX_WEIGHT = 2.0
EMPHASIS = 1.1
DE_EMPHASIS = 0.9

_ESCAPABLE = "()[]\\"
_CLOSER_FOR = {"(": ")", "[": "]"}
_WEIGHT_SUFFIX = re.compile(r":\s*([+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+))\s*$")


@dataclass(frozen=True)
class WeightedText:
    text: str
    weight: float


def _clamp(weight: float) -> float:
    # Half up, as Math.round does in the editor; Python's round() is half to even.
    return min(MAX_WEIGHT, max(MIN_WEIGHT, math.floor(weight * 100 + 0.5) / 100))


def _find_marks(raw: str) -> Dict[int, Tuple[int, Optional[float]]]:
    """Every mark that has a partner: start -> (end, factor), None to close."""
    marks: Dict[int, Tuple[int, Optional[float]]] = {}
    open_marks: List[int] = []
    index = 0
    while index < len(raw):
        char = raw[index]
        if char == "\\" and raw[index + 1:index + 2] and raw[index + 1] in _ESCAPABLE:
            index += 2
            continue
        if char in _CLOSER_FOR:
            open_marks.append(index)
        elif char in ")]" and open_marks and _CLOSER_FOR[raw[open_marks[-1]]] == char:
            start = open_marks.pop()
            suffix = _WEIGHT_SUFFIX.search(raw, start + 1, index) if char == ")" else None
            content_end = suffix.start() if suffix else index
            if content_end > start + 1:
                factor = float(suffix.group(1)) if suffix else EMPHASIS if char == ")" else DE_EMPHASIS
                marks[start] = (start + 1, factor)
                marks[content_end] = (index + 1, None)
        index += 1
    return marks


def parse_prompt_weights(raw: str) -> List[WeightedText]:
    """The prompt as runs of text with one weight each, marks and escapes removed.

    Nested marks multiply. A mark without a partner, or around nothing, is text.
    """
    marks = _find_marks(raw)
    segments: List[WeightedText] = []
    factors = [1.0]
    text = ""

    def flush() -> None:
        nonlocal text
        if text:
            segments.append(WeightedText(text, _clamp(math.prod(factors))))
            text = ""

    index = 0
    while index < len(raw):
        if index in marks:
            flush()
            index, factor = marks[index]
            if factor is None:
                factors.pop()
            else:
                factors.append(factor)
            continue
        if raw[index] == "\\" and raw[index + 1:index + 2] and raw[index + 1] in _ESCAPABLE:
            index += 1
        text += raw[index]
        index += 1
    flush()
    return segments


def plain_prompt(raw: str) -> Tuple[str, List[float]]:
    """The prompt without its marks, and the weight of each character of it."""
    text = ""
    weights: List[float] = []
    for segment in parse_prompt_weights(raw):
        # "(cat:1.3)s" stays two tokens, so each can have its own weight.
        if text and text[-1].isalnum() and segment.text[0].isalnum():
            text += " "
            weights.append(1.0)
        text += segment.text
        weights.extend([segment.weight] * len(segment.text))
    return text, weights


def comfy_prompt(raw: str) -> str:
    """The same prompt in ComfyUI's syntax, which has no ``[word]`` and no limits."""
    parts = []
    for segment in parse_prompt_weights(raw):
        text = segment.text.replace("(", "\\(").replace(")", "\\)")
        parts.append(text if segment.weight == 1.0 else f"({text}:{segment.weight:g})")
    return "".join(parts)


def _token_weights(tokenizer: Any, text: str, char_weights: List[float], length: int) -> List[float]:
    offsets = tokenizer(
        text, padding="max_length", max_length=length, truncation=True,
        return_offsets_mapping=True)["offset_mapping"]
    # A token takes the weight of its last character: its first may be the
    # space before the word. Start, end and padding tokens cover no text.
    return [char_weights[end - 1] if end > start else 1.0 for start, end in offsets]


def _encode_weighted(pipeline: Any, text: str, char_weights: List[float],
                     clip_skip: Optional[int]) -> Dict[str, Any]:
    """The pipeline's own encoding of ``text``, weighted; keys as for the positive prompt."""
    import torch

    accepted = inspect.signature(pipeline.encode_prompt).parameters
    options = {
        "prompt_2": None, "prompt_3": None, "device": pipeline._execution_device,
        "num_images_per_prompt": 1, "do_classifier_free_guidance": False, "clip_skip": clip_skip,
    }
    # One batch: every text encoder loads once, whatever the offload mode.
    encoded = pipeline.encode_prompt(
        [text, ""], **{name: value for name, value in options.items() if name in accepted})
    embeds = encoded[0]
    length = embeds.shape[1]

    extra: Dict[str, Any] = {}
    if "prompt_attention_mask" in accepted:  # LTX
        extra["prompt_attention_mask"] = encoded[1][:1]
        weights = _token_weights(pipeline.tokenizer, text, char_weights, length)
    elif "prompt_3" in accepted:  # SD 3.5: the CLIP tokens, then the T5 tokens
        extra["pooled_prompt_embeds"] = encoded[2][:1]
        clip_length = pipeline.tokenizer_max_length
        weights = _token_weights(pipeline.tokenizer, text, char_weights, clip_length)
        weights += (
            _token_weights(pipeline.tokenizer_3, text, char_weights, length - clip_length)
            if pipeline.tokenizer_3 is not None else [1.0] * (length - clip_length))
    elif _is_flux(accepted):  # the T5 tokens; CLIP gives FLUX a pooled vector only
        extra["pooled_prompt_embeds"] = encoded[1][:1]
        weights = _token_weights(pipeline.tokenizer_2, text, char_weights, length)
    elif "prompt_2" in accepted:  # SDXL: both CLIPs read the same tokens
        extra["pooled_prompt_embeds"] = encoded[2][:1]
        weights = _token_weights(pipeline.tokenizer or pipeline.tokenizer_2, text, char_weights, length)
    else:  # SD 1.5, AnimateDiff
        weights = _token_weights(pipeline.tokenizer, text, char_weights, length)

    scale = torch.tensor(weights, device=embeds.device, dtype=torch.float32).view(1, -1, 1)
    prompt, empty = embeds[:1].float(), embeds[1:].float()
    blended = torch.where(scale == 1.0, prompt, empty + scale * (prompt - empty))
    return {"prompt_embeds": blended.to(embeds.dtype), **extra}


def _is_flux(encode_parameters: Any) -> bool:
    return "prompt_2" in encode_parameters and "do_classifier_free_guidance" not in encode_parameters


def apply_prompt_weights(pipeline: Any, call_kwargs: Dict[str, Any]) -> Dict[str, Any]:
    """``call_kwargs`` with weighted prompts encoded, and marks removed from the rest.

    Call it where the pipeline is called: LoRAs change what the text encoders say.
    """
    kwargs = dict(call_kwargs)
    for side in ("prompt", "negative_prompt"):
        raw = kwargs.get(side)
        if not isinstance(raw, str):
            continue
        kwargs[side], char_weights = plain_prompt(raw)
        if all(weight == 1.0 for weight in char_weights):
            continue
        negative = side == "negative_prompt"
        if negative and _is_flux(inspect.signature(pipeline.encode_prompt).parameters):
            continue  # FLUX reads a negative prompt only with true CFG, which the app does not use.
        encoded = _encode_weighted(
            pipeline, kwargs.pop(side), char_weights,
            # diffusers reads the negative prompt from the last layer, whatever CLIP Skip says.
            clip_skip=None if negative else kwargs.get("clip_skip"))
        kwargs.update({f"negative_{name}" if negative else name: value for name, value in encoded.items()})
    return kwargs


@contextmanager
def clip_skip_supported(pipeline: Any) -> Iterator[None]:
    """Let diffusers read ``text_encoder.text_model`` while a CLIP Skip run lasts.

    transformers 5 made CLIPTextModel the text model itself, and diffusers 0.42
    still looks for its last norm one level down. Never for longer than the run:
    diffusers' LoRA loader takes the attribute to mean the older layout.
    """
    text_encoder = getattr(pipeline, "text_encoder", None)
    if text_encoder is None or hasattr(text_encoder, "text_model"):
        yield
        return
    # Past nn.Module.__setattr__, which would make the module its own child.
    object.__setattr__(text_encoder, "text_model", text_encoder)
    try:
        yield
    finally:
        object.__delattr__(text_encoder, "text_model")
