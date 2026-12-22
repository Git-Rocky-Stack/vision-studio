import {
  DEFAULT_STYLE_TRANSFER_PRESET_ID,
  findStyleTransferPreset,
} from '@/features/edit/styleTransferPresets';
import type { PipelineStep } from '@/types/pipeline';

/**
 * One reading of a step's stored params, shared by the step settings panel
 * and the step runners, so the panel always shows what a run will do.
 *
 * Pipelines saved by earlier builds can carry options that never ran (an
 * upscale model 'SwinIR', a face restore 'CodeFormer', a background remover
 * 'RMBG' or 'SAM', a style transfer reference path, a style the panel never
 * showed). They are read here as the nearest thing that does run, and the
 * panel shows that, so a stored pipeline loads, shows and runs the same thing.
 * Pixel step params pass through: pixelMath.ts clamps them itself.
 */

export type UpscaleModel = 'general' | 'anime' | 'lanczos';

/**
 * The upscalers that run: the backend's two Real-ESRGAN records
 * (edit-realesrgan-x4plus and edit-realesrgan-x4plus-anime) and a non-AI
 * Lanczos-3 resample run on this machine (lanczos.ts).
 */
export const UPSCALE_MODEL_OPTIONS: readonly { value: UpscaleModel; label: string }[] = [
  { value: 'general', label: 'Real-ESRGAN' },
  { value: 'anime', label: 'Real-ESRGAN Anime' },
  { value: 'lanczos', label: 'Lanczos' },
];

export interface UpscaleParams {
  scale: 2 | 4;
  model: UpscaleModel;
  /** The backend's GFPGAN pass after a Real-ESRGAN upscale. Never on Lanczos. */
  face_enhance: boolean;
}

export interface FaceRestoreParams {
  /** 0 to 1 in the panel; the backend takes 0 to 100. */
  strength: number;
}

export interface BackgroundRemoveParams {
  /** 0 to 100, the backend's U2-Net mask feather. */
  edge_refinement: number;
}

export interface StyleTransferParams {
  /** A STYLE_TRANSFER_PRESETS id. */
  style: string;
  /** Optional description that leads the prompt (before the preset's style text). */
  prompt: string;
  /** 0 to 1 in the panel; the guided pass takes 0 to 100. */
  strength: number;
}

export const DEFAULT_FACE_RESTORE_STRENGTH = 0.8;
export const DEFAULT_EDGE_REFINEMENT = 50;
export const DEFAULT_STYLE_STRENGTH = 0.8;

function finite(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const UPSCALE_MODEL_ALIASES: Record<string, UpscaleModel> = {
  general: 'general',
  'real-esrgan': 'general',
  // SwinIR never ran; Real-ESRGAN is the AI upscaler that does.
  swinir: 'general',
  anime: 'anime',
  'real-esrgan anime': 'anime',
  lanczos: 'lanczos',
};

export function normalizeUpscaleParams(params: Record<string, unknown> = {}): UpscaleParams {
  const model =
    (typeof params.model === 'string' && UPSCALE_MODEL_ALIASES[params.model.trim().toLowerCase()]) ||
    'general';
  return {
    scale: (finite(params.scale) ?? 4) <= 2 ? 2 : 4,
    model,
    face_enhance: model !== 'lanczos' && params.face_enhance === true,
  };
}

export function normalizeFaceRestoreParams(params: Record<string, unknown> = {}): FaceRestoreParams {
  return { strength: clamp(finite(params.strength) ?? DEFAULT_FACE_RESTORE_STRENGTH, 0, 1) };
}

export function normalizeBackgroundRemoveParams(params: Record<string, unknown> = {}): BackgroundRemoveParams {
  return {
    edge_refinement: Math.round(clamp(finite(params.edge_refinement) ?? DEFAULT_EDGE_REFINEMENT, 0, 100)),
  };
}

export function normalizeStyleTransferParams(params: Record<string, unknown> = {}): StyleTransferParams {
  return {
    style: findStyleTransferPreset(params.style)?.id ?? DEFAULT_STYLE_TRANSFER_PRESET_ID,
    prompt: typeof params.prompt === 'string' ? params.prompt : '',
    strength: clamp(finite(params.strength) ?? DEFAULT_STYLE_STRENGTH, 0, 1),
  };
}

/** The params the panel shows and the runner runs for this step. */
export function normalizeStepParams(step: Pick<PipelineStep, 'type' | 'params'>): Record<string, unknown> {
  const params = step.params ?? {};
  switch (step.type) {
    case 'upscale':
      return { ...normalizeUpscaleParams(params) };
    case 'face-restore':
      return { ...normalizeFaceRestoreParams(params) };
    case 'background-remove':
      return { ...normalizeBackgroundRemoveParams(params) };
    case 'style-transfer':
      return { ...normalizeStyleTransferParams(params) };
    default:
      return params;
  }
}
