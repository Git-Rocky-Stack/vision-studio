import { cn } from '@/utils/cn';

/**
 * The one field recipe for every select, input and textarea that is not drawn
 * by the `Input` or `Textarea` component: a recessed well carved into the
 * panel (depth layer 2), sans body text, a muted placeholder, and the well's
 * own focus and error borders (index.css). Callers add layout only (width,
 * flex, margin) and `data-mono` when the field holds a value such as a number
 * or a path.
 *
 * `compact` is the toolbar height (h-7) used beside segments and xs buttons;
 * `md` matches the `Input` component.
 */
export type FieldSize = 'md' | 'compact';

const FIELD_BASE =
  'recessed-well min-w-0 text-text-primary placeholder:text-text-muted transition duration-200 disabled:cursor-not-allowed disabled:opacity-50';

const FIELD_SIZES: Record<FieldSize, string> = {
  md: 'px-3 py-2',
  compact: 'h-7 px-2',
};

export function fieldClass(size: FieldSize = 'md', className?: string): string {
  return cn(FIELD_BASE, FIELD_SIZES[size], className);
}
