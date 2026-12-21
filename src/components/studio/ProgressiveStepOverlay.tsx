import { memo } from 'react';

interface ProgressiveStepOverlayProps {
  currentStep: number;
  totalSteps: number;
  onCancel: () => void;
}

/**
 * Overlay shown on top of the preview image during generation: a Cancel
 * button (top-right) and the step counter (bottom-right). The counter is the
 * progress readout; it used to sit beside a ring that drew the same number a
 * second time. The overlay itself is pointer-events-none except for the
 * controls.
 */
export const ProgressiveStepOverlay = memo(function ProgressiveStepOverlay({
  currentStep,
  totalSteps,
  onCancel,
}: ProgressiveStepOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex">
      {/* Cancel - top-right */}
      <div className="pointer-events-auto absolute right-3 top-3">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel generation"
          className="mono-label h-7 rounded-md border border-border bg-surface/80 px-2 text-text-body backdrop-blur-sm transition-colors duration-150 hover:border-status-error hover:text-status-error"
        >
          Cancel
        </button>
      </div>

      {/* Step counter - bottom-right */}
      <div className="pointer-events-auto absolute bottom-3 right-3">
        <span
          className="data-mono rounded-md bg-surface/80 px-2 py-0.5 tabular-nums text-text-body backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          Step {currentStep} / {totalSteps}
        </span>
      </div>
    </div>
  );
});
