import { cn } from '@/utils/cn';

interface DisclosureStateProps {
  /** Whether the section the control toggles is currently open. */
  open: boolean;
  className?: string;
}

/**
 * The visible state word on a collapsible section's header button: SHOW when
 * the section is closed, HIDE when it is open. It replaces the chevron icons,
 * and names what a click will do. The button itself still carries
 * aria-expanded, so assistive tech reads the state from there; this word is
 * hidden from it to avoid saying it twice.
 */
export function DisclosureState({ open, className }: DisclosureStateProps) {
  return (
    <span aria-hidden="true" className={cn('mono-label flex-shrink-0 text-text-muted', className)}>
      {open ? 'Hide' : 'Show'}
    </span>
  );
}
