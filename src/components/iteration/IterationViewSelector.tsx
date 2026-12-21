import { memo } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import type { IterationView } from '@/types/iteration';

interface IterationViewSelectorProps {
  className?: string;
}

const VIEWS: { id: IterationView; label: string }[] = [
  { id: 'panel', label: 'Panel' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'overlay', label: 'Overlay' },
];

export const IterationViewSelector = memo(function IterationViewSelector({ className }: IterationViewSelectorProps) {
  const iterationView = useAppStore((s) => s.iterationView);
  const setIterationView = useAppStore((s) => s.setIterationView);

  return (
    <div className={cn(SEGMENT_GROUP_CLASS, 'flex-nowrap', className)} role="tablist" aria-label="Iteration view">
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
});
