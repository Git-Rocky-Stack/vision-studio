import { memo } from 'react';
import type { PromptTemplate, PromptTemplateCategory } from '@/types/promptStudio';
import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/cn';

interface PromptTemplateCardProps {
  template: PromptTemplate;
  onApply: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  /** Offered only for user-saved templates; built-ins cannot be deleted. */
  onDelete?: (id: string) => void;
}

/**
 * Category badge styling. Carbon Pro carries one accent, so categories are
 * separated by surface depth and text weight rather than by hue (see
 * DESIGN.md) - the label already names the category, the styling only has to
 * keep the badges distinguishable at a glance.
 */
const CATEGORY_STYLES: Record<PromptTemplateCategory, string> = {
  portrait: 'bg-accent-primary-muted text-accent-primary border-accent-primary-border',
  landscape: 'bg-elevated text-text-primary border-border-hover',
  product: 'bg-surface text-text-primary border-border-hover',
  abstract: 'bg-elevated text-text-body border-border',
  cinematic: 'bg-surface text-text-body border-border-hover',
  artistic: 'bg-canvas text-text-body border-border',
  custom: 'bg-void text-text-muted border-border',
};

const CATEGORY_LABELS: Record<PromptTemplateCategory, string> = {
  portrait: 'Portrait',
  landscape: 'Landscape',
  product: 'Product',
  abstract: 'Abstract',
  cinematic: 'Cinematic',
  artistic: 'Artistic',
  custom: 'Custom',
};

/**
 * Template card displaying name, description, category badge, and action buttons.
 * Apply/Merge buttons reveal on hover via group-hover pattern.
 */
export const PromptTemplateCard = memo(function PromptTemplateCard({
  template,
  onApply,
  onToggleFavorite,
  onDelete,
}: PromptTemplateCardProps) {
  return (
    <article className="group flex flex-col gap-2 rounded-sm border border-border bg-surface p-3 transition-colors duration-normal hover:border-border-hover">
      {/* Header: name + favorite toggle */}
      <div className="flex items-start justify-between gap-2">
        <h3 className="type-section min-w-0 truncate" title={template.name}>
          {template.name}
        </h3>
        <button
          type="button"
          onClick={() => onToggleFavorite(template.id)}
          aria-pressed={Boolean(template.isFavorite)}
          className={cn(
            'mono-label h-7 shrink-0 rounded-md px-2 transition-colors duration-normal hover:bg-elevated',
            template.isFavorite ? 'text-accent-primary' : 'text-text-muted hover:text-text-primary',
          )}
          aria-label={
            template.isFavorite
              ? `Remove ${template.name} from favorites`
              : `Add ${template.name} to favorites`
          }
        >
          {template.isFavorite ? 'Favorited' : 'Favorite'}
        </button>
      </div>

      {/* Description - clamped to 2 lines */}
      <p className="line-clamp-2 type-caption">{template.description}</p>

      {/* Category badge */}
      <span
        className={cn(
          'mt-auto inline-block w-fit rounded-sm border px-1.5 py-0.5 mono-label',
          CATEGORY_STYLES[template.category],
        )}
      >
        {CATEGORY_LABELS[template.category]}
      </span>

      {/* Action buttons - revealed on hover, and whenever keyboard focus is
          inside the card so a tabbing user never lands on an invisible control. */}
      <div className="flex gap-2 opacity-0 transition-opacity duration-normal group-hover:opacity-100 group-focus-within:opacity-100">
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onApply(template.id)}
          aria-label={`Apply ${template.name}`}
          className="flex-1"
        >
          Apply
        </Button>
        {onDelete && !template.isBuiltIn ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onDelete(template.id)}
            aria-label={`Delete ${template.name}`}
            title="Delete template"
            className="hover:text-status-error"
          >
            Delete
          </Button>
        ) : null}
      </div>
    </article>
  );
});