import { useAppStore } from '@/store/appStore';
import { toPreviewUrl } from '@/features/assets/assetRecords';
import { registerSavedEditFile, type SaveDataUrlApi } from '@/features/edit/exportEdit';
import { applyEditPipeline, boxBlur } from '@/features/edit/imageFilters';
import { loadEditableImage } from '@/features/edit/pixelAccess';
import { BLEND_PIXELS_UNREADABLE, canvasPixelIo } from '@/features/edit/regionBlendRunner';
import type { EditToolResult } from '@/features/edit/runEditTool';
import { DEFAULT_ADJUSTMENTS, DEFAULT_EDIT_FILTERS } from '@/types/editor';
import type { PipelineStep, PipelineStepType } from '@/types/pipeline';

/**
 * Pipeline steps that are plain pixel operations: colour correction, denoise,
 * sharpen, blur and crop/resize. They run on the Edit canvas's own pixel
 * pipeline (imageFilters.ts, the code behind the Adjust sliders, in the same
 * -100 to 100 units), then save the result as a new asset and land it on the
 * Edit canvas the way Blend Edges does (regionBlendRunner.ts), so the next
 * step reads it like the output of an AI edit step.
 */

export type PixelStepType = Extract<
  PipelineStepType,
  'color-correct' | 'denoise' | 'sharpen' | 'blur' | 'crop-resize'
>;

export const PIXEL_STEP_TYPES: readonly PixelStepType[] = [
  'color-correct',
  'denoise',
  'sharpen',
  'blur',
  'crop-resize',
];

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

/** Apply a pixel step to RGBA pixels in place. Crop/resize happens when the pixels are read. */
export function applyPixelStep(step: PipelineStep, data: Uint8ClampedArray, width: number, height: number): void {
  const p = step.params;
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
  params: Record<string, unknown>,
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

export interface PixelStepIo {
  /** RGBA pixels of `src`; `frame` picks the source rectangle and output size (default: all of it, unscaled). */
  readPixels: (
    src: string,
    frame?: (naturalWidth: number, naturalHeight: number) => PixelFrame,
  ) => Promise<{ pixels: Uint8ClampedArray; width: number; height: number }>;
  /** RGBA pixels to a PNG data URL. */
  encodePng: (pixels: Uint8ClampedArray, width: number, height: number) => string;
}

export const canvasPixelStepIo: PixelStepIo = {
  async readPixels(src, frame) {
    const { image, pixelAccess } = await loadEditableImage(src);
    if (!pixelAccess) throw new Error(BLEND_PIXELS_UNREADABLE);
    const naturalWidth = image.naturalWidth;
    const naturalHeight = image.naturalHeight;
    const f = frame
      ? frame(naturalWidth, naturalHeight)
      : { sx: 0, sy: 0, sw: naturalWidth, sh: naturalHeight, width: naturalWidth, height: naturalHeight };
    const canvas = document.createElement('canvas');
    canvas.width = f.width;
    canvas.height = f.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('a 2D canvas is not available');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, f.sx, f.sy, f.sw, f.sh, 0, 0, f.width, f.height);
    return { pixels: context.getImageData(0, 0, f.width, f.height).data, width: f.width, height: f.height };
  },
  encodePng: canvasPixelIo.encodePng,
};

export interface PixelStepRunnerOptions {
  io?: PixelStepIo;
  assetsApi?: SaveDataUrlApi;
  store?: typeof useAppStore;
}

function stepFileName(sourcePath: string, type: string): string {
  const base = sourcePath.split(/[\\/]/).pop() ?? 'image';
  const stem = base.replace(/\.[a-z0-9]+$/i, '') || 'image';
  return `${stem}-${type}-${Date.now()}.png`;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** A pipeline step runner for the pixel steps (the StepRunner shape in runPipelineExecution.ts). */
export function createPixelStepRunner({ io = canvasPixelStepIo, assetsApi, store = useAppStore }: PixelStepRunnerOptions = {}) {
  return async (step: PipelineStep, sourcePath: string, signal: AbortSignal): Promise<EditToolResult> => {
    if (signal.aborted) return { ok: false };
    const api = assetsApi ?? ((typeof window !== 'undefined' ? window.electron?.assets : undefined) ?? {}) as SaveDataUrlApi;
    if (typeof api.saveDataUrl !== 'function') {
      return { ok: false, error: `${step.label} needs the assets.saveDataUrl bridge, which this build does not include.` };
    }

    let read: Awaited<ReturnType<PixelStepIo['readPixels']>>;
    try {
      read = await io.readPixels(
        toPreviewUrl(sourcePath),
        step.type === 'crop-resize' ? (w, h) => cropResizeFrame(w, h, step.params) : undefined,
      );
    } catch (error) {
      return { ok: false, error: `${step.label} could not read the image: ${errorMessage(error, 'the read failed')}` };
    }
    if (signal.aborted) return { ok: false };

    applyPixelStep(step, read.pixels, read.width, read.height);

    try {
      const saved = await api.saveDataUrl({
        dataUrl: io.encodePng(read.pixels, read.width, read.height),
        fileName: stepFileName(sourcePath, step.type),
      });
      if (!saved.success || !saved.file) {
        return { ok: false, error: `${step.label} could not save its result: ${saved.error || 'the save failed'}` };
      }
      if (signal.aborted) return { ok: false };
      const asset = registerSavedEditFile(store, saved.file);
      store.getState().setCurrentImage(asset.previewUrl, asset.path);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: `${step.label} could not save its result: ${errorMessage(error, 'the save failed')}` };
    }
  };
}
