import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

interface EmptyStateProps {
  /**
   * @deprecated Ignored. Empty states carry no icon tile; kept for one
   * migration step so callers can be converted area by area.
   */
  icon?: unknown;
  title: string;
  description?: ReactNode;
  /** The way out of the empty state: one action, two at most. */
  children?: ReactNode;
  /**
   * Element for the title. A paragraph by default; pass a heading level only
   * when the title belongs in the page outline at that level.
   */
  titleAs?: 'p' | 'h2' | 'h3';
  /**
   * `compact` is for short strips (a timeline track area, a dock rail) where
   * a full-size block would push the description out of view.
   */
  size?: 'default' | 'compact';
  className?: string;
}

/**
 * The one empty-state treatment: what is missing, what to do about it, and the
 * action that does it. Words only.
 *
 * It used to lead with a raised icon tile. Four of them on one screen (the
 * centre, the dock and both rails) turned every empty workspace into a grid of
 * identical badges that said nothing the title did not. The title now carries
 * the state on its own, set like a section heading.
 */
export function EmptyState({
  title,
  description,
  children,
  titleAs: Title = 'p',
  size = 'default',
  className,
}: EmptyStateProps) {
  const compact = size === 'compact';
  return (
    <div
      data-testid="empty-state"
      className={cn(
        'flex h-full min-h-0 flex-col items-center justify-center text-center',
        compact ? 'px-4 py-3' : 'px-6 py-8',
        className,
      )}
    >
      <Title className="type-section">{title}</Title>
      {description ? (
        // Compact strips are short, not narrow: a 42ch measure wraps a
        // one-sentence hint onto a second line that the strip then clips, so
        // they take the full 72ch reading measure instead.
        <p className={cn(compact ? 'mt-1 max-w-[72ch]' : 'mt-1.5 max-w-[42ch]', 'type-caption')}>
          {description}
        </p>
      ) : null}
      {children ? (
        <div data-empty-state-actions className={cn(compact ? 'mt-2' : 'mt-4', 'flex flex-wrap items-center justify-center gap-2')}>
          {children}
        </div>
      ) : null}
    </div>
  );
}
