"""
Helpers for building and parsing ComfyUI workflows.
"""

from __future__ import annotations

import random
from typing import Dict, List, Optional, Tuple

from utils.prompt_weights import comfy_prompt


def _normalize_seed(seed: int | None) -> int:
    if seed is None or seed == -1:
        return random.randint(0, 2**32 - 1)
    return seed


# Every scheduler the request schema accepts (utils.direct_generator
# SUPPORTED_SCHEDULERS, normalized: strip + lower-case), as ComfyUI's KSampler
# (sampler_name, scheduler). Exact: a name with no entry is not sent there.
COMFY_SAMPLERS: Dict[str, Tuple[str, str]] = {
    "euler": ("euler", "normal"),
    "euler a": ("euler_ancestral", "normal"),
    "euler_a": ("euler_ancestral", "normal"),
    "euler ancestral": ("euler_ancestral", "normal"),
    "dpm++ 2m": ("dpmpp_2m", "normal"),
    "dpm++ 2m karras": ("dpmpp_2m", "karras"),
    "dpm++ sde": ("dpmpp_sde", "normal"),
    "dpm++ sde karras": ("dpmpp_sde", "karras"),
    "ddim": ("ddim", "normal"),
    "unipc": ("uni_pc", "normal"),
}


SD15_CHECKPOINT = "v1-5-pruned-emaonly.safetensors"


class ComfyUnsupportedRequest(ValueError):
    """The fixed ComfyUI workflow cannot run this request as asked (model,
    sampler or LoRAs). Raised before anything is queued, so the job can run
    on the built-in engine instead of silently running something else."""


def comfy_sampler_for(scheduler: str) -> Optional[Tuple[str, str]]:
    return COMFY_SAMPLERS.get(str(scheduler or "").strip().lower())


def comfy_checkpoint_for(model: str) -> Optional[str]:
    """The ComfyUI checkpoint file for a Vision Studio model id, or None when
    there is no known equivalent (a custom or imported checkpoint)."""
    value = str(model or "").lower()
    if "flux" in value and "fill" in value:
        return "flux1-fill-dev.safetensors"
    if "flux" in value and "schnell" in value:
        return "flux1-schnell.safetensors"
    if "flux" in value and "dev" in value:
        return "flux1-dev.safetensors"
    if "sd3.5" in value and "large" in value:
        return "sd3.5_large.safetensors"
    if "sd3.5" in value and "medium" in value:
        return "sd3.5_medium.safetensors"
    if "sdxl" in value:
        return "sdxl_base.safetensors"
    if "sd-1-5" in value or "stable-diffusion-v1-5" in value:
        return SD15_CHECKPOINT
    return None


def comfy_image_unsupported_reason(
    model: str, scheduler: str, has_loras: bool, clip_skip: int = 1,
) -> Optional[str]:
    """Why the ComfyUI image workflow cannot run this request, or None."""
    if has_loras:
        return "LoRAs run on the built-in engine only."
    if clip_skip > 1 and comfy_checkpoint_for(model) == SD15_CHECKPOINT:
        return "CLIP Skip runs on the built-in engine only."
    if comfy_checkpoint_for(model) is None:
        return f"ComfyUI has no checkpoint mapped for model '{model}'."
    if comfy_sampler_for(scheduler) is None:
        return f"ComfyUI has no sampler mapped for scheduler '{scheduler}'."
    return None


def comfy_video_unsupported_reason(model: str, has_loras: bool) -> Optional[str]:
    """Why the ComfyUI video workflow (Stable Video Diffusion only) cannot run
    this request, or None."""
    if has_loras:
        return "Video LoRAs run on the built-in engine only."
    if "svd" not in str(model or "").lower():
        return f"ComfyUI runs Stable Video Diffusion only, not '{model}'."
    return None


