import { memo, useState } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import type { PipelineStepType, PipelineStep } from '@/types/pipeline';
import { RUNNABLE_STEP_TYPES } from '@/features/pipeline/runPipelineExecution';
import { motion, AnimatePresence } from 'framer-motion';

interface StepTypeOption {
  type: PipelineStepType;
  label: string;
  description: string;
}

const ALL_STEP_TYPES: StepTypeOption[] = [
  { type: 'upscale', label: 'Upscale', description: 'Increase resolution' },
  { type: 'denoise', label: 'Denoise', description: 'Remove noise' },
  { type: 'sharpen', label: 'Sharpen', description: 'Enhance edges' },
  { type: 'face-restore', label: 'Face Restore', description: 'Fix facial details' },
  { type: 'color-correct', label: 'Color Correct', description: 'Adjust colors' },
  { type: 'background-remove', label: 'Background Remove', description: 'Remove background' },
  { type: 'style-transfer', label: 'Style Transfer', description: 'Apply artistic style' },
  { type: 'blur', label: 'Blur', description: 'Apply blur effect' },
  { type: 'crop-resize', label: 'Crop / Resize', description: 'Change dimensions' },
];

/** Only the step types the executor can run (Custom has no operation). */
const STEP_TYPES = ALL_STEP_TYPES.filter((option) => RUNNABLE_STEP_TYPES.includes(option.type));

function makeStep(type: PipelineStepType): PipelineStep {
  return {
    id: `step-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    type,
    label: STEP_TYPES.find((s) => s.type === type)?.label ?? type,
    params: {},
    enabled: true,
  };
}

interface PipelineNodePaletteProps {
  onAddStep?: (type: PipelineStepType) => void;
  className?: string;
}

export const PipelineNodePalette = memo(function PipelineNodePalette({
  onAddStep,
  className,
}: PipelineNodePaletteProps) {
  const [search, setSearch] = useState('');

  const { activePipelineId, pipelines, createPipeline, updatePipeline } = useAppStore(
    useShallow((s) => ({
      activePipelineId: s.activePipelineId,
      pipelines: s.pipelines,
      createPipeline: s.createPipeline,
      updatePipeline: s.updatePipeline,
    }))
  );

  const filtered = STEP_TYPES.filter(
    (st) =>
      st.label.toLowerCase().includes(search.toLowerCase()) ||
      st.description.toLowerCase().includes(search.toLowerCase())
  );

  function handleAdd(type: PipelineStepType) {
    if (onAddStep) {
      onAddStep(type);
      return;
    }

    const step = makeStep(type);

    if (activePipelineId) {
      const pipeline = pipelines.find((p) => p.id === activePipelineId);
      if (pipeline) {
        updatePipeline(pipeline.id, { steps: [...pipeline.steps, step] });
        return;
      }
    }

    createPipeline({
      name: 'New Pipeline',
      description: '',
      steps: [step],
    });
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <h3 className="type-section">Step Types</h3>
      <input
        type="search"
        aria-label="Search step types"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search steps"
        className="recessed-well w-full px-2 py-1.5 text-text-primary placeholder:text-text-muted"
      />

      <div className="flex flex-col gap-0.5 overflow-y-auto">
        <AnimatePresence>
          {filtered.map((st) => (
            <motion.button
              key={st.type}
              type="button"
              layout
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              onClick={() => handleAdd(st.type)}
              className="group flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-elevated"
            >
              <span className="min-w-0 flex-1">
                <span className="mono-label block truncate text-text-primary">{st.label}</span>
                <span className="type-caption block truncate">{st.description}</span>
              </span>
              <span
                aria-hidden="true"
                className="mono-label shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                Add
              </span>
            </motion.button>
          ))}
        </AnimatePresence>

        {filtered.length === 0 && (
          <p className="type-caption py-4 text-center">No steps match your search</p>
        )}
      </div>
    </div>
  );
});
