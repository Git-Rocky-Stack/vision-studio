import type { AppSet } from '../appStore.types';
import type {
  PipelineDefinition,
  PipelineStep,
  PipelineExecution,
  StepExecutionResult,
} from '@/types/pipeline';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function now(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Built-in presets
// ---------------------------------------------------------------------------

function builtInPresets(): PipelineDefinition[] {
  const t = now();
  return [
    {
      id: 'builtin-upscale-4x',
      name: 'Upscale 4x',
      description: 'Upscale image to 4x resolution with detail enhancement',
      steps: [
        { id: 's1', type: 'upscale', label: 'Upscale 4x', params: { scale: 4 }, enabled: true },
      ],
      isBuiltIn: true,
      created: t,
      modified: t,
    },
    {
      id: 'builtin-face-restore',
      name: 'Face Restore',
      description: 'Restore and enhance facial details',
      steps: [
        { id: 's1', type: 'face-restore', label: 'Face Restore', params: { strength: 0.8 }, enabled: true },
      ],
      isBuiltIn: true,
      created: t,
      modified: t,
    },
    {
      id: 'builtin-denoise-clean',
      name: 'Denoise Clean',
      description: 'Remove noise while preserving details',
      steps: [
        { id: 's1', type: 'denoise', label: 'Denoise', params: { strength: 0.5 }, enabled: true },
      ],
      isBuiltIn: true,
      created: t,
      modified: t,
    },
    {
      id: 'builtin-bg-remove',
      name: 'Background Remove',
      description: 'Remove background and create transparent PNG',
      steps: [
        { id: 's1', type: 'background-remove', label: 'Background Remove', params: {}, enabled: true },
      ],
      isBuiltIn: true,
      created: t,
      modified: t,
    },
    {
      id: 'builtin-style-transfer',
      name: 'Style Transfer',
      description: 'Repaint the image in the Van Gogh style with the selected image model',
      steps: [
        { id: 's1', type: 'style-transfer', label: 'Style Transfer', params: { style: 'van-gogh' }, enabled: true },
      ],
      isBuiltIn: true,
      created: t,
      modified: t,
    },
    {
      id: 'builtin-hdr-enhance',
      name: 'HDR Enhance',
      description: 'Enhance dynamic range and color vibrancy',
      steps: [
        // Colour values are the step settings' -100 to 100 offsets (the Edit
        // Adjust units): +20 saturation and +10 contrast, i.e. x1.2 and x1.1.
        { id: 's1', type: 'color-correct', label: 'HDR Color', params: { saturation: 20, contrast: 10 }, enabled: true },
        { id: 's2', type: 'sharpen', label: 'Detail Sharpen', params: { amount: 0.3 }, enabled: true },
      ],
      isBuiltIn: true,
      created: t,
      modified: t,
    },
  ];
}

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

export const pipelineInitialState = {
  pipelines: builtInPresets(),
  activePipelineId: null as string | null,
  pipelineExecutions: [] as PipelineExecution[],
};

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export function createPipelineActions(set: AppSet) {
  return {
    createPipeline: (params: { name: string; description: string; steps: PipelineStep[] }) =>
      set((s) => ({
        pipelines: [
          ...s.pipelines,
          {
            id: crypto.randomUUID(),
            name: params.name,
            description: params.description,
            steps: params.steps,
            isBuiltIn: false,
            created: now(),
            modified: now(),
          },
        ],
      })),

    /** Built-in presets are read-only: duplicate one to get an editable copy. */
    updatePipeline: (id: string, updates: Partial<Pick<PipelineDefinition, 'name' | 'description' | 'steps'>>) =>
      set((s) => {
        const pipeline = s.pipelines.find((p) => p.id === id);
        if (!pipeline || pipeline.isBuiltIn) return s;
        return {
          pipelines: s.pipelines.map((p) => (p.id === id ? { ...p, ...updates, modified: now() } : p)),
        };
      }),

    deletePipeline: (id: string) =>
      set((s) => {
        const pipeline = s.pipelines.find((p) => p.id === id);
        if (pipeline?.isBuiltIn) return s; // Cannot delete built-in presets
        return { pipelines: s.pipelines.filter((p) => p.id !== id) };
      }),

    duplicatePipeline: (id: string, newName: string) =>
      set((s) => {
        const source = s.pipelines.find((p) => p.id === id);
        if (!source) return s;
        return {
          pipelines: [
            ...s.pipelines,
            {
              ...source,
              id: crypto.randomUUID(),
              name: newName,
              isBuiltIn: false,
              created: now(),
              modified: now(),
            },
          ],
        };
      }),

    /**
     * Enqueue an execution record and return its id. This only records the
     * run; src/features/pipeline/runPipelineExecution.ts (startPipelineRun)
     * actually executes the steps and drives the record's status.
     */
    runPipeline: (pipelineId: string, sourceImageId: string): string | null => {
      let id: string | null = null;
      set((s) => {
        const pipeline = s.pipelines.find((p) => p.id === pipelineId);
        if (!pipeline) return s;
        id = crypto.randomUUID();
        return {
          pipelineExecutions: [
            ...s.pipelineExecutions,
            {
              id,
              pipelineId,
              sourceImageId,
              status: 'queued' as const,
              currentStepIndex: 0,
              stepResults: pipeline.steps.map((step) => ({
                stepId: step.id,
                status: 'pending' as const,
              })),
              created: now(),
            },
          ],
        };
      });
      return id;
    },

    updatePipelineExecution: (
      executionId: string,
      updates: Partial<Pick<PipelineExecution, 'status' | 'currentStepIndex' | 'finalOutput' | 'error'>>,
    ) =>
      set((s) => ({
        pipelineExecutions: s.pipelineExecutions.map((e) =>
          e.id === executionId ? { ...e, ...updates } : e
        ),
      })),

    updatePipelineStepResult: (
      executionId: string,
      stepId: string,
      updates: Partial<Omit<StepExecutionResult, 'stepId'>>,
    ) =>
      set((s) => ({
        pipelineExecutions: s.pipelineExecutions.map((e) =>
          e.id === executionId
            ? {
                ...e,
                stepResults: e.stepResults.map((r) => (r.stepId === stepId ? { ...r, ...updates } : r)),
              }
            : e
        ),
      })),

    /** Marks the record cancelled; the executor's abort signal stops the job. */
    cancelPipelineExecution: (executionId: string) =>
      set((s) => ({
        pipelineExecutions: s.pipelineExecutions.map((e) =>
          e.id === executionId && (e.status === 'queued' || e.status === 'running')
            ? {
                ...e,
                status: 'cancelled' as const,
                stepResults: e.stepResults.map((r) =>
                  r.status === 'running' || r.status === 'pending'
                    ? { ...r, status: r.status === 'running' ? ('error' as const) : r.status, error: r.status === 'running' ? 'Cancelled' : r.error }
                    : r
                ),
              }
            : e
        ),
      })),

    setActivePipelineId: (id: string | null) => set({ activePipelineId: id }),
  };
}
