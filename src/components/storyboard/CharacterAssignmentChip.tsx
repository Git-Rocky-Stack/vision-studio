import { memo } from 'react';
import { cn } from '@/utils/cn';
import type { LockedFeature } from '@/types/project';

interface CharacterAssignmentChipProps {
  name: string;
  color: string;
  lockedFeatures: LockedFeature[];
  onRemove?: () => void;
}

function featureName(feature: LockedFeature) {
  return feature.charAt(0).toUpperCase() + feature.slice(1);
}

/**
 * A character assigned to a scene: its colour, its name, how many features
 * are locked, and a Remove word. The locked features used to be single
 * letters (F, B, S, P) that read as glyphs; the chip now gives the count and
 * names them in the tooltip and accessible name.
 */
export const CharacterAssignmentChip = memo(function CharacterAssignmentChip({
  name,
  color,
  lockedFeatures,
  onRemove,
}: CharacterAssignmentChipProps) {
  const lockedSummary = lockedFeatures.map(featureName).join(', ');

  return (
    <span
      className={cn(
        'mono-label inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pl-2 pr-1',
        'bg-elevated border border-border text-text-primary',
        'transition-colors duration-150',
        'hover:border-accent-primary/40'
      )}
      data-testid="character-chip"
    >
      {/* The character's own colour swatch: data, not an icon. */}
      <span
        className="h-2 w-2 flex-shrink-0 rounded-full border border-border"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />

      {/* Name */}
      <span className="truncate max-w-[80px]" title={name}>{name}</span>

      {/* Locked features */}
      {lockedFeatures.length > 0 && (
        <span
          data-testid="character-chip-locks"
          className="flex-shrink-0 text-text-muted"
          title={`Locked: ${lockedSummary}`}
        >
          {lockedFeatures.length} locked
          <span className="sr-only">: {lockedSummary}</span>
        </span>
      )}

      {/* Remove button */}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${name}`}
          className={cn(
            'mono-label rounded-full px-1.5 py-0.5',
            'text-text-muted hover:text-status-error hover:bg-status-error-muted',
            'transition-colors duration-150'
          )}
        >
          Remove
        </button>
      )}
    </span>
  );
});
