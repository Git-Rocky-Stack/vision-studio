import { memo } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import type { IterationNode as IterationNodeType } from '@/types/iteration';

interface IterationNodeProps {
  node: IterationNodeType;
  isActive?: boolean;
  onClick?: (id: string) => void;
  onPin?: (id: string) => void;
  className?: string;
}

export const IterationNode = memo(function IterationNode({
  node,
  isActive,
  onClick,
  onPin,
  className,
}: IterationNodeProps) {
  // Derived booleans, not the whole graph: subscribing to iterationNodes and
  // comparisonIds re-rendered every node in the tree whenever any node was
  // added, pinned or annotated, or the comparison pair changed.
  const parentBranchId = useAppStore((s) =>
    node.parentId ? s.iterationNodes.get(node.parentId)?.branchId : undefined,
  );
  const isCompared = useAppStore((s) => s.comparisonIds?.includes(node.id) ?? false);
  const toggleIterationComparison = useAppStore((s) => s.toggleIterationComparison);
  const isBranchStart = node.parentId === null || parentBranchId !== node.branchId;
  const title = node.generationJob.params?.prompt?.slice(0, 30) || node.id;
  const changeCount = node.settingsDiff ? Object.keys(node.settingsDiff).length : 0;
  const changesLabel = `${changeCount} change${changeCount !== 1 ? 's' : ''}`;

  // The node is not itself a control: a full-bleed select button sits behind
  // the content and Compare and Pin are its siblings, so no interactive
  // element is nested in another (a role="button" node holding buttons was
  // invalid, and its Enter / Space handler ran for keys pressed on those
  // buttons). The content lets pointer events through to the select button;
  // only Compare and Pin take them back.
  return (
    <div
      className={cn(
        'group relative flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors cursor-pointer',
        'min-w-[140px]',
        isActive
          ? 'border-accent-primary bg-accent-primary-muted text-text-primary'
          : isCompared
            ? 'border-accent-primary-border bg-accent-primary-muted/70 text-text-primary'
          : 'border-border bg-surface text-text-body hover:border-border-hover hover:bg-elevated',
        className,
      )}
      data-compare-selected={isCompared ? 'true' : 'false'}
    >
      <button
        type="button"
        onClick={() => onClick?.(node.id)}
        // A toggle button: its selection is aria-pressed.
        aria-pressed={isActive ?? false}
        aria-label={[title, isBranchStart ? 'Branch' : null, node.settingsDiff ? changesLabel : null]
          .filter(Boolean)
          .join(', ')}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-md"
      />

      {/* Thumbnail */}
      <div className="pointer-events-none relative w-8 h-8 rounded-sm overflow-hidden bg-void flex-shrink-0">
        {node.thumbnail ? (
          <img src={node.thumbnail} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
        ) : (
          <div className="mono-label w-full h-full flex items-center justify-center text-text-muted">
            {node.generationJob.type === 'image' ? 'IMG' : 'VID'}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="pointer-events-none relative flex flex-col min-w-0 flex-1">
        <span className="type-caption truncate text-text-primary">{title}</span>
        {(isBranchStart || node.settingsDiff) && (
          <span className="flex min-w-0 items-center gap-2">
            {isBranchStart && <span className="mono-label flex-shrink-0 text-accent-primary" title="First iteration on this branch">Branch</span>}
            {node.settingsDiff && (
              <span className="data-mono truncate text-text-muted">
                {changesLabel}
              </span>
            )}
          </span>
        )}
      </div>

      {/* Compare and Pin show on hover and focus; their set states stay lit. */}
      <div className="pointer-events-none relative flex flex-shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleIterationComparison(node.id);
          }}
          className={cn(
            'pointer-events-auto mono-label h-6 rounded-md px-1.5 transition',
            isCompared
              ? 'text-accent-primary'
              : 'opacity-0 text-text-muted focus-visible:opacity-100 group-hover:opacity-100 hover:text-text-primary',
          )}
          aria-label={isCompared ? 'Remove from comparison' : 'Compare iteration'}
        >
          {isCompared ? 'Compared' : 'Compare'}
        </button>

        {node.isPinned ? (
          <span className="mono-label px-1.5 text-accent-primary">Pinned</span>
        ) : (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onPin?.(node.id); }}
            className="pointer-events-auto mono-label h-6 rounded-md px-1.5 text-text-muted opacity-0 transition focus-visible:opacity-100 group-hover:opacity-100 hover:text-text-primary"
            aria-label="Pin iteration"
          >
            Pin
          </button>
        )}
      </div>
    </div>
  );
});
