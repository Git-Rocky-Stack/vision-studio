"""
Direct video generation service backed by diffusers video pipelines.
"""

from __future__ import annotations

import asyncio
import base64
import logging
import os
import random
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, nullcontext
from io import BytesIO
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List, Optional

import imageio.v2 as imageio
import numpy as np
from PIL import Image, ImageOps

try:
    import torch
    import diffusers
    from diffusers import MotionAdapter

    VIDEO_DIFFUSERS_AVAILABLE = True
except ImportError:
    torch = None  # type: ignore[assignment]
    diffusers = None  # type: ignore[assignment]
    MotionAdapter = None  # type: ignore[assignment]
    VIDEO_DIFFUSERS_AVAILABLE = False

# Plan seam + typed refusal shared with the image generator so main.py maps
# ONE error type to its job-failure envelope. Tests patch the seam where it
# is used: ``utils.direct_video_generator.resolve_plan``.
from utils.device import free_accelerator_memory, is_out_of_memory, offloaded_afterwards, resolve_device
from utils.generation_size import fit_size
from utils.gpu_gate import gpu_work
from utils.image_ops import open_upright
from utils.job_manager import GenerationCancelled
from utils.direct_generator import (
    ModelLoadRefusedError,
    enable_vae_tiling,
    not_installed_message,
    require_config_dir,
    _resolve_lora_record,
    _resolve_record,
    apply_fallback_rung,
    dtype_for_precision,
    pipeline_class_for,
    resolve_plan,
)
from foundry.lora import loras_applied
from utils.pipeline_cache import register_pipeline_owner, release_other_pipeline_caches
from utils.prompt_weights import apply_prompt_weights
from utils.svd_low_memory import fit_svd_to_small_card
from foundry.accelerator import (
    DEFAULT_ACCELERATION_SETTINGS,
    accelerate_pipeline,
    configure_inductor_cache,
)

logger = logging.getLogger(__name__)


# Catalog ids of the shipped video records -> their family. Any other id
# (a linked or downloaded checkpoint) resolves through its registry record's
# base_architecture, the same field the runtime resolver keys on.
_VIDEO_FAMILY_BY_ID = {"ltx-video": "ltx", "svd": "svd", "animatediff": "animatediff"}
VIDEO_FAMILIES = frozenset(_VIDEO_FAMILY_BY_ID.values())

# Frames each family can produce in one pass. AnimateDiff motion modules are
# trained on 16-frame windows and degrade past 32; SVD-XT is a 25-frame
# model; LTX needs 8k+1 frames and tops out at 257.
VIDEO_FRAME_LIMITS = {"animatediff": 32, "svd": 25, "ltx": 257}
MIN_VIDEO_FRAMES = 8


def resolve_video_family(model_name: str, record: Optional[Dict[str, Any]] = None) -> Optional[str]:
    """"ltx" | "svd" | "animatediff" for a model id, or None when unknown."""
    family = _VIDEO_FAMILY_BY_ID.get(model_name.lower())
    if family is not None:
        return family
    architecture = (record or {}).get("base_architecture")
    return architecture if architecture in VIDEO_FAMILIES else None


def resolve_video_model_strategy(
    model_name: str,
    has_input_image: bool,
    record: Optional[Dict[str, Any]] = None,
) -> str:
    family = resolve_video_family(model_name, record)
    if family == "svd":
        if not has_input_image:
            raise ValueError("Stable Video Diffusion requires an input image")
        return "image-to-video"
    if family in ("ltx", "animatediff"):
        return "text-to-video"
    raise ValueError(f"Unsupported video model: {model_name}")


def plan_video_frame_count(family: Optional[str], fps: int, duration: int) -> int:
    """Frames to request from the pipeline for fps * duration, capped per family.

    The requested length is a wish, not a contract: asking AnimateDiff for 240
    frames runs out of memory or produces noise, and LTX rejects counts that
    are not 8k+1. The result reports the length that was actually produced.
    """
    requested = max(MIN_VIDEO_FRAMES, int(fps) * int(duration))
    limit = VIDEO_FRAME_LIMITS.get(family or "")
    if limit is None:
        return requested
    frames = min(requested, limit)
    if family == "ltx":
        # Nearest 8k+1 (k >= 1), never past the 257-frame ceiling.
        frames = min(8 * max(1, round((frames - 1) / 8)) + 1, limit)
    return frames


DEFAULT_NEGATIVE_PROMPT = "worst quality, blurry, distorted"


