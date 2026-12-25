import { memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/store/appStore';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { retryableLazy } from '@/components/ui/ErrorBoundaryLazy';
import { Canvas } from '@/components/layout/Canvas';
import { LaunchpadPanel } from '@/components/layout/LaunchpadPanel';
import { DockviewSettingsPanel } from '@/components/layout/DockviewSettingsPanel';
import { DockviewGalleryPanel } from '@/components/layout/DockviewGalleryPanel';
import { DockviewBoardsPanel } from '@/components/layout/DockviewBoardsPanel';
import { DockviewLayersPanel } from '@/components/layout/DockviewLayersPanel';
import { IterationViewSelector } from '@/components/iteration/IterationViewSelector';
import { IterationWorkspacePanel } from '@/components/iteration/IterationWorkspacePanel';
import { getLayoutPreset, resolveCenterView } from '@/components/layout/layoutPresets';
import { MonoLabel } from '@/components/hardware';
import { cn } from '@/utils/cn';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';
import type { ActiveTab, CenterView } from '@/types/navigation';

// Only the shell, the generation Canvas and the docks stay in the entry chunk.
// Every other centre surface and full-width page is code-split and loaded on
// first navigation (mirrors DockviewSettingsPanel). The timeline workspace is
// the default generate view, so its two chunks are requested as soon as this
// module evaluates: they load in parallel with startup instead of after it.
const importTimeline = () => import('@/components/layout/Timeline');
const importTimelinePlaybackPreview = () => import('@/components/timeline/TimelinePlaybackPreview');
if (typeof window !== 'undefined') {
  void importTimeline().catch(() => undefined);
  void importTimelinePlaybackPreview().catch(() => undefined);
}

// retryableLazy (#J5): a chunk that failed to load is re-imported when the
// boundary around it retries, instead of React rethrowing its cached failure.
const LazyTimeline = retryableLazy(() => importTimeline().then((m) => ({ default: m.Timeline })));
const LazyTimelinePlaybackPreview = retryableLazy(() =>
  importTimelinePlaybackPreview().then((m) => ({ default: m.TimelinePlaybackPreview })),
);
const LazyEditCanvas = retryableLazy(() =>
  import('@/components/edit/EditCanvas').then((m) => ({ default: m.EditCanvas })),
);
const LazyWorkbenchViewer = retryableLazy(() =>
  import('@/components/layout/WorkbenchViewer').then((m) => ({ default: m.WorkbenchViewer })),
);
const LazyWorkflowWorkbench = retryableLazy(() =>
  import('@/components/workflow/WorkflowWorkbench').then((m) => ({ default: m.WorkflowWorkbench })),
);
const LazyAssetsPanel = retryableLazy(() =>
  import('@/pages/AssetsPanel').then((m) => ({ default: m.AssetsPanel })),
);
const LazySettingsPanel = retryableLazy(() =>
  import('@/pages/SettingsPanel').then((m) => ({ default: m.SettingsPanel })),
);
const LazyCollectionsPage = retryableLazy(() =>
  import('@/pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage })),
);
const LazyFoundryPage = retryableLazy(() =>
  import('@/pages/FoundryPage').then((m) => ({ default: m.FoundryPage })),
);
const LazyCompositionPreview = retryableLazy(() =>
  import('@/components/studio/CompositionPreview').then((m) => ({ default: m.CompositionPreview })),
);

const Timeline = LazyTimeline.Component;
const TimelinePlaybackPreview = LazyTimelinePlaybackPreview.Component;
const EditCanvas = LazyEditCanvas.Component;
const WorkbenchViewer = LazyWorkbenchViewer.Component;
const WorkflowWorkbench = LazyWorkflowWorkbench.Component;
const AssetsPanel = LazyAssetsPanel.Component;
const SettingsPanel = LazySettingsPanel.Component;
const CollectionsPage = LazyCollectionsPage.Component;
const FoundryPage = LazyFoundryPage.Component;
const CompositionPreview = LazyCompositionPreview.Component;

const resetPageImports = () => {
  LazyAssetsPanel.reset();
  LazyCollectionsPage.reset();
  LazyFoundryPage.reset();
  LazySettingsPanel.reset();
};

const resetCenterImports = () => {
  LazyTimeline.reset();
  LazyTimelinePlaybackPreview.reset();
  LazyEditCanvas.reset();
  LazyWorkbenchViewer.reset();
  LazyWorkflowWorkbench.reset();
  LazyCompositionPreview.reset();
};

function ViewLoadingFallback() {
  return (
    <div role="status" aria-label="Loading view" className="flex h-full items-center justify-center">
      <div className="h-6 w-6 animate-pulse rounded-full bg-elevated" />
    </div>
  );
}

/** Ties the review dock to the control that opens it below the xl breakpoint. */
const REVIEW_DOCK_ID = 'review-dock';

import {
  LEFT_DOCK_DEFAULT_WIDTH,
  LEFT_DOCK_MAX_WIDTH,
  LEFT_DOCK_MIN_WIDTH,
  RIGHT_DOCK_CANVAS_DEFAULT_RATIOS,
  RIGHT_DOCK_CANVAS_MIN_RATIO,
  RIGHT_DOCK_DEFAULT_WIDTH,
  RIGHT_DOCK_DUAL_DEFAULT_RATIOS,
  RIGHT_DOCK_DUAL_MIN_RATIO,
  RIGHT_DOCK_MAX_WIDTH,
  RIGHT_DOCK_MIN_WIDTH,
  RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS,
  RIGHT_DOCK_TRIPLE_MIN_RATIO,
  adjustAdjacentPanelRatios,
  clampDockWidth,
} from '@/store/layoutPreferences';

function leftDockWidthStyle(width: number) {
  return `clamp(120px, min(${width}px, 32vw), ${width}px)`;
}

function gridRowsForRatios(ratios: readonly number[]) {
  return ratios.map((ratio) => `${ratio}fr`).join(' auto ');
}

/**
 * Runs a pointer drag without writing the store per pointermove.
 *
 * Each move computes the next value; the preview is applied straight to the
 * DOM at most once per animation frame, and the store (which persists layout
 * preferences and re-renders every subscriber) is written once, on release.
 */
function trackPointerDrag<T>(
  compute: (event: PointerEvent) => T,
  preview: (value: T) => void,
  commit: (value: T) => void,
) {
  const abortController = new AbortController();
  let latest: { value: T } | null = null;
  let frame: number | null = null;

  const end = () => {
    abortController.abort();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (!latest) return;
    // Land the final position even if its frame never ran: when the commit
    // leaves the store unchanged, React has nothing to re-apply over it.
    preview(latest.value);
    commit(latest.value);
  };

  window.addEventListener(
    'pointermove',
    (moveEvent) => {
      latest = { value: compute(moveEvent) };
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (latest) preview(latest.value);
      });
    },
    { signal: abortController.signal },
  );
  window.addEventListener('pointerup', end, { once: true, signal: abortController.signal });
  window.addEventListener('pointercancel', end, { once: true, signal: abortController.signal });
}

