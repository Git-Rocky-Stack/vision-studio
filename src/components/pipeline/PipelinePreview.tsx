import { memo } from 'react';
import { cn } from '@/utils/cn';
import { ImageWithFallback } from '@/components/ui/ImageWithFallback';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { EmptyState } from '@/components/ui/EmptyState';
import { segmentClass, SEGMENT_GROUP_CLASS } from '@/components/ui/segment';
import { Led } from '@/components/hardware';
import type { PipelineExecution, StepExecutionStatus } from '@/types/pipeline';

/**
 * Each step's run status as an LED (DESIGN.md LED palette): cue while it runs,
 * play when it is done, rec on error. Pending and skipped steps are unlit.
 */
const STATUS_LED: Record<StepExecutionStatus, { color: string; lit: boolean }> = {
  pending: { color: 'var(--color-border-hover)', lit: false },
  running: { color: 'cue', lit: true },
  complete: { color: 'play', lit: true },
  error: { color: 'rec', lit: true },
  skipped: { color: 'var(--color-border-hover)', lit: false },
};

interface PipelinePreviewProps {
  execution: PipelineExecution | null;
  stepIndex: number | null;
  /**
   * Move the preview to another step. When omitted the step markers degrade
   * to plain status indicators rather than announcing themselves as buttons
   * that do nothing.
   */
  onStepSelect?: (index: number) => void;
  className?: string;
}

export const PipelinePreview = memo(function PipelinePreview({
  execution,
  stepIndex,
  onStepSelect,
  className,
}: PipelinePreviewProps) {
  if (!execution) {
    return (
      <EmptyState
        size="compact"
        className={cn('h-auto', className)}
        title="No preview"
        description="Run the pipeline to see the output of each step."
      />
    );
  }

  const steps = execution.stepResults;
  const activeStep = stepIndex !== null ? steps[stepIndex] : null;
  const isRunning = execution.status === 'running' || execution.status === 'queued';
  const stepNumber = stepIndex !== null ? stepIndex + 1 : '';

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <h3 className="type-section">Preview</h3>

      {/* Step markers: the step number and its status LED */}
      <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Pipeline step progress">
        {steps.map((step, i) => {
          const isActive = i === stepIndex;
          const led = STATUS_LED[step.status];
          const label = `Step ${i + 1}: ${step.status}`;
          const content = (
            <>
              <Led
                color={led.color}
                size={6}
                glow={led.lit ? undefined : 0}
                pulse={step.status === 'running'}
              />
              <span>{i + 1}</span>
            </>
          );

          if (!onStepSelect) {
            return (
              <span
                key={step.stepId}
                aria-label={label}
                title={label}
                data-status={step.status}
                className={segmentClass(isActive, 'cursor-default')}
              >
                {content}
              </span>
            );
          }

          return (
            <button
              key={step.stepId}
              type="button"
              aria-label={label}
              aria-pressed={isActive}
              title={label}
              data-status={step.status}
              onClick={() => onStepSelect(i)}
              className={segmentClass(isActive)}
            >
              {content}
            </button>
          );
        })}
      </div>

      {/* Preview image */}
      <div className="recessed-well relative aspect-square overflow-hidden">
        {activeStep?.output ? (
          <ImageWithFallback
            src={activeStep.output}
            alt={`Pipeline step ${stepNumber} preview`}
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full items-center justify-center p-3 text-center">
            {isRunning ? (
              <BusyIndicator label="Processing" />
            ) : (
              <p className="type-caption">
                {execution.status === 'error'
                  ? 'Pipeline failed'
                  : execution.status === 'cancelled'
                    ? 'Pipeline cancelled'
                    : 'No preview available'}
              </p>
            )}
          </div>
        )}
      </div>

      {execution.status === 'error' && execution.error && (
        <p role="alert" className="type-caption">
          <span className="text-status-error">{execution.error}</span>
        </p>
      )}

      {/* Step status text */}
      {activeStep && (
        <p className="type-caption">
          {activeStep.status === 'complete' &&
            (activeStep.notice
              ? `Step ${stepNumber} complete. ${activeStep.notice}`
              : `Step ${stepNumber} complete`)}
          {activeStep.status === 'running' && `Step ${stepNumber} processing`}
          {activeStep.status === 'pending' && `Step ${stepNumber} pending`}
          {activeStep.status === 'skipped' && `Step ${stepNumber} skipped (disabled)`}
          {activeStep.status === 'error' && activeStep.error && (
            <span className="text-status-error">Error: {activeStep.error}</span>
          )}
        </p>
      )}
    </div>
  );
});