def build_video_result(
    job_id: str,
    relative_video_path: str,
    frame_count: int,
    fps: int,
    duration: float,
    requested_duration: Optional[float] = None,
    seed: Optional[int] = None,
) -> Dict[str, object]:
    result: Dict[str, object] = {
        "video": relative_video_path,
        "frames": frame_count,
        "fps": fps,
        "duration": duration,
        "job_id": job_id,
    }
    if requested_duration is not None:
        result["requested_duration"] = requested_duration
    if seed is not None:
        result["seed"] = seed
    return result


def resolve_video_model_source(
    models_dir: str, model_name: str, default: Optional[str] = None
) -> Optional[str]:
    """The model's local folder: the app's own copy, else the plan's (a linked
    library). None when there is neither - a load never downloads."""
    local_bundle = Path(models_dir) / "diffusers" / model_name
    if local_bundle.exists():
        return str(local_bundle).replace("\\", "/")
    return default


def resolve_animatediff_sources(models_dir: str) -> Optional[tuple[str, str]]:
    """(base, motion adapter) folders of the installed AnimateDiff, or None."""
    animatediff_root = Path(models_dir) / "diffusers" / "animatediff"
    base_bundle = animatediff_root / "base"
    adapter_bundle = animatediff_root / "adapter"
    if base_bundle.exists() and adapter_bundle.exists():
        return (
            str(base_bundle).replace("\\", "/"),
            str(adapter_bundle).replace("\\", "/"),
        )
    return None


def _video_record(model_name: str) -> Optional[Dict[str, Any]]:
    """Registry record for model_name, or None. Fail-soft: an unreadable
    registry leaves the id unknown, which resolve_video_model_strategy reports."""
    try:
        return _resolve_record(model_name)
    except Exception:  # noqa: BLE001 - lookup is advisory
        return None


def _inference_mode():
    """torch.inference_mode() when torch is present, else a no-op context
    (the stub CI env has no torch; fake pipelines run under it unchanged)."""
    if torch is None:
        return nullcontext()
    return torch.inference_mode()


@contextmanager
def decode_data_url_to_image(image_source: str) -> Iterator[Image.Image]:
    if image_source.startswith("data:image/"):
        _, encoded = image_source.split(",", 1)
        image_bytes = base64.b64decode(encoded)
        yield open_upright(BytesIO(image_bytes))
        return

    yield open_upright(image_source)


# imageio scales every frame up to a multiple of 16 unless told otherwise, so
# 1080 lines came out as 1088. H.264 in yuv420p only needs even sides.
VIDEO_MACRO_BLOCK_SIZE = 2


def frames_per_decode(pipeline) -> int:
    """How many SVD frames to decode at once: 8 is the diffusers-documented
    memory/speed balance, 2 is for a card too small for that."""
    return 2 if getattr(pipeline, "vs_small_card", False) is True else 8