/* -------------------------------------------------------------------------- */
/*  Center content renderer                                                   */
/* -------------------------------------------------------------------------- */

function CenterContent({
  centerView,
  activeTab,
  workflowLibraryDocked,
}: {
  centerView: CenterView;
  activeTab: ActiveTab;
  /** True while the left dock is showing the workflow library. */
  workflowLibraryDocked: boolean;
}) {
  switch (centerView) {
    case 'canvas':
      // The canvas tab IS the layer editor: its docks are ToolStrip +
      // EditPropertiesPanel + LayerPanel, all of which operate on `editLayers`.
      // EditCanvas is the only surface that renders and transforms those
      // layers, so it - not the generation Canvas - belongs in the centre here.
      return activeTab === 'canvas' ? <EditCanvas /> : <Canvas />;
    case 'viewer':
      return <WorkbenchViewer />;
    case 'workflow':
      // The workbench leaves its library out only while the left dock is
      // showing it; anywhere else it has to draw the library itself.
      return <WorkflowWorkbench library={workflowLibraryDocked ? 'docked' : 'inline'} />;
    case 'launchpad':
      return <LaunchpadPanel />;
    default:
      return (
        <div className="flex h-full items-center justify-center text-text-muted type-body">
          Unknown view
        </div>
      );
  }
}