def build_image_workflow(
    model: str,
    prompt: str,
    negative_prompt: str,
    width: int,
    height: int,
    steps: int,
    cfg_scale: float,
    scheduler: str,
    seed: int | None,
    file_prefix: str = "vision_studio",
) -> Tuple[Dict[str, Dict], int]:
    checkpoint_name = comfy_checkpoint_for(model)
    sampler = comfy_sampler_for(scheduler)
    if checkpoint_name is None or sampler is None:
        raise ComfyUnsupportedRequest(
            comfy_image_unsupported_reason(model, scheduler, has_loras=False) or "Unsupported request."
        )
    sampler_name, scheduler_name = sampler
    normalized_seed = _normalize_seed(seed)

    workflow = {
        "1": {
            "inputs": {"ckpt_name": checkpoint_name},
            "class_type": "CheckpointLoaderSimple",
        },
        "2": {
            "inputs": {"text": comfy_prompt(prompt), "clip": ["1", 1]},
            "class_type": "CLIPTextEncode",
        },
        "3": {
            "inputs": {"text": comfy_prompt(negative_prompt), "clip": ["1", 1]},
            "class_type": "CLIPTextEncode",
        },
        "4": {
            "inputs": {"width": width, "height": height, "batch_size": 1},
            "class_type": "EmptyLatentImage",
        },
        "5": {
            "inputs": {
                "seed": normalized_seed,
                "steps": steps,
                "cfg": cfg_scale,
                "sampler_name": sampler_name,
                "scheduler": scheduler_name,
                "model": ["1", 0],
                "positive": ["2", 0],
                "negative": ["3", 0],
                "latent_image": ["4", 0],
            },
            "class_type": "KSampler",
        },
        "6": {
            "inputs": {"samples": ["5", 0], "vae": ["1", 2]},
            "class_type": "VAEDecode",
        },
        "7": {
            "inputs": {"filename_prefix": file_prefix, "images": ["6", 0]},
            "class_type": "SaveImage",
        },
    }

    return workflow, normalized_seed


def extract_history_outputs(
    history: Dict, prompt_id: str, kinds: Tuple[str, ...] = ("images",)
) -> List[Dict[str, str]]:
    entry = history.get(prompt_id, {})
    outputs = entry.get("outputs", {})
    collected: List[Dict[str, str]] = []

    for node_output in outputs.values():
        for kind in kinds:
            for item in node_output.get(kind, []):
                if item.get("filename"):
                    collected.append(
                        {
                            "filename": item["filename"],
                            "subfolder": item.get("subfolder", ""),
                            "type": item.get("type", "output"),
                        }
                    )

    return collected


def extract_history_image_outputs(history: Dict, prompt_id: str) -> List[Dict[str, str]]:
    return extract_history_outputs(history, prompt_id, kinds=("images",))


def build_video_workflow(
    model: str,
    prompt: str,
    image_filename: str,
    width: int,
    height: int,
    fps: int,
    steps: int,
    seed: int | None,
    file_prefix: str = "vision_studio",
) -> Tuple[Dict[str, Dict], int]:
    """
    Build a Stable-Video-Diffusion image-to-video workflow. SaveAnimatedWEBP reports
    its result under the history "images" key; VHS custom nodes (if installed) report
    under "gifs"/"videos" - the dispatch extractor collects all three (S8).
    The exact video family is plan-time-tunable against the user's installed nodes.
    """
    reason = comfy_video_unsupported_reason(model, has_loras=False)
    if reason is not None:
        raise ComfyUnsupportedRequest(reason)
    normalized_seed = _normalize_seed(seed)

    workflow = {
        "1": {"inputs": {"ckpt_name": "svd_xt.safetensors"}, "class_type": "ImageOnlyCheckpointLoader"},
        "2": {"inputs": {"image": image_filename, "upload": "image"}, "class_type": "LoadImage"},
        "3": {
            "inputs": {
                "width": width,
                "height": height,
                "video_frames": 14,
                "motion_bucket_id": 127,
                "fps": fps,
                "augmentation_level": 0.0,
                "clip_vision": ["1", 1],
                "init_image": ["2", 0],
                "vae": ["1", 2],
            },
            "class_type": "SVD_img2vid_Conditioning",
        },
        "4": {"inputs": {"min_cfg": 1.0, "model": ["1", 0]}, "class_type": "VideoLinearCFGGuidance"},
        "5": {
            "inputs": {
                "seed": normalized_seed,
                "steps": steps,
                "cfg": 2.5,
                "sampler_name": "euler",
                "scheduler": "karras",
                "denoise": 1.0,
                "model": ["4", 0],
                "positive": ["3", 0],
                "negative": ["3", 1],
                "latent_image": ["3", 2],
            },
            "class_type": "KSampler",
        },
        "6": {"inputs": {"samples": ["5", 0], "vae": ["1", 2]}, "class_type": "VAEDecode"},
        "7": {
            "inputs": {"filename_prefix": file_prefix, "fps": fps, "images": ["6", 0]},
            "class_type": "SaveAnimatedWEBP",
        },
    }

    return workflow, normalized_seed
