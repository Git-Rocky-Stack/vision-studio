import { memo } from 'react';
import { cn } from '@/utils/cn';
import type { AssetTag } from '@/types/collections';

/**
 * Carbon Pro has one chrome accent, so tag categories are separated by surface
 * depth and weight rather than by hue (see DESIGN.md). The category still reads
 * distinctly without importing a second palette into the design system.
 */
const CATEGORY_STYLES: Record<AssetTag['category'], string> = {
  style: 'bg-accent-primary-muted text-accent-primary border-accent-primary-border',
  subject: 'bg-elevated text-text-primary border-border-hover',
  color: 'bg-surface text-text-body border-border',
  mood: 'bg-elevated text-text-body border-border-hover',
  custom: 'bg-void text-text-muted border-border',
};

interface TagBadgeProps {
  tag: AssetTag;
  onRemove?: (tagId: string) => void;
  className?: string;
}

export const TagBadge = memo(function TagBadge({ tag, onRemove, className }: TagBadgeProps) {
  return (
    <span
      className={cn(
        'mono-label inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5',
        CATEGORY_STYLES[tag.category],
        tag.source === 'ai' && 'opacity-80',
        className,
      )}
      title={tag.source === 'ai' ? `AI confidence: ${Math.round(tag.confidence * 100)}%` : 'User tag'}
    >
      {tag.name}
      {tag.source === 'ai' && (
        <span className="opacity-60">
          {Math.round(tag.confidence * 100)}%
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove(tag.id); }}
          className="-my-1 -mr-1.5 inline-flex min-h-6 items-center rounded-full px-1.5 text-text-muted hover:bg-sheen-medium hover:text-text-primary"
          aria-label={`Remove tag ${tag.name}`}
        >
          Remove
        </button>
      )}
    </span>
  );
});