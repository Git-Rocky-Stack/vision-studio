import { memo } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import type { IterationView } from '@/types/iteration';

interface IterationViewSelectorProps {
  className?: string;
  /**
   * Show the visible "History" name. On in the center tab bar, where
   * Panel / Timeline / Overlay sit beside unrelated view tabs; off inside the
   * History dock, whose own title already names the group.
   */
  labelled?: boolean;
}

const VIEWS: { id: IterationView; label: string }[] = [
  { id: 'panel', label: 'Panel' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'overlay', label: 'Overlay' },
];

export const IterationViewSelector = memo(function IterationViewSelector({ className, labelled = false }: IterationViewSelectorProps) {
  const iterationView = useAppStore((s) => s.iterationView);
  const setIterationView = useAppStore((s) => s.setIterationView);

  const tabs = (
    <div className={cn(SEGMENT_GROUP_CLASS, 'flex-nowrap', !labelled && className)} role="tablist" aria-label="Iteration view">
      {VIEWS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={iterationView === id}
          onClick={() => setIterationView(id)}
          className={segmentClass(iterationView === id)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (!labelled) return tabs;

  // A visible name for the group: Panel / Timeline / Overlay alone did not
  // say they choose where the iteration history shows.
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="mono-label text-text-muted" aria-hidden="true">
        History
      </span>
      {tabs}
    </div>
  );
});
