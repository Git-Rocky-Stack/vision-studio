import { cn } from '@/utils/cn';

/**
 * Class list for one tab, filter chip or mode switch.
 *
 * The app had grown three tab treatments (mono caps on raised caps, sans
 * 14px text, capitalised sans), so the same control looked different on every
 * surface. Every segmented choice now takes its classes from here: the
 * `.vs-segment` type and box, and the selected-cap recipe when `active`.
 * Pair it with whatever semantics the control has (role="tab" with
 * aria-selected, or aria-pressed for a toggle filter); the look is the same.
 */
export function segmentClass(active: boolean, className?: string): string {
  return cn(
    'vs-segment',
    active
      ? 'raised-control selected-cap text-accent-primary'
      : 'text-text-body hover:bg-elevated/60 hover:text-text-primary',
    className,
  );
}

/** Wrapper for a row of segments. */
export const SEGMENT_GROUP_CLASS = 'vs-segment-group';
