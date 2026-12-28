import { useAppStore } from '@/store/appStore';
import { toPreviewUrl } from '@/features/assets/assetRecords';
import { registerSavedEditFile, type SaveDataUrlApi } from '@/features/edit/exportEdit';
import { landEditResult, type EditSource } from '@/features/edit/editSource';
import type { EditToolResult } from '@/features/edit/runEditTool';
import type { PipelineStep, PipelineStepType } from '@/types/pipeline';
import {
  createDefaultPixelEngine,
  createMainThreadPixelEngine,
  PixelStepError,
  type PixelStepEngine,
  type PixelStepIo,
} from './pixelStepEngine';

export {
  applyPixelStep,
  cropResizeFrame,
  LANCZOS_MAX_EDGE,
  runPixelStep,
  type PixelFrame,
  type PixelImage,
} from './pixelMath';
export { canvasPixelStepIo, type PixelStepIo } from './pixelStepEngine';

/**
 * Pipeline steps that are plain pixel operations: colour correction, denoise,
 * sharpen, blur and crop/resize, and an Upscale set to Lanczos. Their pixel
 * math (pixelMath.ts) runs in a worker where the renderer has one
 * (pixelStepEngine.ts), so a large image never stalls the interface. The
 * result is saved as a new asset and lands on the Edit canvas the way Blend
 * Edges does (regionBlendRunner.ts), so the next step reads it like the
 * output of an AI edit step.
 */

export type PixelStepType = Extract<
  PipelineStepType,
  'color-correct' | 'denoise' | 'sharpen' | 'blur' | 'crop-resize'
>;

/** The steps that always run as pixel steps (an Upscale does only when set to Lanczos). */
export const PIXEL_STEP_TYPES: readonly PixelStepType[] = [
  'color-correct',
  'denoise',
  'sharpen',
  'blur',
  'crop-resize',
];

export interface PixelStepRunnerOptions {
  /** Run on this thread through this io (tests); default: the worker where supported. */
  io?: PixelStepIo;
  engine?: PixelStepEngine;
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

function stepFailure(label: string, error: unknown): string {
  if (error instanceof PixelStepError) {
    if (error.stage === 'read') return `${label} could not read the image: ${error.message}`;
    if (error.stage === 'encode') return `${label} could not encode its result: ${error.message}`;
    // The step's own refusal (a Lanczos upscale past its size limit) says it all.
    return error.message;
  }
  return `${label} failed: ${errorMessage(error, 'the step failed')}`;
}

/** A pipeline step runner for the pixel steps (the StepRunner shape in runPipelineExecution.ts). */
export function createPixelStepRunner({ io, engine, assetsApi, store = useAppStore }: PixelStepRunnerOptions = {}) {
  const pixelEngine = engine ?? (io ? createMainThreadPixelEngine(io) : createDefaultPixelEngine());
  return async (
    step: PipelineStep,
    sourcePath: string,
    signal: AbortSignal,
    source: EditSource,
  ): Promise<EditToolResult> => {
    if (signal.aborted) return { ok: false };
    const api = assetsApi ?? ((typeof window !== 'undefined' ? window.electron?.assets : undefined) ?? {}) as SaveDataUrlApi;
    if (typeof api.saveDataUrl !== 'function') {
      return { ok: false, error: `${step.label} needs the assets.saveDataUrl bridge, which this build does not include.` };
    }

    let output: Awaited<ReturnType<PixelStepEngine['run']>>;
    try {
      output = await pixelEngine.run({ type: step.type, params: step.params }, toPreviewUrl(sourcePath), signal);
    } catch (error) {
      return { ok: false, error: stepFailure(step.label, error) };
    }
    // A cancelled run discards whatever the step produced.
    if (!output || signal.aborted) return { ok: false };

    try {
      const saved = await api.saveDataUrl({
        dataUrl: output.dataUrl,
        fileName: stepFileName(sourcePath, step.type),
      });
      if (!saved.success || !saved.file) {
        return { ok: false, error: `${step.label} could not save its result: ${saved.error || 'the save failed'}` };
      }
      if (signal.aborted) return { ok: false };
      const asset = registerSavedEditFile(store, saved.file);
      return {
        ok: true,
        output: landEditResult(store, source.canvas, { path: asset.path, preview: asset.previewUrl }),
      };
    } catch (error) {
      return { ok: false, error: `${step.label} could not save its result: ${errorMessage(error, 'the save failed')}` };
    }
  };
}
