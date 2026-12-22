import { memo, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import type { PipelineDefinition, PipelineStepType } from '@/types/pipeline';
import { PipelineNode } from './PipelineNode';
import { PipelineNodePalette } from './PipelineNodePalette';
import { PipelineNodeConfig } from './PipelineNodeConfig';
import { PipelinePreview } from './PipelinePreview';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { MonoLabel } from '@/components/hardware';
import { useFocusWhen } from '@/hooks/useFocusWhen';
import { motion, AnimatePresence } from 'framer-motion';
import {
  cancelPipelineRun,
  pipelineUnsupportedReason,
  startPipelineRun,
} from '@/features/pipeline/runPipelineExecution';

interface PipelineBuilderProps {
  pipeline: PipelineDefinition;
  className?: string;
}

export const PipelineBuilder = memo(function PipelineBuilder({
  pipeline,
  className,
}: PipelineBuilderProps) {
  const [selectedStepIndex, setSelectedStepIndex] = useState<number | null>(null);
  const [showPalette, setShowPalette] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  // Editing replaces the name button: focus follows into the field.
  useFocusWhen(nameInputRef, editingName);
  const [nameValue, setNameValue] = useState(pipeline.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const {
    updatePipeline,
    deletePipeline,
    duplicatePipeline,
    setActivePipelineId,
    pipelineExecutions,
    currentImageAssetPath,
  } = useAppStore(
    useShallow((s) => ({
      updatePipeline: s.updatePipeline,
      deletePipeline: s.deletePipeline,
      duplicatePipeline: s.duplicatePipeline,
      setActivePipelineId: s.setActivePipelineId,
      pipelineExecutions: s.pipelineExecutions,
      currentImageAssetPath: s.currentImageAssetPath,
    }))
  );
  // Built-in presets are read-only (the store refuses edits to them): they
  // offer Duplicate for an editable copy instead of step controls.
  const readOnly = pipeline.isBuiltIn;

  const selectedStep = selectedStepIndex !== null ? pipeline.steps[selectedStepIndex] : null;

  // The most recent run of this pipeline (executions are appended).
  const execution =
    [...pipelineExecutions].reverse().find((e) => e.pipelineId === pipeline.id) ?? null;
  const isRunning = execution?.status === 'running' || execution?.status === 'queued';
  const unsupported = pipelineUnsupportedReason(pipeline);
  const runBlockedReason =
    unsupported ?? (!currentImageAssetPath ? 'Open an image on the Canvas tab first.' : null);

  function handleAddStep(type: PipelineStepType) {
    const id = crypto.randomUUID();
    const labels: Record<string, string> = {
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
    const step = { id, type, label: labels[type] ?? type, params: {}, enabled: true };
    updatePipeline(pipeline.id, { steps: [...pipeline.steps, step] });
    setShowPalette(false);
  }

  function handleRemoveStep(index: number) {
    const next = pipeline.steps.filter((_, i) => i !== index);
    updatePipeline(pipeline.id, { steps: next });
    if (selectedStepIndex === index) {
      setSelectedStepIndex(null);
    } else if (selectedStepIndex !== null && selectedStepIndex > index) {
      setSelectedStepIndex(selectedStepIndex - 1);
    }
  }

  function handleToggleStep(index: number) {
    const next = pipeline.steps.map((s, i) =>
      i === index ? { ...s, enabled: !s.enabled } : s
    );
    updatePipeline(pipeline.id, { steps: next });
  }

  function handleUpdateStepParams(index: number, params: Record<string, unknown>) {
    const next = pipeline.steps.map((s, i) => {
      if (i !== index) return s;
      const enabled = params._enabled as boolean | undefined;
      const clean = { ...params };
      delete clean._enabled;
      return { ...s, params: clean, ...(enabled !== undefined ? { enabled } : {}) };
    });
    updatePipeline(pipeline.id, { steps: next });
  }

  function handleSaveName() {
    if (nameValue.trim()) {
      updatePipeline(pipeline.id, { name: nameValue.trim() });
    } else {
      setNameValue(pipeline.name);
    }
    setEditingName(false);
  }

  function handleDuplicate() {
    duplicatePipeline(pipeline.id, `${pipeline.name} Copy`);
    // The copy is appended; open it so its steps can be edited straight away.
    const copy = useAppStore.getState().pipelines.at(-1);
    if (copy && copy.id !== pipeline.id) setActivePipelineId(copy.id);
  }

  function handleConfirmDelete() {
    setConfirmingDelete(false);
    if (!pipeline.isBuiltIn) {
      deletePipeline(pipeline.id);
    }
  }

  const stepCount = pipeline.steps.length;

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      {/* Name row: the pipeline name is the panel heading. Built-in pipelines
          can't be renamed or deleted, so they carry a Built-in label instead
          of Rename. */}
      <div className="flex min-h-11 items-center gap-2 border-b border-border px-3 py-2">
        {editingName ? (
          <input
            ref={nameInputRef}
            type="text"
            aria-label="Pipeline name"
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            onBlur={handleSaveName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveName();
              if (e.key === 'Escape') {
                // Claimed, so the workspace's own Escape (the review drawer) ignores it.
                e.preventDefault();
                e.stopPropagation();
                setNameValue(pipeline.name);
                setEditingName(false);
              }
            }}
            className="recessed-well min-w-0 flex-1 px-2 py-1 text-text-primary"
          />
        ) : (
          <>
            <h2 className="type-section min-w-0 flex-1 truncate" title={pipeline.name}>
              {pipeline.name}
            </h2>
            {pipeline.isBuiltIn ? (
              <MonoLabel tone="muted" className="shrink-0">
                Built-in
              </MonoLabel>
            ) : (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setEditingName(true);
                  setNameValue(pipeline.name);
                }}
                aria-label="Rename pipeline"
              >
                Rename
              </Button>
            )}
          </>
        )}
      </div>

      {/* Actions. Edits save as they are made, so there is no Save button.
          Run executes the steps on the image open on the Edit canvas. */}
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        {isRunning && execution ? (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => cancelPipelineRun(execution.id)}
            aria-label="Cancel pipeline run"
          >
            Cancel
          </Button>
        ) : (
          <Button
            variant="primary"
            size="xs"
            onClick={() => {
              if (currentImageAssetPath && !runBlockedReason) {
                void startPipelineRun(pipeline.id, currentImageAssetPath);
                setSelectedStepIndex((index) => index ?? 0);
              }
            }}
            disabled={Boolean(runBlockedReason)}
            title={runBlockedReason ?? 'Run on the image open on the Edit canvas'}
            aria-label="Run pipeline"
          >
            Run
          </Button>
        )}

        {!readOnly && (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setShowPalette(!showPalette)}
            aria-label="Add step"
            aria-expanded={showPalette}
          >
            Add step
          </Button>
        )}

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={handleDuplicate}
            aria-label="Duplicate pipeline"
            title="Duplicate pipeline"
          >
            Duplicate
          </Button>

          {!pipeline.isBuiltIn && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setConfirmingDelete(true)}
              aria-label="Delete pipeline"
              aria-haspopup="dialog"
              className="hover:text-status-error"
            >
              Delete
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete Pipeline"
        message={`Delete the pipeline "${pipeline.name}" and its ${stepCount} step${stepCount === 1 ? '' : 's'}? Images it already produced stay in the library.`}
        confirmLabel="Delete Pipeline"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmingDelete(false)}
      />

      {/* One scroll region below the fixed rows, so the chain, the step
          settings and the preview stack in a narrow dock instead of
          squeezing each other. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {(pipeline.description || readOnly || unsupported || runBlockedReason) && (
          <div className="flex flex-col gap-1 border-b border-border px-3 py-2">
            {pipeline.description && <p className="type-caption">{pipeline.description}</p>}
            {readOnly && (
              <p className="type-caption">
                Built-in pipelines are read-only. Duplicate this one to change its steps.
              </p>
            )}
            {unsupported ? (
              <p className="type-caption">
                <span className="text-status-warning">{unsupported}</span>
              </p>
            ) : runBlockedReason ? (
              <p className="type-caption">{runBlockedReason}</p>
            ) : null}
          </div>
        )}

        {/* Step palette */}
        <AnimatePresence>
          {showPalette && !readOnly && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-b border-border"
            >
              <div className="max-h-64 overflow-y-auto p-3">
                <PipelineNodePalette onAddStep={handleAddStep} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Step chain, top to bottom: each step runs on the output of the
            one above it. */}
        {pipeline.steps.length === 0 ? (
          <EmptyState
            className="h-auto"
            title="No steps"
            description="Each step runs on the output of the step before it."
          >
            {!readOnly && (
              <Button variant="secondary" size="sm" onClick={() => setShowPalette(true)}>
                Browse steps
              </Button>
            )}
          </EmptyState>
        ) : (
          <div className="flex flex-col p-3">
            {pipeline.steps.map((step, i) => (
              <PipelineNode
                key={step.id}
                step={step}
                index={i}
                isSelected={selectedStepIndex === i}
                isFirst={i === 0}
                isLast={i === pipeline.steps.length - 1}
                readOnly={readOnly}
                onSelect={() => setSelectedStepIndex(selectedStepIndex === i ? null : i)}
                onToggle={() => handleToggleStep(i)}
                onRemove={() => handleRemoveStep(i)}
              />
            ))}

            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowPalette(true)}
                aria-label="Add step"
                className="mono-label mt-2 h-9 rounded-md border border-dashed border-border text-text-muted transition-colors hover:border-border-hover hover:bg-elevated hover:text-text-primary"
              >
                Add step
              </button>
            )}
          </div>
        )}

        {/* Selected step: settings, then the run preview */}
        {selectedStep && (
          <div className="flex flex-col border-t border-border">
            {!readOnly && (
              <PipelineNodeConfig
                step={selectedStep}
                onUpdate={(params) => {
                  if (selectedStepIndex !== null) {
                    handleUpdateStepParams(selectedStepIndex, params);
                  }
                }}
              />
            )}
            <div className={cn('p-3', !readOnly && 'border-t border-border')}>
              <PipelinePreview
                execution={execution}
                stepIndex={selectedStepIndex}
                onStepSelect={setSelectedStepIndex}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
