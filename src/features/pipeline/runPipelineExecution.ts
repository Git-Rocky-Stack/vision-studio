import { useAppStore } from '@/store/appStore';
import { toPreviewUrl } from '@/features/assets/assetRecords';
import { takeEditSource, type EditSource } from '@/features/edit/editSource';
import { runEditTool, type EditToolResult } from '@/features/edit/runEditTool';
import { runGuidedEditTool } from '@/features/edit/runGuidedEditTool';
import type { PipelineDefinition, PipelineStep, PipelineStepType } from '@/types/pipeline';
import { findStyleTransferPreset } from '@/features/edit/styleTransferPresets';
import { createPixelStepRunner } from './pixelSteps';
import {
  normalizeBackgroundRemoveParams,
  normalizeFaceRestoreParams,
  normalizeStyleTransferParams,
  normalizeUpscaleParams,
} from './stepParams';

/**
 * Pipeline executor. A pipeline runs its enabled steps in order on one
 * image, and each step's output becomes the next step's input. AI steps
 * (a Real-ESRGAN upscale, face restore, background remove, style transfer)
 * are real jobs on the existing edit bridge (the same /api/v1/edit and
 * guided-pass jobs the AI Tools panel submits). Colour correct, denoise,
 * sharpen, blur, crop/resize and a Lanczos upscale are pixel steps
 * (pixelSteps.ts), run in a worker where the renderer has one. Every finished
 * frame lands on the Edit canvas exactly like an AI-tool result.
 *
 * Custom steps have no operation, so the palette does not offer them, and a
 * saved pipeline with one enabled is refused before anything runs, with a
 * plain message on that step: a pipeline never half-runs and never pretends
 * to have done something it cannot.
 */

type StepRunner = (
  step: PipelineStep,
  sourcePath: string,
  signal: AbortSignal,
  source: EditSource,
) => Promise<EditToolResult>;

const STEP_LABELS: Record<PipelineStepType, string> = {
  upscale: 'Upscale',
  denoise: 'Denoise',
  sharpen: 'Sharpen',
  'face-restore': 'Face Restore',
  'color-correct': 'Color Correct',
  'background-remove': 'Background Remove',
  'style-transfer': 'Style Transfer',
  blur: 'Blur',
  'crop-resize': 'Crop / Resize',
  custom: 'Custom',
};

export function unsupportedStepMessage(type: PipelineStepType): string {
  return `${STEP_LABELS[type] ?? type} steps cannot run in Vision Studio, so this pipeline cannot run. Remove the step or turn it off.`;
}

export interface StepRunnerDeps {
  editTool?: typeof runEditTool;
  guidedTool?: typeof runGuidedEditTool;
  pixelStep?: StepRunner;
}

/**
 * The runner for each runnable step type (the jobs it calls are injectable
 * for tests). Every runner reads its step through stepParams.ts, the same
 * reading the step settings panel shows, so a run does what the panel says.
 */
export function createStepRunners({
  editTool = runEditTool,
  guidedTool = runGuidedEditTool,
  pixelStep = createPixelStepRunner(),
}: StepRunnerDeps = {}): Partial<Record<PipelineStepType, StepRunner>> {
  return {
    upscale: (step, source_path, signal, source) => {
      const { scale, model, face_enhance } = normalizeUpscaleParams(step.params);
      // Lanczos is a plain resample, run on this machine like the other pixel steps.
      if (model === 'lanczos') return pixelStep(step, source_path, signal, source);
      return editTool('upscale', { source_path, scale, model, face_enhance }, { signal, source });
    },
    'face-restore': (step, source_path, signal, source) =>
      editTool(
        'restore-faces',
        // The backend takes 0 to 100 whole numbers (FaceRestoreRequest).
        { source_path, strength: Math.round(normalizeFaceRestoreParams(step.params).strength * 100) },
        { signal, source },
      ),
    'background-remove': (step, source_path, signal, source) =>
      editTool(
        'remove-background',
        { source_path, edge_refinement: normalizeBackgroundRemoveParams(step.params).edge_refinement },
        { signal, source },
      ),
    'style-transfer': (step, source_path, signal, source) => {
      const { style, prompt, strength } = normalizeStyleTransferParams(step.params);
      return guidedTool(
        'style-transfer',
        {
          source_path,
          styleModifier: findStyleTransferPreset(style)?.modifier ?? '',
          prompt,
          styleStrength: Math.round(strength * 100),
        },
        { signal, source },
      );
    },
    'color-correct': pixelStep,
    denoise: pixelStep,
    sharpen: pixelStep,
    blur: pixelStep,
    'crop-resize': pixelStep,
  };
}

export const STEP_RUNNERS = createStepRunners();

