import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { Led } from '@/components/hardware';

interface IterationTimelineProps {
  className?: string;
}

function formatChangeCount(count: number): string {
  return `${count} change${count === 1 ? '' : 's'}`;
}

export const IterationTimeline = memo(function IterationTimeline({ className }: IterationTimelineProps) {
  const iterationNodes = useAppStore((s) => s.iterationNodes);
  const iterationBranches = useAppStore((s) => s.iterationBranches);
  const activeIterationId = useAppStore((s) => s.activeIterationId);
  const comparisonIds = useAppStore((s) => s.comparisonIds);
  const setActiveIteration = useAppStore((s) => s.setActiveIteration);
  const toggleIterationComparison = useAppStore((s) => s.toggleIterationComparison);

  const viewportRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLButtonElement>());
  const [scrollCueState, setScrollCueState] = useState({ left: false, right: false });

  const currentBranch = useMemo(() => {
    if (iterationBranches.length === 0) {
      return undefined;
    }

    if (!activeIterationId) {
      return iterationBranches[0];
    }

    const activeNode = iterationNodes.get(activeIterationId);
    return iterationBranches.find((branch) => branch.id === activeNode?.branchId) ?? iterationBranches[0];
  }, [activeIterationId, iterationBranches, iterationNodes]);

  const timelineNodes = useMemo(() => {
    if (!currentBranch) {
      return [];
    }

    const nodes: import('@/types/iteration').IterationNode[] = [];
    let currentId: string | null = currentBranch.activeNodeId;
    while (currentId) {
      const node = iterationNodes.get(currentId);
      if (!node) {
        break;
      }
      nodes.unshift(node);
      currentId = node.parentId;
    }
    return nodes;
  }, [currentBranch, iterationNodes]);

  const activeNodeId = activeIterationId ?? currentBranch?.activeNodeId ?? null;
  const activeIndex = timelineNodes.findIndex((node) => node.id === activeNodeId);
  const resolvedActiveIndex = activeIndex >= 0 ? activeIndex : Math.max(0, timelineNodes.length - 1);
  const activeNode = activeNodeId ? iterationNodes.get(activeNodeId) : timelineNodes[resolvedActiveIndex];
  const pinnedCount = timelineNodes.filter((node) => node.isPinned).length;
  const activeChangeCount = activeNode?.settingsDiff ? Object.keys(activeNode.settingsDiff).length : 0;
  const activeStatus = activeNode?.generationJob.status === 'completed' ? 'Ready' : activeNode?.generationJob.status ?? 'Pending';
  const activeStepNumber = resolvedActiveIndex + 1;
  const activeStepNode = timelineNodes[resolvedActiveIndex];
  const isActiveCompared = activeStepNode ? (comparisonIds?.includes(activeStepNode.id) ?? false) : false;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }

    const updateScrollCues = () => {
      const maxScrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      setScrollCueState({
        left: viewport.scrollLeft > 2,
        right: viewport.scrollLeft < maxScrollLeft - 2,
      });
    };

    updateScrollCues();
    viewport.addEventListener('scroll', updateScrollCues);
    window.addEventListener('resize', updateScrollCues);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollCues);
      resizeObserver.observe(viewport);
      const firstNode = viewport.firstElementChild;
      if (firstNode instanceof HTMLElement) {
        resizeObserver.observe(firstNode);
      }
    }

    return () => {
      viewport.removeEventListener('scroll', updateScrollCues);
      window.removeEventListener('resize', updateScrollCues);
      resizeObserver?.disconnect();
    };
  }, [timelineNodes.length]);

  useEffect(() => {
    if (!activeNodeId) {
      return;
    }

    const node = nodeRefs.current.get(activeNodeId);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [activeNodeId]);

  const focusNode = useCallback((id: string) => {
    requestAnimationFrame(() => {
      nodeRefs.current.get(id)?.focus();
    });
  }, []);

  const handleTimelineKeyDown = useCallback((event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number;

    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        nextIndex = Math.max(0, index - 1);
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        nextIndex = Math.min(timelineNodes.length - 1, index + 1);
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = timelineNodes.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextNode = timelineNodes[nextIndex];
    if (!nextNode) {
      return;
    }

    setActiveIteration(nextNode.id);
    focusNode(nextNode.id);
  }, [focusNode, setActiveIteration, timelineNodes]);

  if (timelineNodes.length === 0) {
    return (
      <div
        className={cn(
          'flex h-full items-center justify-center px-3 text-center type-caption',
          className,
        )}
      >
        Iterations appear here as you branch results
      </div>
    );
  }

  return (
    <div className={cn('flex h-full min-h-0 flex-col bg-canvas/40', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-2 py-1">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="mono-label truncate text-text-primary" title={currentBranch?.name ?? 'Branch'}>
              {currentBranch?.name ?? 'Branch'}
            </span>
            <span className="mono-label flex-shrink-0 text-text-muted">
              {timelineNodes.length} {timelineNodes.length === 1 ? 'step' : 'steps'}
            </span>
          </div>
          <div
            data-testid="iteration-timeline-summary"
            className="mt-0.5 flex items-center gap-2 data-mono text-text-muted"
          >
            <span>
              Step {activeStepNumber}/{timelineNodes.length}
            </span>
            {pinnedCount > 0 && <span>{pinnedCount} pinned</span>}
            {activeChangeCount > 0 && <span>{formatChangeCount(activeChangeCount)}</span>}
          </div>
        </div>

        <div className="flex flex-shrink-0 items-center gap-1">
          <span className="mono-label hidden px-1 text-text-muted sm:inline">
            {activeNode?.generationJob.type ?? 'image'} {activeStatus}
          </span>
          {/* One compare toggle for the selected step: a word per node would
              not fit a 36px thumbnail, and the floating badges crowded it. */}
          {activeStepNode && (
            <button
              type="button"
              onClick={() => toggleIterationComparison(activeStepNode.id)}
              aria-pressed={isActiveCompared}
              aria-label={isActiveCompared ? 'Remove from comparison' : `Compare iteration step ${activeStepNumber}`}
              className={cn(
                'mono-label h-6 rounded-md px-2 transition',
                isActiveCompared
                  ? 'raised-control selected-cap text-accent-primary'
                  : 'text-text-body hover:bg-elevated hover:text-text-primary',
              )}
            >
              {isActiveCompared ? 'Compared' : 'Compare'}
            </button>
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={viewportRef}
          className="h-full overflow-x-auto overflow-y-hidden px-2 py-1.5"
        >
          <div className="flex min-w-max items-center gap-1.5">
            {timelineNodes.map((node, index) => {
              const isActive = activeNodeId === node.id;
              const isCompared = comparisonIds?.includes(node.id) ?? false;
              const diffCount = node.settingsDiff ? Object.keys(node.settingsDiff).length : 0;

              return (
                <div key={node.id} className="flex items-center gap-1.5">
                  {index > 0 && (
                    <div className="relative flex items-center">
                      <div className="h-px w-6 bg-border" />
                      <div className="absolute right-0 h-1.5 w-1.5 rounded-full bg-border-hover" />
                    </div>
                  )}

                  <div className="relative flex-shrink-0">
                    <button
                      ref={(element) => {
                        if (element) {
                          nodeRefs.current.set(node.id, element);
                        } else {
                          nodeRefs.current.delete(node.id);
                        }
                      }}
                      type="button"
                      data-testid={`iteration-timeline-node-${node.id}`}
                      data-compare-selected={isCompared ? 'true' : 'false'}
                      aria-current={isActive ? 'step' : undefined}
                      aria-label={`Iteration step ${index + 1} of ${timelineNodes.length}${node.isPinned ? ', pinned' : ''}`}
                      title={node.generationJob.params?.prompt?.slice(0, 80) || node.id}
                      onClick={() => setActiveIteration(node.id)}
                      onFocus={() => {
                        if (!isActive) {
                          setActiveIteration(node.id);
                        }
                      }}
                      onKeyDown={(event) => handleTimelineKeyDown(event, index)}
                      className={cn(
                        'group relative h-9 w-9 overflow-hidden rounded-md border transition duration-150',
                        isActive
                          ? 'border-accent-primary bg-elevated shadow-accent-subtle -translate-y-px'
                          : isCompared
                            ? 'border-accent-primary-border bg-accent-primary-muted'
                            : 'border-border bg-surface hover:border-border-hover hover:bg-elevated/70 hover:-translate-y-px',
                      )}
                    >
                      {node.thumbnail ? (
                        <img
                          src={node.thumbnail}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-void data-mono text-text-muted">
                          {index + 1}
                        </div>
                      )}

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-gradient-to-t from-void/85 via-void/20 to-transparent" />

                      {node.thumbnail && (
                        <span
                          className={cn(
                            'pointer-events-none absolute left-0.5 top-0.5 rounded-sm px-0.5 data-mono leading-none',
                            isActive ? 'bg-accent-primary text-void' : 'bg-void/80 text-text-body',
                          )}
                        >
                          {index + 1}
                        </span>
                      )}

                      {/* Pinned: an LED, the instrument's own status mark. */}
                      {node.isPinned && (
                        <Led
                          color="var(--color-accent-primary)"
                          size={5}
                          className="pointer-events-none absolute right-1 top-1"
                        />
                      )}

                      {diffCount > 0 && (
                        <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded-sm bg-void/85 px-0.5 data-mono leading-none text-text-muted">
                          {diffCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {scrollCueState.left && (
          <div
            data-testid="iteration-timeline-left-cue"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-surface via-surface/72 to-transparent"
          />
        )}

        {scrollCueState.right && (
          <div
            data-testid="iteration-timeline-right-cue"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface via-surface/72 to-transparent"
          />
        )}
      </div>
    </div>
  );
});
