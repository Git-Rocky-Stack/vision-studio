import { memo, useCallback, useId } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { Button } from '@/components/ui/Button';
import { SettingsDiffPanel } from './SettingsDiffPanel';
import { toGenerationDraftFromIteration } from '@/features/generation/iterationDraft';
import type { IterationNode as IterationNodeType } from '@/types/iteration';

interface IterationNodeDetailProps {
  node: IterationNodeType;
  className?: string;
}

export const IterationNodeDetail = memo(function IterationNodeDetail({
  node,
  className,
}: IterationNodeDetailProps) {
  const noteId = useId();
  const pinIteration = useAppStore((s) => s.pinIteration);
  const setIterationNote = useAppStore((s) => s.setIterationNote);
  const setPendingIterationParent = useAppStore((s) => s.setPendingIterationParent);
  const setGenerationDraft = useAppStore((s) => s.setGenerationDraft);
  const comparisonIds = useAppStore((s) => s.comparisonIds);
  const toggleIterationComparison = useAppStore((s) => s.toggleIterationComparison);
  const isCompared = comparisonIds?.includes(node.id) ?? false;

  /**
   * Fork and re-roll both prime the generator from this iteration and record it
   * as the parent of whatever renders next. Neither mints a node here: a node
   * stands for a render that actually happened, so cloning one would put a
   * stale thumbnail in the tree as if it were new output.
   *
   * Fork keeps the seed (explore the same point on a new branch); re-roll
   * releases it (`-1` = random) so the run genuinely differs from its parent.
   */
  const startFrom = useCallback(
    (mode: 'fork' | 're-roll') => {
      setGenerationDraft(toGenerationDraftFromIteration(node, mode));
      setPendingIterationParent(node.id, { newBranch: mode === 'fork' });
    },
    [node, setGenerationDraft, setPendingIterationParent],
  );

  return (
    <div className={cn('flex flex-col gap-3 p-3', className)}>
      {/* Header */}
      <div className="flex items-center gap-2">
        <h3
          className="type-section flex-1 truncate"
          title={node.generationJob.params?.prompt || node.id}
        >
          {node.generationJob.params?.prompt?.slice(0, 60) || node.id}
        </h3>
        <button
          type="button"
          onClick={() => pinIteration(node.id)}
          className={cn(
            'mono-label h-7 flex-shrink-0 rounded-md px-2 transition-colors',
            node.isPinned
              ? 'raised-control selected-cap text-accent-primary'
              : 'text-text-muted hover:text-text-primary hover:bg-elevated',
          )}
          aria-label={node.isPinned ? 'Unpin' : 'Pin'}
        >
          {node.isPinned ? 'Unpin' : 'Pin'}
        </button>
      </div>

      {/* Thumbnail */}
      {node.thumbnail && (
        <div className="rounded-md overflow-hidden border border-border">
          <img src={node.thumbnail} alt="Iteration preview" className="w-full" />
        </div>
      )}

      {/* Settings diff */}
      {node.settingsDiff && (
        <SettingsDiffPanel diff={node.settingsDiff} />
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-1">
        <Button
          variant={isCompared ? 'secondary' : 'ghost'}
          size="xs"
          onClick={() => toggleIterationComparison(node.id)}
          className={cn(isCompared && 'selected-cap text-accent-primary')}
          aria-label={isCompared ? 'Remove from comparison' : 'Compare this iteration'}
        >
          {isCompared ? 'Compared' : 'Compare'}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => startFrom('fork')}
          aria-label="Fork from this iteration"
        >
          Fork
        </Button>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => startFrom('re-roll')}
          aria-label="Re-roll from this iteration"
        >
          Re-roll
        </Button>
      </div>

      {/* Note */}
      <div>
        <label htmlFor={noteId} className="mono-label mb-1 block text-text-muted">Note</label>
        <textarea
          id={noteId}
          value={node.note}
          onChange={(e) => setIterationNote(node.id, e.target.value)}
          placeholder="Add a note"
          rows={2}
          className="w-full rounded-md border border-border bg-void px-2 py-1.5 text-text-primary placeholder:text-text-muted focus:border-accent-primary resize-none"
        />
      </div>
    </div>
  );
});
