import { memo, type Ref } from 'react';
import { cn } from '@/utils/cn';
import type { TransitionType } from '@/types/project';

interface TransitionIndicatorProps {
  type: TransitionType;
  duration?: number; // ms
  onClick?: () => void;
  /** Set when the indicator opens a transition editor popover. */
  expanded?: boolean;
  /** Id of the popover the indicator controls. */
  controlsId?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** The name of each transition. The name is the whole indicator: no glyph. */
export const TRANSITION_CONFIG: Record<TransitionType, { label: string }> = {
  cut: { label: 'Cut' },
  fade: { label: 'Fade' },
  dissolve: { label: 'Dissolve' },
  'wipe-left': { label: 'Wipe Left' },
  'wipe-right': { label: 'Wipe Right' },
  zoom: { label: 'Zoom' },
};

export function formatTransitionDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const TransitionIndicator = memo(function TransitionIndicator({
  type,
  duration,
  onClick,
  expanded,
  controlsId,
  ref,
}: TransitionIndicatorProps) {
  const config = TRANSITION_CONFIG[type];

  return (
    <button
      ref={ref}
      type="button"
      data-testid="transition-indicator"
      aria-label={`${config.label} transition${duration ? `, ${formatTransitionDuration(duration)}` : ''}`}
      aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      aria-expanded={expanded}
      aria-controls={expanded ? controlsId : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full items-center justify-center gap-2 px-2 py-1.5',
        'transition-colors duration-150',
        'hover:bg-elevated rounded-md',
        onClick ? 'cursor-pointer' : 'cursor-default',
        'text-text-body hover:text-text-primary'
      )}
    >
      {/* Hairlines either side tie the word to the cards above and below. */}
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
      <span className="mono-label">{config.label}</span>
      {duration !== undefined && duration > 0 && (
        <span className="data-mono text-text-muted">
          {formatTransitionDuration(duration)}
        </span>
      )}
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </button>
  );
});
