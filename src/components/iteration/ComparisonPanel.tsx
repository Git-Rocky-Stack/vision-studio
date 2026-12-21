import { memo, useMemo, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { Button } from '@/components/ui/Button';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { computeSettingsDiff } from '@/utils/iterationTreeUtils';
import { SettingsDiffPanel } from './SettingsDiffPanel';
import type { ComparisonMode } from '@/types/iteration';

interface ComparisonPanelProps {
  leftId: string;
  rightId: string;
  className?: string;
}

export const ComparisonPanel = memo(function ComparisonPanel({
  leftId,
  rightId,
  className,
}: ComparisonPanelProps) {
  const iterationNodes = useAppStore((s) => s.iterationNodes);
  const iterationBranches = useAppStore((s) => s.iterationBranches);
  const comparisonMode = useAppStore((s) => s.iterationComparisonMode);
  const clearIterationComparison = useAppStore((s) => s.clearIterationComparison);
  const setActiveIteration = useAppStore((s) => s.setActiveIteration);
  const setIterationComparisonMode = useAppStore((s) => s.setIterationComparisonMode);
  const swapIterationComparison = useAppStore((s) => s.swapIterationComparison);

  const left = iterationNodes.get(leftId);
  const right = iterationNodes.get(rightId);
  const sliderRef = useRef<HTMLDivElement>(null);
  const [sliderPos, setSliderPos] = useState(50);
  const settingsDiff = useMemo(
    () =>
      left && right
        ? computeSettingsDiff(left.generationJob.params, right.generationJob.params)
        : null,
    [left, right],
  );

  if (!left || !right) return null;

  const modes: { id: ComparisonMode; label: string }[] = [
    { id: 'side-by-side', label: 'Side by Side' },
    { id: 'slider', label: 'Slider' },
    { id: 'grid', label: 'Grid' },
  ];
  const leftBranch = iterationBranches.find((branch) => branch.id === left.branchId);
  const rightBranch = iterationBranches.find((branch) => branch.id === right.branchId);
  const isCrossBranch = left.branchId !== right.branchId;

  const handleSliderMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    setSliderPos(Math.max(0, Math.min(100, (x / rect.width) * 100)));
  };

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="type-section">Compare iterations</h3>
            {isCrossBranch && (
              <span className="mono-label rounded-full border border-accent-primary-border bg-accent-primary-muted px-2 py-0.5 text-accent-primary">
                Cross branch
              </span>
            )}
          </div>
          <p className="mt-1 type-caption">
            {leftBranch?.name ?? 'Branch'} vs {rightBranch?.name ?? 'Branch'}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <Button variant="secondary" size="xs" onClick={swapIterationComparison} aria-label="Swap comparison sides">
            Swap
          </Button>
          <Button variant="secondary" size="xs" onClick={clearIterationComparison} aria-label="Clear Compare">
            Clear Compare
          </Button>
        </div>
      </div>

      {/* Mode selector */}
      <div className={SEGMENT_GROUP_CLASS} role="tablist" aria-label="Comparison mode">
        {modes.map((mode) => (
          <button
            key={mode.id}
            type="button"
            role="tab"
            aria-selected={comparisonMode === mode.id}
            onClick={() => setIterationComparisonMode(mode.id)}
            className={segmentClass(comparisonMode === mode.id)}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {/* Comparison view */}
      {comparisonMode === 'side-by-side' && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveIteration(left.id)}
            className="overflow-hidden rounded-md border border-border text-left transition-colors hover:border-border-hover"
            aria-label={`Focus ${left.id}`}
          >
            {left.thumbnail ? (
              <img src={left.thumbnail} alt="Left iteration" className="w-full" />
            ) : (
              <div className="aspect-square bg-void flex items-center justify-center type-caption">No image</div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveIteration(right.id)}
            className="overflow-hidden rounded-md border border-border text-left transition-colors hover:border-border-hover"
            aria-label={`Focus ${right.id}`}
          >
            {right.thumbnail ? (
              <img src={right.thumbnail} alt="Right iteration" className="w-full" />
            ) : (
              <div className="aspect-square bg-void flex items-center justify-center type-caption">No image</div>
            )}
          </button>
        </div>
      )}

      {comparisonMode === 'slider' && (
        <div
          ref={sliderRef}
          className="relative rounded-md border border-border overflow-hidden cursor-col-resize"
          onMouseMove={handleSliderMove}
        >
          <div className="aspect-[4/3]">
            {right.thumbnail ? (
              <img src={right.thumbnail} alt="Right iteration" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-void flex items-center justify-center type-caption">No image</div>
            )}
          </div>
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
          >
            {left.thumbnail ? (
              <img src={left.thumbnail} alt="Left iteration" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-void flex items-center justify-center type-caption">No image</div>
            )}
          </div>
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-accent-primary"
            style={{ left: `${sliderPos}%` }}
          />
        </div>
      )}

      {comparisonMode === 'grid' && (
        <div className="grid grid-cols-2 gap-1">
          {[left, right].map((node) => (
            <button
              key={node.id}
              type="button"
              onClick={() => setActiveIteration(node.id)}
              className="overflow-hidden rounded-md border border-border text-left transition-colors hover:border-border-hover"
              aria-label={`Focus ${node.id}`}
            >
              {node.thumbnail ? (
                <img src={node.thumbnail} alt="" className="w-full" />
              ) : (
                <div className="aspect-square bg-void" />
              )}
            </button>
          ))}
        </div>
      )}

      {/* Settings diff */}
      {settingsDiff && (
        <SettingsDiffPanel diff={settingsDiff} />
      )}
    </div>
  );
});
