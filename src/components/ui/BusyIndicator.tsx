import { Led } from '@/components/hardware';
import { cn } from '@/utils/cn';

interface BusyIndicatorProps {
  /**
   * What is happening, in a word or two ("Loading", "Saving", "Downloading").
   * Shown as a mono label beside the LED. Pass `labelHidden` to keep it for
   * screen readers only, where the surrounding layout already says it.
   */
  label?: string;
  labelHidden?: boolean;
  className?: string;
}

/**
 * The one busy treatment: a pulsing cue LED and a mono label.
 *
 * Replaces the spinning-ring icons. An LED is the instrument's own way of
 * saying "working" (DESIGN.md, LED palette: cue = pending), it collapses to a
 * steady light under prefers-reduced-motion, and the label says what is
 * actually running instead of an anonymous spinner.
 */
export function BusyIndicator({ label = 'Loading', labelHidden = false, className }: BusyIndicatorProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="busy-indicator"
      className={cn('inline-flex items-center gap-2 text-text-muted', className)}
    >
      <Led color="cue" pulse size={6} />
      <span className={labelHidden ? 'sr-only' : 'mono-label'}>{label}</span>
    </span>
  );
}
