import { cn } from '@/utils/cn';
import { viewerItemIdForAsset } from '@/features/assets/assetRecords';
import { isEditableTarget } from '@/utils/isEditableTarget';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { memo, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RegionLockOverlay } from '@/components/edit/RegionLockOverlay';
import { RegionMaskDrawer } from '@/components/edit/RegionMaskDrawer';
import { GenerationProgress } from '@/components/canvas/GenerationProgress';
import { GenerationQueue } from '@/components/canvas/GenerationQueue';
import { CanvasControlLayerRail } from '@/components/canvas/CanvasControlLayerRail';
import { CanvasContextMenu } from '@/components/canvas/CanvasContextMenu';
import { IterationCanvasOverlay } from '@/components/iteration/IterationCanvasOverlay';
import { MediaPreview, isLikelyVideoPath } from '@/components/ui/MediaPreview';
import { Button } from '@/components/ui/Button';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { segmentClass } from '@/components/ui/segment';
import { extractFrameToEdit } from '@/features/media/frameExtraction';
import { formatDimensions } from '@/utils/formatUtils';

/** A word button in the floating view toolbar: the compact toolbar size. */
const CANVAS_TOOL_CLASS =
  'mono-label h-7 rounded-md px-2 text-text-body transition hover:bg-elevated hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-body';

