import { memo } from 'react';
import { cn } from '@/utils/cn';
import type { PipelineStep } from '@/types/pipeline';
import { Switch } from '@/components/ui/Switch';

interface PipelineNodeProps {
  step: PipelineStep;
  index: number;
  isSelected: boolean;
  isFirst: boolean;
  isLast: boolean;
  /** Built-in pipelines: no enable switch and no Remove. */
  readOnly?: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onRemove: () => void;
  className?: string;
}

/**
 * One step in the pipeline chain. The chain runs top to bottom, so a narrow
 * dock shows every step without sideways scrolling; the hairline above each
 * step after the first is the link from the step before it.
 */
export const PipelineNode = memo(function PipelineNode({
  step,
  index,
  isSelected,
  isFirst,
  readOnly = false,
  onSelect,
  onToggle,
  onRemove,
  className,
}: PipelineNodeProps) {
  return (
    <div className={cn('flex flex-col items-stretch', className)}>
      {!isFirst && <div aria-hidden="true" className="mx-auto h-3 w-px bg-border-hover" />}

      <div
        role="button"
        tabIndex={0}
        aria-label={`${step.label} step ${index + 1}`}
        aria-pressed={isSelected}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          'group flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 transition',
          isSelected
            ? 'border-accent-primary bg-accent-primary-muted shadow-accent-subtle'
            : 'border-border bg-elevated hover:border-border-hover',
          !step.enabled && 'opacity-50',
        )}
      >
        <span className="data-mono shrink-0 text-text-muted">{String(index + 1).padStart(2, '0')}</span>

        <span
          className={cn('mono-label min-w-0 flex-1 truncate', isSelected ? 'text-accent-primary' : 'text-text-primary')}
          title={step.label}
        >
          {step.label}
        </span>

        {/* A built-in step has no switch, so a disabled one says it is off in words. */}
        {readOnly ? (
          !step.enabled && <span className="mono-label shrink-0 text-text-muted">Off</span>
        ) : (
          <div className="flex shrink-0 items-center gap-1">
            <Switch checked={step.enabled} onChange={onToggle} label={`Toggle ${step.label}`} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              aria-label={`Remove ${step.label}`}
              className={cn(
                'mono-label h-7 rounded-md px-2 text-text-muted transition hover:bg-surface hover:text-status-error',
                'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
                isSelected && 'opacity-100',
              )}
            >
              Remove
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