/** The step types a pipeline can run, in palette order. The palette offers only these. */
export const RUNNABLE_STEP_TYPES = Object.keys(STEP_RUNNERS) as PipelineStepType[];

/** First reason this pipeline cannot run, or null when every enabled step maps to a real op. */
export function pipelineUnsupportedReason(
  pipeline: PipelineDefinition,
  runners: Partial<Record<PipelineStepType, StepRunner>> = STEP_RUNNERS,
): string | null {
  const enabled = pipeline.steps.filter((s) => s.enabled);
  if (enabled.length === 0) return 'This pipeline has no enabled steps.';
  const unsupported = enabled.find((s) => !runners[s.type]);
  return unsupported ? unsupportedStepMessage(unsupported.type) : null;
}

const controllers = new Map<string, AbortController>();

export interface StartPipelineRunOptions {
  store?: typeof useAppStore;
  runners?: Partial<Record<PipelineStepType, StepRunner>>;
}

export interface PipelineRunResult {
  executionId: string | null;
  status: 'complete' | 'error' | 'cancelled';
  error?: string;
  /** The finished picture; its `canvas` is null when it waits in Assets instead of being shown. */
  output?: EditSource;
}

/**
 * Record and execute a pipeline run on `sourcePath`. Resolves when the run
 * ends; status and per-step results stream into pipelineExecutions.
 */
export async function startPipelineRun(
  pipelineId: string,
  sourcePath: string,
  { store = useAppStore, runners = STEP_RUNNERS }: StartPipelineRunOptions = {},
): Promise<PipelineRunResult> {
  const pipeline = store.getState().pipelines.find((p) => p.id === pipelineId);
  const executionId = store.getState().runPipeline(pipelineId, sourcePath);
  if (!pipeline || !executionId) {
    return { executionId: null, status: 'error', error: 'Pipeline not found.' };
  }
  const state = () => store.getState();

  const fail = (error: string, stepId?: string): PipelineRunResult => {
    if (stepId) state().updatePipelineStepResult(executionId, stepId, { status: 'error', error });
    state().updatePipelineExecution(executionId, { status: 'error', error });
    return { executionId, status: 'error', error };
  };

  // Refuse up front: never run half a pipeline and stop at a step that was
  // never going to work.
  const enabledSteps = pipeline.steps.filter((s) => s.enabled);
  if (enabledSteps.length === 0) {
    return fail('This pipeline has no enabled steps.');
  }
  const unsupported = enabledSteps.find((s) => !runners[s.type]);
  if (unsupported) {
    return fail(unsupportedStepMessage(unsupported.type), unsupported.id);
  }

  const controller = new AbortController();
  controllers.set(executionId, controller);
  state().updatePipelineExecution(executionId, { status: 'running' });

  try {
    // Each step works on the output of the one before, whatever is opened on
    // the canvas meanwhile.
    let source: EditSource =
      state().currentImageAssetPath === sourcePath
        ? await takeEditSource({ store })
        : { path: sourcePath, preview: toPreviewUrl(sourcePath), canvas: null };
    for (const [index, step] of pipeline.steps.entries()) {
      if (controller.signal.aborted) break;
      if (!step.enabled) {
        state().updatePipelineStepResult(executionId, step.id, { status: 'skipped' });
        continue;
      }
      state().updatePipelineExecution(executionId, { currentStepIndex: index });
      state().updatePipelineStepResult(executionId, step.id, { status: 'running' });

      let result: EditToolResult;
      try {
        result = await runners[step.type]!(step, source.path, controller.signal, source);
      } catch (error) {
        result = { ok: false, error: error instanceof Error ? error.message : 'Step failed.' };
      }

      if (controller.signal.aborted) break;
      if (!result.ok) {
        // A run with no error and no abort is a backend-side cancel.
        return fail(result.error ?? `${step.label} was cancelled.`, step.id);
      }

      source = result.output ?? source;
      state().updatePipelineStepResult(executionId, step.id, {
        status: 'complete',
        output: source.preview,
        ...(result.notice ? { notice: result.notice } : {}),
      });
    }

    if (controller.signal.aborted) {
      state().cancelPipelineExecution(executionId);
      return { executionId, status: 'cancelled' };
    }
    state().updatePipelineExecution(executionId, { status: 'complete', finalOutput: source.path });
    return { executionId, status: 'complete', output: source };
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'The pipeline failed.');
  } finally {
    controllers.delete(executionId);
  }
}

/** Stop a running execution: aborts its in-flight job and marks it cancelled. */
export function cancelPipelineRun(executionId: string, store: typeof useAppStore = useAppStore): void {
  controllers.get(executionId)?.abort();
  store.getState().cancelPipelineExecution(executionId);
}