class DirectVideoGenerator:
    def __init__(self, models_dir: str, output_dir: str):
        self.models_dir = models_dir
        self.output_dir = output_dir
        self.device = resolve_device(torch)
        self.executor = ThreadPoolExecutor(max_workers=1)
        self.pipelines: Dict[str, Any] = {}
        self.applied_acceleration: Dict[str, Any] = {}
        # Acceleration settings the cached pipeline was built with, per model.
        # A changed request must evict+rebuild (in-place accel is irreversible).
        self._loaded_acceleration: Dict[str, Any] = {}
        configure_inductor_cache(os.path.join(models_dir, ".cache", "inductor"))
        # The image generator releases this cache before it loads (and this
        # one releases the image cache) - see utils.pipeline_cache.
        register_pipeline_owner("video", self.unload_all)

    def unload_model(self, model_name: str) -> None:
        """Drop one cached pipeline and free its VRAM (gc.collect, then the
        allocator cache). Holds the GPU gate, so it never interleaves with a
        running generation."""
        with gpu_work(f"unload video model {model_name}"):
            if model_name not in self.pipelines:
                return
            del self.pipelines[model_name]
            self._loaded_acceleration.pop(model_name, None)
            self.applied_acceleration.pop(model_name, None)
            free_accelerator_memory(torch)
            logger.info("Unloaded video model: %s", model_name)

    def unload_all(self) -> None:
        """Drop every cached pipeline (no-op when none is resident)."""
        with gpu_work("unload video models"):
            for model_name in list(self.pipelines):
                self.unload_model(model_name)

    def _evict_for_load(self) -> None:
        """Unload this generator, release every other model cache, then
        gc.collect + empty_cache - so the VRAM probe that follows measures the
        memory the old pipelines actually gave back (mirrors DirectGenerator)."""
        self.unload_all()
        release_other_pipeline_caches("video")
        free_accelerator_memory(torch)

    def load_model(self, model_name: str, overrides: Optional[Dict[str, Any]] = None,
                   acceleration_settings=None):
        """Plan-driven load mirroring DirectGenerator.load_model: the runtime
        plan decides pipeline class, dtype, offload and tiling; refusals raise
        ModelLoadRefusedError; CUDA OOM consumes the plan's fallback ladder.
        svd records arrive as plans only via from_pretrained (the resolver
        refuses svd single-file).

        Order (B4): refusal check first (the resident pipeline survives a
        refused load), then unload + release + gc.collect + empty_cache, then
        a fresh plan measures the VRAM that is actually free. Runs under the
        process-wide GPU gate (re-entrant from generation)."""
        if not VIDEO_DIFFUSERS_AVAILABLE:
            raise RuntimeError("diffusers video pipelines are not available")
        with gpu_work(f"load video model {model_name}"):
            return self._load_model_locked(model_name, overrides, acceleration_settings)

    def _load_model_locked(self, model_name: str, overrides: Optional[Dict[str, Any]],
                           acceleration_settings):
        requested_acceleration = acceleration_settings or DEFAULT_ACCELERATION_SETTINGS
        cached = self.pipelines.get(model_name)
        if cached is not None:
            if self._loaded_acceleration.get(model_name) == requested_acceleration:
                return cached
            # Acceleration request changed since this model was cached; in-place
            # accel (compile/quantization/slicing) is irreversible, so evict and
            # rebuild to honor (and honestly report) the new settings.
            logger.info("Acceleration settings changed for %s; reloading", model_name)
        # Drop the local reference so the eviction below can actually free it.
        cached = None

        # 1. Refusal first - hardware-free, leaves the resident pipeline alone.
        plan = resolve_plan(model_name, overrides)
        if plan.refusal:
            raise ModelLoadRefusedError(plan.refusal)

        # 2. One resident pipeline per generator, none in any other cache.
        self._evict_for_load()

        # 3. Measure + plan against the memory that is actually free now.
        plan = resolve_plan(model_name, overrides)
        if plan.refusal:
            raise ModelLoadRefusedError(plan.refusal)

        ladder = list(plan.fallback_ladder)
        while True:
            try:
                pipeline = self._load_from_plan(model_name, plan)
                break
            # CUDA raises torch.cuda.OutOfMemoryError; MPS raises a plain
            # RuntimeError - is_out_of_memory tells OOM apart from real
            # failures (ModelLoadRefusedError et al. re-raise untouched).
            except RuntimeError as exc:
                if not is_out_of_memory(exc):
                    raise
                if not ladder:
                    logger.warning("OOM loading %s: fallback ladder exhausted", model_name)
                    raise
                rung = ladder.pop(0)
                logger.warning("OOM loading %s: stepping fallback rung '%s'", model_name, rung)
                apply_fallback_rung(plan, rung)
                free_accelerator_memory(torch)

        applied = accelerate_pipeline(pipeline, plan, requested_acceleration)
        self.applied_acceleration[model_name] = applied
        self._loaded_acceleration[model_name] = requested_acceleration

        self.pipelines[model_name] = pipeline
        return pipeline

    def _load_from_plan(self, model_name: str, plan):
        """One load attempt driven entirely by the plan (no name-sniffing)."""
        dtype = dtype_for_precision(plan.precision)
        pipeline_cls = pipeline_class_for(plan)

        if plan.single_file:
            # Mirror of DirectGenerator: ltx/animatediff single-file
            # checkpoints load via from_single_file with a local config folder.
            # (svd never reaches here: the resolver refuses svd single-file.)
            checkpoint = getattr(plan, "checkpoint_path", None)
            if not checkpoint:
                raise ModelLoadRefusedError(
                    f"Model '{model_name}' has no local safetensors checkpoint to load"
                )
            pipeline = pipeline_cls.from_single_file(
                checkpoint,
                config=require_config_dir(model_name, plan),
                torch_dtype=dtype,
                local_files_only=True,
            )
            return self._apply_plan_runtime_flags(pipeline, plan)

        source = resolve_video_model_source(
            self.models_dir, model_name, default=getattr(plan, "load_source", None)
        )
        if not source:
            raise ModelLoadRefusedError(not_installed_message(model_name))

        # use_safetensors=True is NON-NEGOTIABLE on every weight load: never
        # fall back from safetensors to pickle weights (M4 gate residual).
        if plan.pipeline_class == "AnimateDiffPipeline":
            sources = resolve_animatediff_sources(self.models_dir)
            if sources is None:
                raise ModelLoadRefusedError(not_installed_message(model_name))
            base_source, adapter_source = sources
            adapter = MotionAdapter.from_pretrained(
                adapter_source, use_safetensors=True, local_files_only=True)
            pipeline = pipeline_cls.from_pretrained(
                base_source,
                motion_adapter=adapter,
                torch_dtype=dtype,
                use_safetensors=True,
                local_files_only=True,
            )
        elif plan.pipeline_class == "StableVideoDiffusionPipeline":
            pipeline = pipeline_cls.from_pretrained(
                source,
                torch_dtype=dtype,
                # The svd repo ships fp16-variant weight files; on GPU plans
                # (fp16/bf16) select them as the legacy loader did on CUDA.
                variant="fp16" if plan.precision in ("fp16", "bf16") else None,
                use_safetensors=True,
                local_files_only=True,
            )
        else:
            pipeline = pipeline_cls.from_pretrained(
                source,
                torch_dtype=dtype,
                use_safetensors=True,
                local_files_only=True,
            )

        return self._apply_plan_runtime_flags(pipeline, plan)

    def _apply_plan_runtime_flags(self, pipeline, plan):
        """Post-load flags from the plan - shared by both load branches."""
        # Only SVD's decoder has no tiling, so a tight plan saves memory in other ways.
        pipeline.vs_small_card = bool(plan.vae_tiling) and not enable_vae_tiling(pipeline)
        if pipeline.vs_small_card:
            fit_svd_to_small_card(pipeline, self.device)

        if plan.offload and self.device != "cpu":
            # Offload manages device placement itself - no manual .to(device).
            # Device passed explicitly: diffusers defaults to CUDA, which
            # would break the MPS bundle; on cpu-only offload is meaningless.
            pipeline.enable_model_cpu_offload(device=self.device)
        else:
            pipeline = pipeline.to(self.device)

        # Fused attention, slicing, compression and torch.compile belong to the
        # M9 accel layer, applied once in load_model.
        return pipeline

    def _export_frames_to_video(self, frames, output_path: str, fps: int) -> None:
        writer = imageio.get_writer(
            output_path, fps=fps, macro_block_size=VIDEO_MACRO_BLOCK_SIZE)
        try:
            for frame in frames:
                if isinstance(frame, Image.Image):
                    writer.append_data(np.asarray(frame))
                else:
                    writer.append_data(frame)
        finally:
            writer.close()

    def _generate_sync(
        self,
        prompt: str,
        image_path: Optional[str],
        width: int,
        height: int,
        fps: int,
        duration: int,
        steps: int,
        model_name: str,
        seed: int,
        output_dir: str,
        acceleration_settings=None,
        loras: Optional[List[Dict[str, Any]]] = None,
        should_cancel: Optional[Callable[[], bool]] = None,
        progress_fn: Optional[Callable[[int, int], None]] = None,
        negative_prompt: str = "",
    ) -> Dict[str, object]:
        # Unknown ids (linked/downloaded checkpoints) resolve their family
        # through the registry record; the catalog ids never need the lookup.
        record = None
        if model_name.lower() not in _VIDEO_FAMILY_BY_ID:
            record = _video_record(model_name)
        family = resolve_video_family(model_name, record)
        strategy = resolve_video_model_strategy(model_name, bool(image_path), record)
        frame_count = plan_video_frame_count(family, fps, duration)
        width, height = fit_size(family, width, height)
        pipeline = self.load_model(model_name, acceleration_settings=acceleration_settings)

        generator = None
        if torch is not None:
            generator = torch.Generator(device=self.device).manual_seed(seed)

        # LTX, SVD and AnimateDiff all call callback_on_step_end after every
        # denoising step; raising there stops a cancelled job at that step.
        def _on_step_end(_pipe, step, _timestep, callback_kwargs):
            if should_cancel is not None and should_cancel():
                raise GenerationCancelled(os.path.basename(output_dir))
            if progress_fn is not None:
                progress_fn(step + 1, steps)
            return callback_kwargs

        call_kwargs: Dict[str, Any] = {
            "height": height,
            "width": width,
            "num_frames": frame_count,
            "num_inference_steps": steps,
            "generator": generator,
            "callback_on_step_end": _on_step_end,
        }
        # svd (StableVideoDiffusionPipeline) has no text/LoRA conditioning path.
        effective_loras = [] if family == "svd" else (loras or [])
        with loras_applied(pipeline, effective_loras, _resolve_lora_record) as lora_result:
            with offloaded_afterwards(pipeline, pipeline), _inference_mode():
                if strategy == "text-to-video":
                    output = pipeline(**apply_prompt_weights(pipeline, {
                        "prompt": prompt,
                        "negative_prompt": negative_prompt.strip() or DEFAULT_NEGATIVE_PROMPT,
                        **call_kwargs,
                    }))
                else:
                    with decode_data_url_to_image(image_path) as source_image:
                        # Cropped to the clip's shape, never squeezed into it.
                        source = ImageOps.fit(
                            source_image.convert("RGB"), (width, height), Image.Resampling.LANCZOS)
                    if family == "svd":
                        # The VAE decodes every frame at once by default - the
                        # VRAM peak of an SVD run.
                        call_kwargs["decode_chunk_size"] = frames_per_decode(pipeline)
                    output = pipeline(source, **call_kwargs)

        frames = output.frames[0]
        output_path = os.path.join(output_dir, "video.mp4")
        self._export_frames_to_video(frames, output_path, fps=fps)

        result = build_video_result(
            job_id=os.path.basename(output_dir),
            relative_video_path=f"/outputs/{os.path.basename(output_dir)}/video.mp4",
            frame_count=len(frames),
            fps=fps,
            # What was produced, not what was asked for: the frame count is
            # capped per family (plan_video_frame_count).
            duration=round(len(frames) / fps, 3) if fps else 0.0,
            requested_duration=duration,
            seed=seed,
        )
        result["width"], result["height"] = width, height
        applied = self.applied_acceleration.get(model_name)
        if applied is not None:
            result["acceleration"] = {
                "applied": list(applied.applied),
                "skipped": list(applied.skipped),
                "fell_back": list(applied.fell_back),
            }
        result["loras"] = lora_result
        return result

    async def generate_video(
        self,
        job_id: str,
        prompt: str,
        image_path: Optional[str],
        width: int,
        height: int,
        fps: int,
        duration: int,
        steps: int,
        model_name: str,
        seed: Optional[int] = None,
        progress_callback: Optional[Callable[[float], None]] = None,
        acceleration_settings=None,
        loras: Optional[List[Dict[str, Any]]] = None,
        should_cancel: Optional[Callable[[], bool]] = None,
        negative_prompt: str = "",
    ) -> Dict[str, object]:
        output_dir = os.path.join(self.output_dir, job_id)
        Path(output_dir).mkdir(parents=True, exist_ok=True)

        # Same contract as the image path: no seed means a fresh random one,
        # reported back in the result so the run can be reproduced.
        if seed is None:
            seed = random.randint(0, 2**32 - 1)

        if progress_callback:
            progress_callback(5.0)

        # Capture the running loop HERE (async context). progress_fn runs in
        # the executor worker, which has no event loop; call_soon_threadsafe
        # hops each per-step update back onto this one (mirrors the image path).
        loop = asyncio.get_running_loop()
        finished = {"done": False}

        def report(progress: float) -> None:
            # A step update still queued when the run returns must not pull
            # the final 100% back down.
            if progress_callback and not finished["done"]:
                progress_callback(progress)

        def progress_fn(step: int, total: int) -> None:
            if progress_callback and total > 0:
                # 5% is reported before the load; denoising spans 5-95%, the
                # remaining 5% is the MP4 encode.
                loop.call_soon_threadsafe(report, 5.0 + (step / total) * 90.0)

        result = await loop.run_in_executor(
            self.executor,
            self._generate_gated,
            job_id,
            should_cancel,
            prompt,
            image_path,
            width,
            height,
            fps,
            duration,
            steps,
            model_name,
            seed,
            output_dir,
            acceleration_settings,
            loras,
            should_cancel,
            progress_fn,
            negative_prompt,
        )

        finished["done"] = True
        if progress_callback:
            progress_callback(100.0)

        return result

    def _generate_gated(self, job_id: str, should_cancel: Optional[Callable[[], bool]],
                        *args: Any) -> Dict[str, object]:
        """_generate_sync under the process-wide GPU gate (executor worker).

        should_cancel is polled while this job is queued behind another GPU
        job (a job cancelled in the queue never starts); once running, the
        per-step callback inside _generate_sync takes over.
        """
        with gpu_work(f"video job {job_id}", should_cancel=should_cancel,
                      on_cancel=lambda: GenerationCancelled(job_id)):
            return self._generate_sync(*args)
