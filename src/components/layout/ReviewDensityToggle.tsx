import type { ReviewDensity } from '@/store/layoutPreferences';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { cn } from '@/utils/cn';

const densityOptions: { id: ReviewDensity; label: string }[] = [
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
];

interface ReviewDensityToggleProps {
  density: ReviewDensity;
  onChange: (density: ReviewDensity) => void;
}

/**
 * The gallery and viewer share one density preference, so they share this
 * switch. It is a segment pair like every other choice in the app; the two
 * options hold one line, since a wrapped pair reads as two unrelated buttons.
 */
export function ReviewDensityToggle({
  density,
  onChange,
}: ReviewDensityToggleProps) {
  return (
    <div
      role="group"
      aria-label="Review density"
      className={cn(SEGMENT_GROUP_CLASS, 'flex-shrink-0 flex-nowrap')}
    >
      {densityOptions.map((option) => {
        const isActive = density === option.id;

        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.id)}
            className={segmentClass(isActive)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