export const Canvas = memo(function Canvas() {
  const {
    activeJobs,
    currentImage,
    currentImageAssetPath,
    regionMode,
    iterationView,
    hasIterations,
    activeRegionId,
    activeMaskTool,
    maskBrushSize,
    setActiveRegionId,
    setActiveMaskTool,
    toggleMaskInverted,
    setActiveSubMode,
    setActiveTab,
    setCenterView,
    updateRegionLock,
    updateCanvasControlLayer,
    projects,
    activeProjectId,
    activeSceneId,
    activeTimelineClipId,
    mediaAssets,
    timelineClips,
  } = useAppStore(useShallow(s => ({
    activeJobs: s.activeJobs,
    currentImage: s.currentImage,
    currentImageAssetPath: s.currentImageAssetPath,
    regionMode: s.regionMode,
    iterationView: s.iterationView,
    hasIterations: s.iterationNodes.size > 0,
    activeRegionId: s.activeRegionId,
    activeMaskTool: s.activeMaskTool,
    maskBrushSize: s.maskBrushSize,
    setActiveRegionId: s.setActiveRegionId,
    setActiveMaskTool: s.setActiveMaskTool,
    toggleMaskInverted: s.toggleMaskInverted,
    setActiveSubMode: s.setActiveSubMode,
    setActiveTab: s.setActiveTab,
    setCenterView: s.setCenterView,
    updateRegionLock: s.updateRegionLock,
    updateCanvasControlLayer: s.updateCanvasControlLayer,
    projects: s.projects,
    activeProjectId: s.activeProjectId,
    activeSceneId: s.activeSceneId,
    activeTimelineClipId: s.activeTimelineClipId,
    mediaAssets: s.mediaAssets,
    timelineClips: s.timelineClips,
  })));

  const activeScene = useMemo(() => {
    if (!activeProjectId || !activeSceneId) return null;
    const project = projects.find((p) => p.id === activeProjectId);
    return project?.scenes.find((s) => s.id === activeSceneId) ?? null;
  }, [projects, activeProjectId, activeSceneId]);
  // Derive region locks from the active scene
  const regionLocks = useMemo(() => activeScene?.regionLocks ?? [], [activeScene]);
  const activeCanvasControlLayer = useMemo(
    () =>
      activeScene?.canvasControlLayers.find(
        (layer) => layer.id === activeScene.activeCanvasControlLayerId,
      ) ?? null,
    [activeScene],
  );

  const activeRegion = useMemo(
    () => regionLocks.find((r) => r.id === activeRegionId) ?? null,
    [regionLocks, activeRegionId]
  );
  const showExistingControlLayerMask =
    !activeRegion && Boolean(activeCanvasControlLayer?.mask.points.length);

  const handleRegionClick = useCallback((regionId: string) => {
    setActiveRegionId(regionId);
  }, [setActiveRegionId]);

  const handleMaskCommit = useCallback(
    (update: Parameters<Parameters<typeof RegionMaskDrawer>[0]['onMaskCommit']>[0]) => {
      if (!activeSceneId) return;

      if (activeRegion) {
        updateRegionLock(activeSceneId, activeRegion.id, {
          mask: {
            ...activeRegion.mask,
            type: update.type,
            points: update.points,
            bounds: update.bounds,
            brushSize: update.brushSize,
          },
        });
        return;
      }

      if (activeCanvasControlLayer) {
        updateCanvasControlLayer(activeSceneId, activeCanvasControlLayer.id, {
          mask: {
            ...activeCanvasControlLayer.mask,
            type: update.type,
            points: update.points,
            bounds: update.bounds,
            brushSize: update.brushSize,
          },
        });
      }
    },
    [activeSceneId, activeRegion, activeCanvasControlLayer, updateRegionLock, updateCanvasControlLayer]
  );
  const [zoom, setZoom] = useState(100);
  const [showGrid, setShowGrid] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [imageSize, setImageSize] = useState({ width: 1024, height: 1024 });
  const [imageError, setImageError] = useState(false);
  const [isImageLoading, setIsImageLoading] = useState(false);
  const [isExtractingFrame, setIsExtractingFrame] = useState(false);
  const [frameStatus, setFrameStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoPreviewRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const panRef = useRef({ x: 0, y: 0 });
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleCanvasKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      setContextMenu({
        x: rect ? rect.left + rect.width / 2 : 0,
        y: rect ? rect.top + rect.height / 2 : 0,
      });
    }
  }, []);

  const isGenerating = activeJobs.some(
    (j) => j.status === 'pending' || j.status === 'processing'
  );
  // The overlay is a layer over the whole canvas, so with nothing to draw it is
  // left out: it would take the clicks meant for the start card.
  const overlaySelected = iterationView === 'overlay';
  const showIterationOverlay = overlaySelected && hasIterations;
  const isVideoSource = isLikelyVideoPath(currentImageAssetPath ?? currentImage);
  const activeTimelineClip = useMemo(
    () => timelineClips.find((clip) => clip.id === activeTimelineClipId) ?? null,
    [activeTimelineClipId, timelineClips],
  );
  const activeTimelineClipMediaPath = useMemo(() => {
    if (!activeTimelineClip) {
      return null;
    }

    return (
      mediaAssets.find((asset) => asset.id === activeTimelineClip.mediaAssetId)?.path?.replace(/\\/g, '/') ??
      null
    );
  }, [activeTimelineClip, mediaAssets]);
  const hasRenderableImage = Boolean(currentImage && !imageError && !isVideoSource);
  const displayedArtboardSize = hasRenderableImage ? imageSize : { width: 760, height: 460 };

  // Stable (functional updates), so the window shortcut listener below is
  // registered once per region-mode change rather than on every zoom step.
  const handleZoomIn = useCallback(() => setZoom((current) => Math.min(current + 10, 200)), []);
  const handleZoomOut = useCallback(() => setZoom((current) => Math.max(current - 10, 25)), []);
  const handleResetZoom = useCallback(() => {
    setZoom(100);
    setPan({ x: 0, y: 0 });
  }, []);
  // Fit the artboard inside the visible container, within the zoom limits.
  const handleZoomToFit = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      handleResetZoom();
      return;
    }
    const fit = Math.min(rect.width / displayedArtboardSize.width, rect.height / displayedArtboardSize.height);
    setZoom(Math.round(Math.min(200, Math.max(25, fit * 100 * 0.9))));
    setPan({ x: 0, y: 0 });
  };
  // Generation Info opens the Viewer on the library record of this image,
  // where its prompt, model, seed and settings are shown.
  const generationInfoAssetId = contextMenu
    ? (useAppStore
        .getState()
        .assetLibrary.find(
          (asset) =>
            asset.path === currentImageAssetPath ||
            (currentImage !== null && asset.previewUrl === currentImage),
        )?.id ?? null)
    : null;
  const handleShowGenerationInfo = () => {
    if (!generationInfoAssetId) return;
    useAppStore.getState().setActiveViewerItemId(viewerItemIdForAsset(generationInfoAssetId));
    setCenterView('viewer');
  };
  const openGenerate = () => {
    setActiveTab('generate');
  };
  const openViewer = () => {
    setCenterView('viewer');
  };
  const openStoryboard = () => {
    setActiveTab('story');
    setActiveSubMode('storyboard');
  };
  const handleExtractFrame = async () => {
    const sourcePath = currentImageAssetPath ?? currentImage;
    if (!sourcePath) {
      setFrameStatus('No managed video source is selected.');
      return;
    }

    const currentPreviewTimeMs = (() => {
      const previewVideo = videoPreviewRef.current?.querySelector('video');
      if (previewVideo && Number.isFinite(previewVideo.currentTime) && previewVideo.currentTime > 0) {
        return Math.round(previewVideo.currentTime * 1000);
      }

      if (
        activeTimelineClip &&
        activeTimelineClipMediaPath &&
        currentImageAssetPath &&
        activeTimelineClipMediaPath === currentImageAssetPath.replace(/\\/g, '/')
      ) {
        return activeTimelineClip.sourceInMs;
      }

      return 0;
    })();

    setIsExtractingFrame(true);
    setFrameStatus(null);

    try {
      const extracted = await extractFrameToEdit({
        sourcePath,
        timeMs: currentPreviewTimeMs,
      });
      setFrameStatus(`Frame extracted at ${(extracted.timeMs / 1000).toFixed(1)}s.`);
    } catch (error) {
      setFrameStatus(error instanceof Error ? error.message : 'Video frame extraction failed.');
    } finally {
      setIsExtractingFrame(false);
    }
  };

  const handleOpenVideoSource = async () => {
    const sourcePath = currentImageAssetPath ?? currentImage;
    if (!sourcePath) {
      setFrameStatus('No local video file is selected.');
      return;
    }

    const result = await window.electron.app.openPath(sourcePath);
    if (!result.success) {
      setFrameStatus(result.error || 'Could not open the selected video file.');
    }
  };

  const handleRevealVideoSource = async () => {
    const sourcePath = currentImageAssetPath ?? currentImage;
    if (!sourcePath) {
      setFrameStatus('No local video file is selected.');
      return;
    }

    const result = await window.electron.assets.reveal(sourcePath);
    if (!result.success) {
      setFrameStatus(result.error || 'Could not reveal the selected video file.');
    }
  };

  // Detect image dimensions when currentImage changes
  useEffect(() => {
    if (!currentImage || isVideoSource) {
      setImageSize({ width: 1024, height: 1024 });
      setImageError(false);
      setIsImageLoading(false);
      return;
    }
    let cancelled = false;
    setIsImageLoading(true);
    const img = new Image();
    img.onload = () => {
      if (!cancelled) {
        setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
        setImageError(false);
        setIsImageLoading(false);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setImageError(true);
        setIsImageLoading(false);
      }
    };
    img.src = currentImage;
    return () => { cancelled = true; };
  }, [currentImage, isVideoSource]);

  // Handle scroll wheel zoom
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -5 : 5;
      setZoom((z) => Math.min(200, Math.max(25, z + delta)));
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, []);

  // Keep refs in sync with state
  useEffect(() => { isDraggingRef.current = isDragging; }, [isDragging]);
  useEffect(() => { panRef.current = pan; }, [pan]);

  // Handle pan - listeners registered once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let startX = 0;
    let startY = 0;
    let initialPanX = 0;
    let initialPanY = 0;

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
        setIsDragging(true);
        startX = e.clientX;
        startY = e.clientY;
        initialPanX = panRef.current.x;
        initialPanY = panRef.current.y;
        e.preventDefault();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      setPan({
        x: initialPanX + dx,
        y: initialPanY + dy,
      });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    container.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []); // Empty dependency array - register once

  // Keyboard shortcuts for canvas
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      // Mask letters and zoom keys act on the canvas behind a modal otherwise.
      if (isWorkspaceShortcutBlocked(e)) return;
      // Ctrl/Cmd/Alt chords are the app's or the OS's (Ctrl+V pastes, Ctrl+=
      // zooms the page); these single-key shortcuts must not also fire.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Region mask tool shortcuts (only active in region mode)
      if (regionMode) {
        switch (e.key.toLowerCase()) {
          case 'v':
            setActiveMaskTool('select');
            return;
          case 'r':
            setActiveMaskTool('rectangle');
            return;
          case 'l':
            setActiveMaskTool('polygon');
            return;
          case 'b':
            setActiveMaskTool('brush');
            return;
          case 'e':
            setActiveMaskTool('erase');
            return;
          case 'i':
            toggleMaskInverted();
            return;
        }
      }
      // Edit tool letters live in EditCanvas (useEditToolShortcuts): this
      // Canvas is not mounted on the editor tab, where those tools work.
      // Canvas zoom shortcuts
      switch (e.key) {
        case '+':
        case '=':
          handleZoomIn();
          break;
        case '-':
          handleZoomOut();
          break;
        case '0':
          handleResetZoom();
          break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [regionMode, setActiveMaskTool, toggleMaskInverted, handleZoomIn, handleZoomOut, handleResetZoom]);

  return (
    <div
      className={cn(
        'h-full min-h-0 flex-1 flex flex-col bg-void relative overflow-hidden',
        isGenerating && 'ring-1 ring-accent-primary/20'
      )}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,var(--color-sheen-chrome),transparent_34%),linear-gradient(180deg,var(--color-void),var(--color-canvas))]" />

      {/* Canvas Toolbar */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10">
        <div className="flex items-center gap-1 px-1.5 py-1 raised-panel" role="group" aria-label="Canvas view">
          <button
            type="button"
            onClick={handleZoomOut}
            className={CANVAS_TOOL_CLASS}
            aria-label="Zoom out"
            disabled={zoom <= 25}
          >
            Out
          </button>
          <span className="data-mono text-text-primary w-12 text-center">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            className={CANVAS_TOOL_CLASS}
            aria-label="Zoom in"
            disabled={zoom >= 200}
          >
            In
          </button>
          <div className="w-px h-4 bg-border mx-1" aria-hidden="true" />
          <button
            type="button"
            onClick={handleResetZoom}
            className={CANVAS_TOOL_CLASS}
            aria-label="Reset view"
            title="Reset to 100% and recentre"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowGrid(!showGrid)}
            className={segmentClass(showGrid)}
            aria-label="Toggle grid"
            aria-pressed={showGrid}
          >
            Grid
          </button>
        </div>
      </div>

      <CanvasControlLayerRail
        className={cn(
          'absolute top-4 z-10',
          regionMode ? 'left-20' : 'left-4',
        )}
      />

      {/* Canvas Container */}
      {/* A keyboard-driven canvas (role=application) is interactive by
          definition; jsx-a11y-x classes `application` as non-interactive. */}
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
      <div
        ref={containerRef}
        onContextMenu={handleContextMenu}
        onKeyDown={handleCanvasKeyDown}
        role="application"
        aria-label="Image canvas"
        aria-roledescription="canvas workspace"
        tabIndex={0}
        className={cn(
          'flex-1 relative overflow-hidden',
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        <div className="sr-only" aria-live="polite">
          {isVideoSource
            ? `Canvas has a video source selected. Open Viewer for playback or extract a frame before editing. Zoom ${zoom} percent.`
            : currentImage
            ? `Canvas image loaded at ${imageSize.width} by ${imageSize.height} pixels. Zoom ${zoom} percent.`
            : `Empty image canvas. Zoom ${zoom} percent.`}
        </div>
        {/* Grid Background */}
        {showGrid && (
          <div
            className="absolute inset-0 pointer-events-none opacity-10"
            style={{
              backgroundImage: `
                linear-gradient(to right, var(--color-border) 1px, transparent 1px),
                linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)
              `,
              backgroundSize: '16px 16px',
            }}
          />
        )}

        {/* Canvas Content */}
        <motion.div
          ref={canvasRef}
          className="absolute inset-0 flex items-center justify-center"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`,
          }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        >
          {/* Artboard */}
          <div
            className={cn(
              'relative bg-canvas shadow-overlay border',
              hasRenderableImage
                ? 'border-border'
                : 'border-border-hover bg-linear-135 from-sheen-subtle to-sheen-faint'
            )}
            style={{ width: displayedArtboardSize.width, height: displayedArtboardSize.height }}
          >
            {/* Current Image or Placeholder */}
            {isVideoSource ? (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-text-body">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="raised-panel w-full max-w-xl p-6 text-center"
                >
                  <div
                    ref={videoPreviewRef}
                    className="mx-auto mb-4 aspect-video w-full max-w-xs overflow-hidden rounded-sm border border-border bg-void"
                  >
                    <MediaPreview
                      kind="video"
                      src={currentImageAssetPath ?? currentImage}
                      poster={currentImage}
                      alt="Selected video source"
                      className="h-full w-full"
                      mediaClassName="h-full w-full object-contain"
                      fallbackClassName="h-full w-full"
                      showPlayBadge
                    />
                  </div>
                  <h3 className="type-section">Video selected</h3>
                  <p className="mt-1 text-text-body">
                    Canvas edits frames. Extract the current frame to edit it.
                  </p>
                  {frameStatus ? (
                    <p className="mt-2 type-caption text-text-primary">{frameStatus}</p>
                  ) : null}
                  {/* Two rows by intent: what to do with this file, then where
                      to go instead. */}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleExtractFrame()}
                      isLoading={isExtractingFrame}
                      loadingLabel="Extracting"
                    >
                      Extract frame
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => void handleOpenVideoSource()}>
                      Open file
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => void handleRevealVideoSource()}>
                      Show in folder
                    </Button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                    <Button variant="ghost" size="sm" onClick={openViewer}>
                      Return to Viewer
                    </Button>
                    <Button variant="ghost" size="sm" onClick={openStoryboard}>
                      Open Storyboard
                    </Button>
                  </div>
                </motion.div>
              </div>
            ) : currentImage && !imageError ? (
              <>
                {isImageLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-surface/50">
                    <BusyIndicator label="Loading image" />
                  </div>
                )}
                <img
                  src={currentImage}
                  alt="Canvas"
                  data-testid="generation-result"
                  className="absolute inset-0 w-full h-full object-contain"
                  onLoad={() => setIsImageLoading(false)}
                />
              </>
            ) : imageError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-text-body">
                <div className="text-center">
                  <p className="text-status-error">Failed to load image</p>
                  <p className="mt-1 type-caption">The file may be corrupted or missing.</p>
                </div>
              </div>
            ) : showIterationOverlay ? null : (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-text-body">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="raised-panel flex w-full max-w-lg flex-col items-center gap-4 p-6 text-center"
                >
                  <h3 className="type-section">Start with an image, scene, or prompt</h3>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button variant="primary" size="sm" onClick={openGenerate}>
                      Generate from prompt
                    </Button>
                    <Button variant="secondary" size="sm" onClick={openViewer}>
                      Open Viewer
                    </Button>
                    <Button variant="secondary" size="sm" onClick={openStoryboard}>
                      Open Storyboard
                    </Button>
                  </div>
                  <p className="type-caption">Shift and drag to pan. Scroll to zoom.</p>
                </motion.div>
              </div>
            )}

            {/* Canvas Border Overlay */}
            <div className="absolute inset-0 pointer-events-none border border-dashed border-border rounded-sm" />

            {showIterationOverlay && (
              <div className="absolute inset-0 z-[1]" data-testid="iteration-canvas-overlay">
                <IterationCanvasOverlay className="h-full w-full bg-transparent" />
              </div>
            )}

            {/* Region Lock Overlay - visible when region mode is active */}
            {regionMode && (
              <RegionLockOverlay
                regionLocks={regionLocks}
                canvasWidth={imageSize.width}
                canvasHeight={imageSize.height}
                activeRegionId={activeRegionId}
                onRegionClick={handleRegionClick}
              />
            )}

            {/* Region Mask Drawer - region locks take precedence, otherwise the active control layer owns the mask surface */}
            {regionMode && (activeRegion || activeCanvasControlLayer) && (
              <RegionMaskDrawer
                activeRegion={activeRegion ?? activeCanvasControlLayer!}
                canvasWidth={imageSize.width}
                canvasHeight={imageSize.height}
                tool={activeMaskTool}
                brushSize={maskBrushSize}
                showExistingMaskWhenSelect={showExistingControlLayerMask}
                onMaskCommit={handleMaskCommit}
              />
            )}
          </div>
        </motion.div>

        {/* Generation Progress Overlay */}
        <AnimatePresence>
          {isGenerating && <GenerationProgress />}
        </AnimatePresence>
      </div>

      {/* Generation Queue Strip */}
      <AnimatePresence>
        <GenerationQueue />
      </AnimatePresence>

      {/* Canvas Info */}
      <div className="absolute bottom-4 left-4 z-10">
        <div className="recessed-well flex items-center gap-3 px-3 py-1.5">
          {isVideoSource ? (
            <span className="type-caption">Video source selected. Extract a frame to edit it.</span>
          ) : (
            <span className="data-mono text-text-body">
              {`Artboard 1, ${formatDimensions(imageSize.width, imageSize.height)} px`}
            </span>
          )}
          {overlaySelected && !hasIterations ? (
            <span className="type-caption">No iterations to overlay yet.</span>
          ) : null}
        </div>
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <CanvasContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onShowGenerationInfo={generationInfoAssetId ? handleShowGenerationInfo : undefined}
          onZoomToFit={handleZoomToFit}
          onZoom100={handleResetZoom}
        />
      )}
    </div>
  );
});
