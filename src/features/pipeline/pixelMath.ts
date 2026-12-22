import { applyEditPipeline, boxBlur } from '@/features/edit/imageFilters';
import { DEFAULT_ADJUSTMENTS, DEFAULT_EDIT_FILTERS } from '@/types/editor';
import type { PipelineStep } from '@/types/pipeline';
import { resampleLanczos3 } from './lanczos';
import { normalizeUpscaleParams } from './stepParams';

/**
 * The pixel math of the pipeline's pixel steps: colour correction, denoise,
 * sharpen and blur run the Edit canvas's own pipeline (imageFilters.ts, the
 * code behind the Adjust sliders, in the same -100 to 100 units); crop/resize
 * picks the source rectangle the image is drawn from; a Lanczos upscale
 * resamples with lanczos.ts.
 *
 * Pure (no DOM, no store), so the pixel step worker (pixelStep.worker.ts) and
 * the main-thread fallback run exactly the same code.
 */

/** What a pixel step needs to run: plain data, so it can be posted to a worker. */
export type PixelStepSpec = Pick<PipelineStep, 'type' | 'params'>;

export interface PixelImage {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Unsharp mask, as the Edit Adjust sharpness slider does it, with a chosen radius. */
function sharpen(data: Uint8ClampedArray, width: number, height: number, amount: number, radius: number) {
  if (amount <= 0) return;
  const soft = boxBlur(data, width, height, radius);
  const k = amount * 1.5;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i] + (data[i] - soft[i]) * k;
    data[i + 1] = data[i + 1] + (data[i + 1] - soft[i + 1]) * k;
    data[i + 2] = data[i + 2] + (data[i + 2] - soft[i + 2]) * k;
  }
}

/**
 * Box blur of `radius`, or a gaussian of standard deviation `radius` made from
 * three box passes (three passes of box radius b have variance b(b + 1)).
 */
function blur(data: Uint8ClampedArray, width: number, height: number, type: string, radius: number) {
  if (radius <= 0) return;
  if (type === 'box') {
    data.set(boxBlur(data, width, height, Math.round(radius)));
    return;
  }
  const passRadius = Math.max(1, Math.round((Math.sqrt(1 + 4 * radius * radius) - 1) / 2));
  let out = data;
  for (let pass = 0; pass < 3; pass += 1) out = boxBlur(out, width, height, passRadius);
  data.set(out);
}

/**
 * Apply a same-size pixel step to RGBA pixels in place. Crop/resize happens
 * when the pixels are read (pixelStepFrame); an upscale changes the size, so
 * it runs through runPixelStep.
 */
export function applyPixelStep(step: PixelStepSpec, data: Uint8ClampedArray, width: number, height: number): void {
  // A step stored without params runs with its defaults.
  const p = step.params ?? {};
  switch (step.type) {
    case 'color-correct':
      applyEditPipeline(
        data,
        width,
        height,
        {
          ...DEFAULT_ADJUSTMENTS,
          brightness: num(p.brightness, 0, -100, 100),
          contrast: num(p.contrast, 0, -100, 100),
          saturation: num(p.saturation, 0, -100, 100),
          temperature: num(p.temperature, 0, -100, 100),
        },
        DEFAULT_EDIT_FILTERS,
      );
      return;
    case 'denoise':
      applyEditPipeline(
        data,
        width,
        height,
        { ...DEFAULT_ADJUSTMENTS, noiseReduction: num(p.strength, 0.5, 0, 1) * 100 },
        DEFAULT_EDIT_FILTERS,
      );
      return;
    case 'sharpen':
      sharpen(data, width, height, num(p.amount, 0.5, 0, 1), Math.round(num(p.radius, 1, 1, 5)));
      return;
    case 'blur':
      blur(data, width, height, p.blurType === 'box' ? 'box' : 'gaussian', num(p.radius, 5, 0, 20));
      return;
    default:
      return;
  }
}

/** The source rectangle to draw and the output size, in source pixels. */
export interface PixelFrame {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  width: number;
  height: number;
}

const ANCHORS: Record<string, [number, number]> = {
  center: [0.5, 0.5],
  'top-left': [0, 0],
  'top-right': [1, 0],
  'bottom-left': [0, 1],
  'bottom-right': [1, 1],
};

/**
 * Crop/resize: scale the image to fill width x height, then crop what spills
 * over at the anchor. Sizes follow the step settings (64 to 4096, default 1024).
 */
export function cropResizeFrame(
  sourceWidth: number,
  sourceHeight: number,
  params: Record<string, unknown> = {},
): PixelFrame {
  const width = Math.round(num(params.width, 1024, 64, 4096));
  const height = Math.round(num(params.height, 1024, 64, 4096));
  const [ax, ay] = ANCHORS[String(params.anchor ?? 'center')] ?? ANCHORS.center;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const sw = Math.round(width / scale);
  const sh = Math.round(height / scale);
  return {
    sx: Math.round((sourceWidth - sw) * ax),
    sy: Math.round((sourceHeight - sh) * ay),
    sw,
    sh,
    width,
    height,
  };
}

/** The whole image, unscaled. */
export function fullFrame(width: number, height: number): PixelFrame {
  return { sx: 0, sy: 0, sw: width, sh: height, width, height };
}

/** The frame a step reads its source through: the crop for crop/resize, else none (all of it). */
export function pixelStepFrame(step: PixelStepSpec, width: number, height: number): PixelFrame | undefined {
  return step.type === 'crop-resize' ? cropResizeFrame(width, height, step.params) : undefined;
}

/**
 * Longest edge a Lanczos upscale may produce. The resample holds the image,
 * an intermediate and the result in memory, then the result is encoded as a
 * PNG through a canvas; 8192 px keeps that within what the renderer can hold.
 */
export const LANCZOS_MAX_EDGE = 8192;

/** The size a Lanczos upscale produces, or a plain refusal past LANCZOS_MAX_EDGE. */
export function lanczosUpscaleSize(width: number, height: number, scale: number): { width: number; height: number } {
  const out = { width: width * scale, height: height * scale };
  if (Math.max(out.width, out.height) > LANCZOS_MAX_EDGE) {
    throw new Error(
      `This image is too large for a Lanczos upscale: ${width}x${height} at ${scale}x would be ` +
        `${out.width}x${out.height} px, and the limit is ${LANCZOS_MAX_EDGE} px on the long edge. ` +
        'Choose 2x, or crop or resize the image first.',
    );
  }
  return out;
}

/** Run a pixel step on an image. Same-size steps work in place; an upscale returns new pixels. */
export function runPixelStep(step: PixelStepSpec, image: PixelImage): PixelImage {
  if (step.type === 'upscale') {
    const { model, scale } = normalizeUpscaleParams(step.params);
    if (model !== 'lanczos') {
      throw new Error('A Real-ESRGAN upscale runs on the AI backend, not as a pixel step.');
    }
    const size = lanczosUpscaleSize(image.width, image.height, scale);
    return {
      pixels: resampleLanczos3(image.pixels, image.width, image.height, size.width, size.height),
      width: size.width,
      height: size.height,
    };
  }
  applyPixelStep(step, image.pixels, image.width, image.height);
  return image;
}