/* -------------------------------------------------------------------------- */
/*  Center tab bar                                                            */
/* -------------------------------------------------------------------------- */

interface CenterTabDef {
  id: CenterView;
  label: string;
}

const CENTER_VIEW_LABELS: Record<CenterView, string> = {
  canvas: 'Stage',
  viewer: 'Viewer',
  workflow: 'Workflow',
  launchpad: 'Launchpad',
};

interface ResizeHandleProps {
  orientation: 'vertical' | 'horizontal';
  label: string;
  valueNow: number;
  valueMin: number;
  valueMax: number;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  onReset: () => void;
  className?: string;
  dataTestId: string;
}

function ResizeHandle({
  orientation,
  label,
  valueNow,
  valueMin,
  valueMax,
  onPointerDown,
  onKeyDown,
  onReset,
  className,
  dataTestId,
}: ResizeHandleProps) {
  const isVertical = orientation === 'vertical';

  return (
    // A focusable separator with aria-valuenow is a widget (WAI-ARIA window
    // splitter pattern) that must take key and pointer input; jsx-a11y-x
    // classes `separator` as non-interactive regardless of focusability.
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions
    <div
      role="separator"
      aria-label={label}
      aria-orientation={orientation}
      aria-valuenow={Math.round(valueNow)}
      aria-valuemin={Math.round(valueMin)}
      aria-valuemax={Math.round(valueMax)}
      aria-valuetext={isVertical ? `${Math.round(valueNow)} pixels` : `${Math.round(valueNow)} percent`}
      tabIndex={0}
      data-testid={dataTestId}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      className={cn(
        'group relative z-10 flex touch-none select-none items-center justify-center bg-transparent outline-none',
        isVertical ? 'w-3 flex-shrink-0 cursor-col-resize' : 'h-3 flex-shrink-0 cursor-row-resize',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'rounded-full bg-border transition-colors duration-150 group-hover:bg-border-hover group-focus-visible:bg-accent-primary group-active:bg-accent-primary',
          isVertical ? 'h-full w-px' : 'h-px w-full',
        )}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  DockviewLayout                                                            */
/* -------------------------------------------------------------------------- */

export const DockviewLayout = memo(function DockviewLayout() {
  const activeTab = useAppStore((s) => s.activeTab);
  const storedCenterView = useAppStore((s) => s.centerView);
  const activeSubMode = useAppStore((s) => s.activeSubMode);
  const iterationView = useAppStore((s) => s.iterationView);
  const layoutPreferences = useAppStore((s) => s.layoutPreferences);
  const setCenterView = useAppStore((s) => s.setCenterView);
  const setLeftDockWidth = useAppStore((s) => s.setLeftDockWidth);
  const setRightDockWidth = useAppStore((s) => s.setRightDockWidth);
  const setRightDockCanvasRatios = useAppStore((s) => s.setRightDockCanvasRatios);
  const setRightDockDualRatios = useAppStore((s) => s.setRightDockDualRatios);
  const setRightDockTripleRatios = useAppStore((s) => s.setRightDockTripleRatios);

  // The stored view is shared by every tab; show one this tab actually offers.
  const centerView = resolveCenterView(activeTab, storedCenterView);
  const isCanvasTab = activeTab === 'canvas';
  const isStudioMode = activeTab === 'generate' && activeSubMode === 'studio';
  const showTimelineWorkspace = activeTab === 'generate' && centerView === 'canvas' && !isStudioMode;
  const showIterationView = activeTab === 'generate' || activeTab === 'canvas';
  const usesTripleRightDock = !isCanvasTab && showIterationView;
  // DockviewSettingsPanel docks the workflow library on the Workflows tab,
  // except in the Pipelines sub-mode, where the dock holds the pipeline builder.
  const workflowLibraryDocked = activeTab === 'workflows' && activeSubMode !== 'pipelines';

  const preset = getLayoutPreset(activeTab);
  const centerTabs = useMemo<CenterTabDef[]>(
    () => preset.centerViews.map((id) => ({ id, label: CENTER_VIEW_LABELS[id] })),
    [preset.centerViews],
  );
  const workspaceRef = useRef<HTMLDivElement>(null);
  const rightDockStackRef = useRef<HTMLDivElement>(null);
  const leftDockRef = useRef<HTMLElement>(null);
  const rightDockRef = useRef<HTMLElement>(null);

  // Below the xl breakpoint the review dock is collapsed so the centre stays
  // usable, and the window may be as narrow as 1200px. This is the way back to
  // it: the dock opens over the workspace as a drawer. At xl and above the
  // dock is always shown and the state is not consulted.
  const [reviewDockOpen, setReviewDockOpen] = useState(false);

  useEffect(() => {
    if (!reviewDockOpen) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      // A modal over the workspace owns Escape (it closes the modal, not the dock).
      if (event.key === 'Escape' && !isWorkspaceShortcutBlocked(event)) {
        setReviewDockOpen(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [reviewDockOpen]);

  // Choosing Overlay brings the stage forward. Only the choice does: tied to
  // the centre view as well, it sent the user back from every other view.
  useEffect(() => {
    if (showIterationView && iterationView === 'overlay') {
      setCenterView('canvas');
    }
  }, [iterationView, setCenterView, showIterationView]);

  const handleCenterTabClick = useCallback(
    (view: CenterView) => {
      setCenterView(view);
    },
    [setCenterView],
  );

  const startVerticalResize = useCallback(
    (edge: 'left' | 'right') => (event: React.PointerEvent<HTMLDivElement>) => {
      const workspace = workspaceRef.current;
      if (!workspace) {
        return;
      }

      event.preventDefault();
      const rect = workspace.getBoundingClientRect();

      trackPointerDrag(
        (moveEvent) =>
          edge === 'left'
            ? clampDockWidth(moveEvent.clientX - rect.left, LEFT_DOCK_MIN_WIDTH, LEFT_DOCK_MAX_WIDTH)
            : clampDockWidth(rect.right - moveEvent.clientX, RIGHT_DOCK_MIN_WIDTH, RIGHT_DOCK_MAX_WIDTH),
        (width) => {
          if (edge === 'left') {
            if (leftDockRef.current) leftDockRef.current.style.width = leftDockWidthStyle(width);
          } else if (rightDockRef.current) {
            rightDockRef.current.style.width = `${width}px`;
          }
        },
        (width) => (edge === 'left' ? setLeftDockWidth(width) : setRightDockWidth(width)),
      );
    },
    [setLeftDockWidth, setRightDockWidth],
  );

  const startHorizontalResize = <T extends [number, number] | [number, number, number],>(
    event: React.PointerEvent<HTMLDivElement>,
    ratios: T,
    defaults: readonly number[],
    minRatio: number,
    leadingIndex: number,
    setRatios: (nextRatios: T) => void,
  ) => {
    const stack = rightDockStackRef.current;
    if (!stack) {
      return;
    }

    event.preventDefault();
    const rect = stack.getBoundingClientRect();
    const preceding = ratios.slice(0, leadingIndex).reduce((sum, value) => sum + value, 0);

    trackPointerDrag(
      (moveEvent) => {
        const pointerOffset = Math.min(rect.height, Math.max(0, moveEvent.clientY - rect.top));
        const absoluteRatio = pointerOffset / Math.max(rect.height, 1);
        return adjustAdjacentPanelRatios(
          ratios,
          leadingIndex,
          absoluteRatio - preceding,
          defaults,
          minRatio,
        ) as typeof ratios;
      },
      (nextRatios) => {
        stack.style.gridTemplateRows = gridRowsForRatios(nextRatios);
      },
      setRatios,
    );
  };

  const handleWidthResizeKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>, edge: 'left' | 'right') => {
      const step = event.shiftKey ? 48 : 16;

      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }

      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -step : step;
      if (edge === 'left') {
        setLeftDockWidth(layoutPreferences.leftDockWidth + delta);
      } else {
        setRightDockWidth(layoutPreferences.rightDockWidth - delta);
      }
    },
    [layoutPreferences.leftDockWidth, layoutPreferences.rightDockWidth, setLeftDockWidth, setRightDockWidth],
  );

  const handleRatioResizeKeyDown = <T extends [number, number] | [number, number, number],>(
    event: React.KeyboardEvent<HTMLDivElement>,
    ratios: T,
    defaults: readonly number[],
    minRatio: number,
    leadingIndex: number,
    setRatios: (nextRatios: T) => void,
  ) => {
    const step = event.shiftKey ? 0.08 : 0.04;

    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return;
    }

    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -step : step;
    setRatios(
      adjustAdjacentPanelRatios(
        ratios,
        leadingIndex,
        ratios[leadingIndex] + delta,
        defaults,
        minRatio,
      ) as typeof ratios,
    );
  };

  /* ------------------------------------------------------------------------ */
  /*  Full-width tabs (assets, settings)                                      */
  /* ------------------------------------------------------------------------ */

  if (!preset.hasLeftDock && !preset.hasRightDock) {
    return (
      <div className="flex h-full min-h-0">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-void">
          <section
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-label={`${activeTab} panel`}
            className="min-h-0 flex-1 overflow-hidden"
          >
            <ErrorBoundary
              fallbackLabel={`${activeTab} panel error`}
              resetKeys={[activeTab, activeSubMode]}
              onRetry={resetPageImports}
            >
              <Suspense fallback={<ViewLoadingFallback />}>
                {activeTab === 'assets' ? (
                  <AssetsPanel />
                ) : activeTab === 'collections' ? (
                  <CollectionsPage />
                ) : activeTab === 'foundry' ? (
                  <FoundryPage />
                ) : (
                  <SettingsPanel />
                )}
              </Suspense>
            </ErrorBoundary>
          </section>
        </main>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /*  Three-panel layout (generate, canvas, story, workflows)                  */
  /* ------------------------------------------------------------------------ */

  const canvasGridRows = gridRowsForRatios(layoutPreferences.rightDockCanvasRatios);
  const dualGridRows = gridRowsForRatios(layoutPreferences.rightDockDualRatios);
  const tripleGridRows = gridRowsForRatios(layoutPreferences.rightDockTripleRatios);
  const responsiveLeftDockWidth = leftDockWidthStyle(layoutPreferences.leftDockWidth);

  return (
    <div className="flex h-full min-h-0">
      <div ref={workspaceRef} className="relative flex min-h-0 flex-1 min-w-0">
        {/* Left dock - settings panel */}
        <aside
          ref={leftDockRef}
          data-testid="left-dock"
          aria-label="Settings panel"
          className={cn(
            'h-full flex-shrink-0 overflow-hidden border-r border-border bg-surface',
          )}
          style={{ width: responsiveLeftDockWidth }}
        >
          <ErrorBoundary fallbackLabel="Settings panel error" resetKeys={[activeTab, activeSubMode]}>
            <DockviewSettingsPanel />
          </ErrorBoundary>
        </aside>
        <ResizeHandle
          orientation="vertical"
          label="Resize settings panel"
          valueNow={layoutPreferences.leftDockWidth}
          valueMin={LEFT_DOCK_MIN_WIDTH}
          valueMax={LEFT_DOCK_MAX_WIDTH}
          onPointerDown={startVerticalResize('left')}
          onKeyDown={(event) => handleWidthResizeKeyDown(event, 'left')}
          onReset={() => setLeftDockWidth(LEFT_DOCK_DEFAULT_WIDTH)}
          dataTestId="splitter-left-dock"
        />

        {/* Center workspace */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-void">
          {/* Center view tabs (only when preset has >1 center view) */}
          {centerTabs.length > 1 && !isStudioMode && (
            <div
              className="flex flex-shrink-0 items-center gap-1 border-b border-border px-2 py-1"
              data-testid="center-tab-bar"
            >
              <div role="tablist" aria-label="Center views" className="flex items-center gap-1">
                {centerTabs.map((tab) => (
                  <button
                    key={tab.id}
                    id={`center-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={centerView === tab.id}
                    aria-controls={`center-panel-${tab.id}`}
                    data-testid={`center-tab-${tab.id}`}
                    onClick={() => handleCenterTabClick(tab.id)}
                    className={cn(
                      'rounded-md px-3 py-1.5 transition duration-150',
                      centerView === tab.id
                        ? 'raised-control selected-cap vx-pad text-accent-primary'
                        : 'text-text-body hover:bg-elevated/60 hover:text-text-primary',
                    )}
                  >
                    <MonoLabel>{tab.label}</MonoLabel>
                  </button>
                ))}
              </div>

              {/* Iteration view selector for generate/canvas */}
              {showIterationView && (
                <div className="ml-auto">
                  <IterationViewSelector labelled />
                </div>
              )}
            </div>
          )}

          {/* Center content */}
          <section
            id={`center-panel-${centerView}`}
            role="tabpanel"
            aria-labelledby={`center-tab-${centerView}`}
            className="min-h-0 flex-1 overflow-hidden"
          >
            <ErrorBoundary
              fallbackLabel="Center view error"
              resetKeys={[activeTab, activeSubMode, centerView]}
              onRetry={resetCenterImports}
            >
              <Suspense fallback={<ViewLoadingFallback />}>
              {isStudioMode ? (
                <CompositionPreview />
              ) : showTimelineWorkspace ? (
                <div className="flex h-full min-h-0 flex-col">
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {/* The generation Canvas is what carries the overlay. */}
                    {iterationView === 'overlay' ? (
                      <Canvas />
                    ) : (
                      <TimelinePlaybackPreview className="h-full" />
                    )}
                  </div>
                  <Timeline />
                </div>
              ) : (
                <CenterContent
                  centerView={centerView}
                  activeTab={activeTab}
                  workflowLibraryDocked={workflowLibraryDocked}
                />
              )}
              </Suspense>
            </ErrorBoundary>
          </section>
        </main>

        {/* Right dock */}
        <ResizeHandle
          orientation="vertical"
          label="Resize review dock"
          valueNow={layoutPreferences.rightDockWidth}
          valueMin={RIGHT_DOCK_MIN_WIDTH}
          valueMax={RIGHT_DOCK_MAX_WIDTH}
          onPointerDown={startVerticalResize('right')}
          onKeyDown={(event) => handleWidthResizeKeyDown(event, 'right')}
          onReset={() => setRightDockWidth(RIGHT_DOCK_DEFAULT_WIDTH)}
          dataTestId="splitter-right-dock"
          className="hidden xl:flex"
        />
        <button
          type="button"
          data-testid="review-dock-toggle"
          aria-expanded={reviewDockOpen}
          aria-controls={REVIEW_DOCK_ID}
          aria-label={reviewDockOpen ? 'Hide review dock' : 'Show review dock'}
          title={reviewDockOpen ? 'Hide review dock' : 'Show review dock'}
          onClick={() => setReviewDockOpen((open) => !open)}
          // Not drawn under 640px: the window cannot be that narrow (minimum 1200),
          // and at that width the centre has no 24px to spare.
          // A rail in the row, not a floating tab: it takes 24px of its own, so
          // it never sits on top of a control at the edge of the centre.
          className="hidden w-6 flex-shrink-0 items-center justify-center border-l border-border bg-surface text-text-muted transition-colors hover:bg-elevated hover:text-text-primary sm:flex xl:hidden"
        >
          {/* The rail is 24px wide, so its word runs down it. */}
          <span aria-hidden="true" className="mono-label [writing-mode:vertical-rl]">
            {reviewDockOpen ? 'Hide review' : 'Review'}
          </span>
        </button>
        <aside
          ref={rightDockRef}
          id={REVIEW_DOCK_ID}
          data-testid="right-dock"
          aria-label="Gallery panel"
          className={cn(
            'h-full flex-shrink-0 overflow-hidden border-l border-border bg-surface xl:static xl:flex xl:flex-col xl:shadow-none',
            // The drawer opens beside the rail (right-6), which stays put.
            reviewDockOpen
              ? 'absolute inset-y-0 right-6 z-20 flex max-w-[calc(100%-1.5rem)] flex-col shadow-overlay'
              : 'hidden',
          )}
          style={{ width: layoutPreferences.rightDockWidth }}
        >
          <ErrorBoundary fallbackLabel="Right dock error" resetKeys={[activeTab, activeSubMode]}>
            {isCanvasTab ? (
              <div
                ref={rightDockStackRef}
                className="grid min-h-0 flex-1"
                style={{ gridTemplateRows: canvasGridRows }}
              >
                <div className="flex min-h-0 flex-col overflow-hidden">
                  <DockviewLayersPanel />
                </div>
                <ResizeHandle
                  orientation="horizontal"
                  label="Resize layers and gallery panels"
                  valueNow={layoutPreferences.rightDockCanvasRatios[0] * 100}
                  valueMin={RIGHT_DOCK_CANVAS_MIN_RATIO * 100}
                  valueMax={(1 - RIGHT_DOCK_CANVAS_MIN_RATIO) * 100}
                  onPointerDown={(event) =>
                    startHorizontalResize(
                      event,
                      layoutPreferences.rightDockCanvasRatios,
                      RIGHT_DOCK_CANVAS_DEFAULT_RATIOS,
                      RIGHT_DOCK_CANVAS_MIN_RATIO,
                      0,
                      setRightDockCanvasRatios,
                    )
                  }
                  onKeyDown={(event) =>
                    handleRatioResizeKeyDown(
                      event,
                      layoutPreferences.rightDockCanvasRatios,
                      RIGHT_DOCK_CANVAS_DEFAULT_RATIOS,
                      RIGHT_DOCK_CANVAS_MIN_RATIO,
                      0,
                      setRightDockCanvasRatios,
                    )
                  }
                  onReset={() => setRightDockCanvasRatios([...RIGHT_DOCK_CANVAS_DEFAULT_RATIOS])}
                  dataTestId="splitter-right-dock-canvas-0"
                />
                <div className="flex min-h-0 flex-col overflow-hidden">
                  <DockviewGalleryPanel />
                </div>
              </div>
            ) : (
              <div
                ref={rightDockStackRef}
                className="grid min-h-0 flex-1"
                style={{ gridTemplateRows: usesTripleRightDock ? tripleGridRows : dualGridRows }}
              >
                <div className="flex min-h-0 flex-col overflow-hidden">
                  <DockviewGalleryPanel />
                </div>
                <ResizeHandle
                  orientation="horizontal"
                  label={usesTripleRightDock ? 'Resize gallery and boards panels' : 'Resize gallery and boards dock panels'}
                  valueNow={
                    (usesTripleRightDock
                      ? layoutPreferences.rightDockTripleRatios[0]
                      : layoutPreferences.rightDockDualRatios[0]) * 100
                  }
                  valueMin={
                    (usesTripleRightDock ? RIGHT_DOCK_TRIPLE_MIN_RATIO : RIGHT_DOCK_DUAL_MIN_RATIO) * 100
                  }
                  valueMax={
                    (usesTripleRightDock ? 1 - RIGHT_DOCK_TRIPLE_MIN_RATIO : 1 - RIGHT_DOCK_DUAL_MIN_RATIO) * 100
                  }
                  onPointerDown={(event) =>
                    usesTripleRightDock
                      ? startHorizontalResize(
                          event,
                          layoutPreferences.rightDockTripleRatios,
                          RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS,
                          RIGHT_DOCK_TRIPLE_MIN_RATIO,
                          0,
                          setRightDockTripleRatios,
                        )
                      : startHorizontalResize(
                          event,
                          layoutPreferences.rightDockDualRatios,
                          RIGHT_DOCK_DUAL_DEFAULT_RATIOS,
                          RIGHT_DOCK_DUAL_MIN_RATIO,
                          0,
                          setRightDockDualRatios,
                        )
                  }
                  onKeyDown={(event) =>
                    usesTripleRightDock
                      ? handleRatioResizeKeyDown(
                          event,
                          layoutPreferences.rightDockTripleRatios,
                          RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS,
                          RIGHT_DOCK_TRIPLE_MIN_RATIO,
                          0,
                          setRightDockTripleRatios,
                        )
                      : handleRatioResizeKeyDown(
                          event,
                          layoutPreferences.rightDockDualRatios,
                          RIGHT_DOCK_DUAL_DEFAULT_RATIOS,
                          RIGHT_DOCK_DUAL_MIN_RATIO,
                          0,
                          setRightDockDualRatios,
                        )
                  }
                  onReset={() =>
                    usesTripleRightDock
                      ? setRightDockTripleRatios([...RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS])
                      : setRightDockDualRatios([...RIGHT_DOCK_DUAL_DEFAULT_RATIOS])
                  }
                  dataTestId={usesTripleRightDock ? 'splitter-right-dock-triple-0' : 'splitter-right-dock-dual-0'}
                />
                <div className="flex min-h-0 flex-col overflow-hidden">
                  <DockviewBoardsPanel />
                </div>
                {usesTripleRightDock && (
                  <>
                    <ResizeHandle
                      orientation="horizontal"
                      label="Resize boards and history panels"
                      valueNow={(layoutPreferences.rightDockTripleRatios[1] * 100)}
                      valueMin={RIGHT_DOCK_TRIPLE_MIN_RATIO * 100}
                      valueMax={(1 - RIGHT_DOCK_TRIPLE_MIN_RATIO) * 100}
                      onPointerDown={(event) =>
                        startHorizontalResize(
                          event,
                          layoutPreferences.rightDockTripleRatios,
                          RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS,
                          RIGHT_DOCK_TRIPLE_MIN_RATIO,
                          1,
                          setRightDockTripleRatios,
                        )
                      }
                      onKeyDown={(event) =>
                        handleRatioResizeKeyDown(
                          event,
                          layoutPreferences.rightDockTripleRatios,
                          RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS,
                          RIGHT_DOCK_TRIPLE_MIN_RATIO,
                          1,
                          setRightDockTripleRatios,
                        )
                      }
                      onReset={() => setRightDockTripleRatios([...RIGHT_DOCK_TRIPLE_DEFAULT_RATIOS])}
                      dataTestId="splitter-right-dock-triple-1"
                    />
                    <div className="flex min-h-0 flex-col overflow-hidden">
                      <IterationWorkspacePanel />
                    </div>
                  </>
                )}
              </div>
            )}
          </ErrorBoundary>
        </aside>
      </div>
    </div>
  );
});
