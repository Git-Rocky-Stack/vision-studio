import { useEffect, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { exportEditedImage } from '@/features/edit/exportEdit';
import { toggleLookFilter } from '@/features/edit/imageFilters';
import { planRegionLockGeneration } from '@/features/edit/regionLockGeneration';
import { RESULT_IN_ASSETS_NOTICE, useEditTool } from '@/features/edit/useEditTool';
import { useAppStore } from '@/store/appStore';
import { selectActiveRegionLock, selectActiveScene } from '@/store/slices/projectSlice';
import { useShallow } from 'zustand/react/shallow';
import { Slider } from '@/components/ui/Slider';
import { FilterGrid } from './FilterGrid';
import { CropControls } from './CropControls';
import { TextControls } from './TextControls';
import { AIToolsPanel } from './AIToolsPanel';
import { RegionLockProperties } from './RegionLockProperties';
import { CanvasControlLayerProperties } from '@/components/canvas/CanvasControlLayerProperties';
import { buildCropBox, getCropDimensions } from '@/features/edit/crop';
import {
  promoteFrameToClip,
  promoteFrameToReference,
} from '@/features/media/frameExtraction';
import type { ImageAdjustments } from '@/types/editor';
import type { ReferenceSlotType } from '@/types/media';
import type { CanvasControlLayer } from '@/types/project';
import { landEditResult, takeEditSource, type EditSource } from '@/features/edit/editSource';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { EmptyState } from '@/components/ui/EmptyState';
import { isLikelyVideoPath } from '@/components/ui/MediaPreview';
import { segmentClass } from '@/components/ui/segment';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';
import { fieldClass } from '@/components/ui/field';

type PropertiesTab = 'adjustments' | 'filters' | 'crop' | 'text' | 'ai' | 'control' | 'region';

/** A word button in the dock toolbar: the compact control-label recipe. */
const TOOLBAR_WORD =
  'mono-label inline-flex h-7 items-center rounded-md px-2 transition disabled:cursor-not-allowed disabled:opacity-40';
const TOOLBAR_WORD_IDLE = 'text-text-body enabled:hover:bg-surface enabled:hover:text-text-primary';
const TOOLBAR_WORD_ON = 'raised-control selected-cap text-accent-primary';

const ADJUSTMENT_GROUPS: {
  title: string;
  fields: { key: keyof ImageAdjustments; label: string; min: number; max: number }[];
}[] = [
  {
    title: 'Light',
    fields: [
      { key: 'exposure', label: 'Exposure', min: -100, max: 100 },
      { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
      { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
      { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
      { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
      { key: 'whites', label: 'Whites', min: -100, max: 100 },
      { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
    ],
  },
  {
    title: 'Color',
    fields: [
      { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
      { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
      { key: 'tint', label: 'Tint', min: -100, max: 100 },
    ],
  },
  {
    title: 'Detail',
    fields: [
      { key: 'sharpness', label: 'Sharpness', min: 0, max: 100 },
      { key: 'noiseReduction', label: 'Noise Reduction', min: 0, max: 100 },
    ],
  },
  {
    title: 'Effects',
    fields: [
      { key: 'blur', label: 'Blur', min: 0, max: 100 },
      { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
      { key: 'grain', label: 'Grain', min: 0, max: 100 },
    ],
  },
];

export function EditPropertiesPanel() {
  const {
    imageAdjustments,
    setImageAdjustments,
    resetImageAdjustments,
    editHistory,
    editHistoryIndex,
    undo,
    redo,
    jumpToEditHistory,
    editFilters,
    setEditFilters,
    editCompareOriginal,
    setEditCompareOriginal,
    activeEditTool,
    currentImage,
    currentImageAssetPath,
    upsertDerivedAsset,
    activeTab: navTab,
    regionMode,
    activeRegionId,
    activeMaskTool,
    activeRegionLock,
    activeScene,
    activeProjectId,
    activeSceneId,
    activeTimelineClipId,
    updateRegionLock,
    deleteRegionLock,
    createRegionLock,
    setActiveRegionId,
    setActiveMaskTool,
    setRegionMode,
    setActiveCanvasControlLayerId,
    updateCanvasControlLayer,
    deleteCanvasControlLayer,
    createCanvasControlLayer,
  } = useAppStore(
    useShallow((s) => ({
      imageAdjustments: s.imageAdjustments,
      setImageAdjustments: s.setImageAdjustments,
      resetImageAdjustments: s.resetImageAdjustments,
      editHistory: s.editHistory,
      editHistoryIndex: s.editHistoryIndex,
      undo: s.undo,
      redo: s.redo,
      jumpToEditHistory: s.jumpToEditHistory,
      editFilters: s.editFilters,
      setEditFilters: s.setEditFilters,
      editCompareOriginal: s.editCompareOriginal,
      setEditCompareOriginal: s.setEditCompareOriginal,
      activeEditTool: s.activeEditTool,
      currentImage: s.currentImage,
      currentImageAssetPath: s.currentImageAssetPath,
      upsertDerivedAsset: s.upsertDerivedAsset,
      activeTab: s.activeTab,
      regionMode: s.regionMode,
      activeRegionId: s.activeRegionId,
      activeMaskTool: s.activeMaskTool,
      // Resolved in the selectors, never as a `state.projects` subscription.
      // Every project writer rebuilds the `projects` array wholesale
      // (projectSlice.ts:715), so subscribing to the array re-rendered this
      // whole inspector -- filter grid, every slider -- on writes to other
      // scenes and other projects. The resolved lock and scene keep their
      // identity through those writes, which is what lets useShallow compare
      // them by reference (see projectSlice.ts:940).
      activeRegionLock: selectActiveRegionLock(s),
      activeScene: selectActiveScene(s),
      activeProjectId: s.activeProjectId,
      activeSceneId: s.activeSceneId,
      activeTimelineClipId: s.activeTimelineClipId,
      updateRegionLock: s.updateRegionLock,
      deleteRegionLock: s.deleteRegionLock,
      createRegionLock: s.createRegionLock,
      setActiveRegionId: s.setActiveRegionId,
      setActiveMaskTool: s.setActiveMaskTool,
      setRegionMode: s.setRegionMode,
      setActiveCanvasControlLayerId: s.setActiveCanvasControlLayerId,
      updateCanvasControlLayer: s.updateCanvasControlLayer,
      deleteCanvasControlLayer: s.deleteCanvasControlLayer,
      createCanvasControlLayer: s.createCanvasControlLayer,
    }))
  );

  const [activeTab, setActiveTab] = useState<PropertiesTab>('adjustments');
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['Light', 'Color']);
  const [promotionSlot, setPromotionSlot] = useState<ReferenceSlotType>('composition');
  const [promotionStatus, setPromotionStatus] = useState<string | null>(null);

  const activeCanvasControlLayer = (() => {
    if (!activeScene?.activeCanvasControlLayerId) {
      return null;
    }

    return (
      activeScene.canvasControlLayers.find(
        (layer) => layer.id === activeScene.activeCanvasControlLayerId,
      ) ?? null
    );
  })();

  // Tab and region-mode sync. Every effect here reacts to a TRANSITION, not to
  // standing state: reacting to "a region is selected" forced the Region tab
  // back on every attempt to leave it, and reacting to "region mode is on
  // while another tab is open" switched off - and deselected - a region the
  // canvas toolbar had just turned on.
  // Seeded empty so a selection that already exists when the panel mounts
  // still opens its tab once.
  const previousRegionIdRef = useRef<string | null>(null);
  const previousControlLayerIdRef = useRef<string | null>(null);
  const previousRegionModeRef = useRef(false);
  const previousTabRef = useRef(activeTab);

  // A newly selected region (or newly entered region mode) opens its tab.
  useEffect(() => {
    const regionSelected = activeRegionId !== null && activeRegionId !== previousRegionIdRef.current;
    const regionModeEntered = regionMode && !previousRegionModeRef.current;
    previousRegionIdRef.current = activeRegionId;
    previousRegionModeRef.current = regionMode;
    if ((regionSelected || regionModeEntered) && activeTab !== 'region' && activeTab !== 'control') {
      setActiveTab('region');
    }
  }, [activeRegionId, regionMode, activeTab]);

  // A newly selected canvas control layer (with no region selected) opens Control.
  const activeControlLayerId = activeCanvasControlLayer?.id ?? null;
  useEffect(() => {
    const layerSelected =
      activeControlLayerId !== null && activeControlLayerId !== previousControlLayerIdRef.current;
    previousControlLayerIdRef.current = activeControlLayerId;
    if (layerSelected && !activeRegionId && activeTab !== 'control') {
      setActiveTab('control');
    }
  }, [activeControlLayerId, activeRegionId, activeTab]);

  // Entering the Region or Control tab enables region mode; leaving both
  // disables it. This is the single, discoverable entry point to region lock.
  useEffect(() => {
    const previousTab = previousTabRef.current;
    previousTabRef.current = activeTab;
    if (previousTab === activeTab) return;
    const inRegionTabs = activeTab === 'region' || activeTab === 'control';
    const wasInRegionTabs = previousTab === 'region' || previousTab === 'control';
    if (inRegionTabs && !regionMode) {
      setRegionMode(true);
    } else if (!inRegionTabs && wasInRegionTabs && regionMode) {
      setRegionMode(false);
    }
  }, [activeTab, regionMode, setRegionMode]);

  // Region mode belongs to this panel's Region / Control tabs. The panel only
  // mounts on the Canvas tab, so leaving that tab unmounts it - and must turn
  // region mode off, or the mask-tool letters (V/R/L/B/E/I) keep editing the
  // region mask from the Story canvas and every other workspace.
  useEffect(
    () => () => {
      const state = useAppStore.getState();
      if (state.regionMode) state.setRegionMode(false);
    },
    [],
  );

  // The Crop and Text tools' controls live in their tabs: picking the tool
  // (strip, or the C or X key) opens its tab. Keyed on the tool alone so the
  // tab can still be left.
  useEffect(() => {
    if (activeEditTool === 'crop' || activeEditTool === 'text') {
      setActiveTab(activeEditTool);
    }
  }, [activeEditTool]);

  const [showHistory, setShowHistory] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showHistory) return;
    const onPointerDown = (event: MouseEvent) => {
      if (historyRef.current && !historyRef.current.contains(event.target as Node)) {
        setShowHistory(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape over an open dialog belongs to the dialog, not this popover.
      if (isWorkspaceShortcutBlocked(event)) return;
      if (event.key !== 'Escape') return;
      // The popover owns this Escape; claim it so workspace handlers behind
      // it (the review dock drawer) do not also act on it.
      event.preventDefault();
      event.stopPropagation();
      setShowHistory(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showHistory]);

  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const handleExport = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const result = await exportEditedImage();
      setExportStatus(
        result.ok
          ? { tone: 'success', message: 'Edited image saved to Assets.' }
          : { tone: 'error', message: result.error ?? 'Export failed.' },
      );
    } finally {
      setIsExporting(false);
    }
  };

  // Region Lock generation runs the masked inpaint pass (see
  // regionLockGeneration.ts), with its own progress and honest errors.
  const regionTool = useEditTool();
  const [regionError, setRegionError] = useState<string | null>(null);
  useEffect(() => {
    setRegionError(null);
  }, [activeRegionId]);

  // Crop state
  const [cropAspect, setCropAspect] = useState('free');
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [customWidth, setCustomWidth] = useState(1024);
  const [customHeight, setCustomHeight] = useState(1024);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!currentImage) {
      setImageSize(null);
      return;
    }

    // Only the latest image may set the size: a slow decode of the previous
    // image must not land after a fast one, and a failed load clears it.
    let cancelled = false;
    const image = new window.Image();
    image.onload = () => {
      if (cancelled) return;
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      setImageSize({ width, height });
      setCustomWidth(width);
      setCustomHeight(height);
    };
    image.onerror = () => {
      if (cancelled) return;
      setImageSize(null);
    };
    image.src = currentImage;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [currentImage]);

  useEffect(() => {
    setPromotionStatus(null);
  }, [currentImageAssetPath, activeTimelineClipId, activeSceneId, activeProjectId]);

  const toggleGroup = (title: string) => {
    setExpandedGroups((prev) =>
      prev.includes(title) ? prev.filter((g) => g !== title) : [...prev, title]
    );
  };

  const handleToggleFilter = (filterId: string) => {
    setEditFilters({ selected: toggleLookFilter(editFilters, filterId) });
  };

  const tabs: { id: PropertiesTab; label: string }[] = [
    { id: 'adjustments', label: 'Adjust' },
    { id: 'filters', label: 'Filters' },
    { id: 'crop', label: 'Crop' },
    { id: 'text', label: 'Text' },
    { id: 'ai', label: 'AI Tools' },
    { id: 'control', label: 'Control' },
    { id: 'region', label: 'Region' },
  ];

  const handleCreateCanvasControlLayer = (type: CanvasControlLayer['type']) => {
    if (!activeSceneId) {
      return;
    }

    setActiveRegionId(null);
    const layer = createCanvasControlLayer(activeSceneId, { type });
    if (layer) {
      setActiveCanvasControlLayerId(activeSceneId, layer.id);
      setActiveMaskTool('rectangle');
    }
  };

  // Undo steps available: every entry before the current one.
  const undoCount = Math.max(0, editHistoryIndex);
  const canUndo = editHistoryIndex > 0;
  const canRedo = editHistoryIndex < editHistory.length - 1;
  const [isCropping, setIsCropping] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const isVideoSource = isLikelyVideoPath(currentImageAssetPath ?? currentImage);
  const computedCropBox = imageSize
    ? buildCropBox(cropAspect, imageSize.width, imageSize.height, customWidth, customHeight)
    : null;
  const cropDimensions = imageSize
    ? getCropDimensions(cropAspect, imageSize.width, imageSize.height, customWidth, customHeight)
    : null;

  const handleApplyCrop = async () => {
    if (isCropping) return;
    if (!currentImageAssetPath || isVideoSource) {
      setCropError(
        isVideoSource
          ? 'Extract a still frame before cropping.'
          : 'Crop needs an image saved in Assets. Load one from the Viewer or Assets.',
      );
      return;
    }

    setIsCropping(true);
    setCropError(null);
    let result: Awaited<ReturnType<typeof window.electron.generation.cropImage>>;
    let source: EditSource;
    try {
      source = await takeEditSource();
      result = await window.electron.generation.cropImage({
        source_path: source.path,
        crop_box: computedCropBox ?? undefined,
        rotation,
        flip_horizontal: flipH,
        flip_vertical: flipV,
      });
    } catch (error) {
      setCropError(error instanceof Error ? error.message : 'Crop failed.');
      return;
    } finally {
      setIsCropping(false);
    }

    if (!result?.image || !result?.output_path) {
      setCropError('Crop failed: the backend returned no image.');
      return;
    }

    upsertDerivedAsset(result, {
      prompt: '',
      params: {
        sourceTab: navTab,
        rotation,
        flipH,
        flipV,
      },
    });
    const landed = landEditResult(useAppStore, source.canvas, {
      path: result.output_path,
      preview: result.image.startsWith('http') ? result.image : `http://localhost:8000${result.image}`,
    });
    if (!landed.canvas) {
      setCropError(RESULT_IN_ASSETS_NOTICE);
      return;
    }
    // The result already carries the turn and the flips: left on, the next
    // Apply Crop would add them again.
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setActiveTab('adjustments');
  };

  const promotionScope = activeTimelineClipId
    ? 'clip'
    : activeSceneId
      ? 'scene'
      : activeProjectId
        ? 'project'
        : 'working';

  const handlePromoteReference = () => {
    if (!currentImageAssetPath || isVideoSource) {
      return;
    }

    try {
      promoteFrameToReference({
        assetPath: currentImageAssetPath,
        slot: promotionSlot,
        projectId: activeProjectId,
        sceneId: activeSceneId,
        clipId: activeTimelineClipId,
      });
      setPromotionStatus(
        activeTimelineClipId
          ? 'Frame added to the selected clip reference set.'
          : activeSceneId
            ? 'Frame added to the current scene reference set.'
            : activeProjectId
              ? 'Frame added to the current project reference set.'
              : 'Frame added to the working reference set.',
      );
    } catch (error) {
      setPromotionStatus(error instanceof Error ? error.message : 'Reference promotion failed.');
    }
  };

  const handlePromoteClipPoster = () => {
    if (!currentImageAssetPath || isVideoSource || !activeTimelineClipId) {
      return;
    }

    try {
      promoteFrameToClip({
        assetPath: currentImageAssetPath,
        clipId: activeTimelineClipId,
      });
      setPromotionStatus('Selected clip poster updated. Future clip variants now inherit this frame.');
    } catch (error) {
      setPromotionStatus(error instanceof Error ? error.message : 'Clip poster update failed.');
    }
  };

  return (
    <div className="h-full flex flex-col bg-surface">
      {/* Edit toolbar: history on the left, view and output on the right. */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border bg-elevated px-2 py-2">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            className={cn(TOOLBAR_WORD, TOOLBAR_WORD_IDLE)}
            title="Undo (Ctrl+Z)"
            aria-label={canUndo ? `Undo (${undoCount} actions)` : 'Undo'}
          >
            Undo
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            className={cn(TOOLBAR_WORD, TOOLBAR_WORD_IDLE)}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            Redo
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setEditCompareOriginal(!editCompareOriginal)}
            disabled={!currentImage}
            aria-pressed={editCompareOriginal}
            aria-label="Before/After compare"
            className={cn(TOOLBAR_WORD, editCompareOriginal ? TOOLBAR_WORD_ON : TOOLBAR_WORD_IDLE)}
            title="Before/After: show the original without edits"
          >
            Compare
          </button>
          <div className="relative" ref={historyRef}>
            <button
              type="button"
              onClick={() => setShowHistory((open) => !open)}
              aria-expanded={showHistory}
              aria-haspopup="true"
              aria-label="Edit history"
              className={cn(TOOLBAR_WORD, showHistory ? TOOLBAR_WORD_ON : TOOLBAR_WORD_IDLE)}
              title="History"
            >
              History
            </button>
            {showHistory && (
              <div
                role="dialog"
                aria-label="Edit history"
                className="absolute right-0 top-full z-30 mt-1 w-64 rounded-overlay border border-border bg-elevated p-2 shadow-overlay"
              >
                <p className="mono-label px-2 pb-2 text-text-muted">History</p>
                {editHistory.length === 0 ? (
                  <p className="px-2 pb-1 type-caption text-text-body">No edits yet.</p>
                ) : (
                  <ol className="max-h-64 space-y-0.5 overflow-y-auto">
                    {editHistory.map((entry, index) => {
                      const isCurrent = index === editHistoryIndex;
                      const isFuture = index > editHistoryIndex;
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            onClick={() => jumpToEditHistory(index)}
                            aria-current={isCurrent ? 'step' : undefined}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left type-caption transition',
                              isCurrent
                                ? 'raised-control text-text-primary'
                                : isFuture
                                  ? 'text-text-muted hover:bg-surface'
                                  : 'text-text-body hover:bg-surface hover:text-text-primary'
                            )}
                          >
                            <span className="truncate">{entry.action}</span>
                            <span className="data-mono text-text-muted">
                              {new Date(entry.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={!currentImage || isExporting || editCompareOriginal}
            aria-label="Export edited image to Assets"
            aria-busy={isExporting || undefined}
            title={editCompareOriginal ? 'Turn off Before/After to export' : 'Export to Assets'}
            className={cn(TOOLBAR_WORD, TOOLBAR_WORD_IDLE)}
          >
            Export
          </button>
        </div>
      </div>
      {exportStatus && (
        <p
          role={exportStatus.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'border-b border-border px-3 py-2 type-caption',
            exportStatus.tone === 'error' ? 'text-status-error' : 'text-status-success'
          )}
        >
          {exportStatus.message}
        </p>
      )}

      {/* Tab bar: a two-row segment grid, so every label stays whole in the
          320px dock instead of wrapping inside its tab. */}
      <div className="border-b border-border px-3 py-2">
        <div
          className="grid grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-1"
          role="tablist"
          aria-label="Edit properties"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={segmentClass(isActive, 'w-full px-1')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Round-trip: only when there is a frame to send somewhere. */}
      {isVideoSource ? (
        <p className="border-b border-border px-3 py-2 type-caption">
          Video source selected. Extract a still frame in the Viewer to edit it here.
        </p>
      ) : currentImageAssetPath ? (
        <section aria-labelledby="edit-round-trip-heading" className="space-y-2 border-b border-border px-3 py-3">
          <h2 id="edit-round-trip-heading" className="type-section">Round-trip this frame</h2>
          <p className="type-caption">
            {`Edits save to Assets. Add this frame to the ${promotionScope} references${
              activeTimelineClipId ? ', or make it the clip poster' : ''
            }.`}
          </p>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 space-y-1">
              <span className="mono-label block text-text-muted">Reference slot</span>
              <select
                value={promotionSlot}
                onChange={(event) => setPromotionSlot(event.target.value as ReferenceSlotType)}
                className={fieldClass('md', 'w-full')}
              >
                <option value="style">Style</option>
                <option value="composition">Composition</option>
                <option value="character">Character</option>
                <option value="pose">Pose</option>
                <option value="motion">Motion</option>
              </select>
            </label>
            <Button variant="secondary" size="sm" onClick={handlePromoteReference}>
              Add reference
            </Button>
          </div>
          {activeTimelineClipId ? (
            <Button variant="ghost" size="sm" onClick={handlePromoteClipPoster}>
              Set clip poster
            </Button>
          ) : null}
          {promotionStatus ? (
            <p role="status" className="type-caption text-text-primary">{promotionStatus}</p>
          ) : null}
        </section>
      ) : null}

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto" role="tabpanel" id={`tabpanel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        <AnimatePresence mode="wait">
          {/* Adjustments Tab */}
          {activeTab === 'adjustments' && (
            <motion.div
              key="adjustments"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4 space-y-4"
            >
              {ADJUSTMENT_GROUPS.map((group) => {
                const isExpanded = expandedGroups.includes(group.title);
                return (
                  <div key={group.title}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.title)}
                      className="mb-3 flex min-h-6 w-full items-center justify-between gap-2 text-left"
                      aria-expanded={isExpanded}
                    >
                      <span className="mono-label text-text-primary">{group.title}</span>
                      <DisclosureState open={isExpanded} />
                    </button>
                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden space-y-4 pl-1"
                        >
                          {group.fields.map((field) => (
                            <Slider
                              key={field.key}
                              label={field.label}
                              value={imageAdjustments[field.key]}
                              min={field.min}
                              max={field.max}
                              onChange={(v) => setImageAdjustments({ [field.key]: v })}
                            />
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}

              <div className="pt-4 border-t border-border">
                <Button variant="ghost" size="sm" fullWidth onClick={resetImageAdjustments}>
                  Reset all adjustments
                </Button>
              </div>
            </motion.div>
          )}

          {/* Filters Tab */}
          {activeTab === 'filters' && (
            <motion.div
              key="filters"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4"
            >
              <FilterGrid
                selectedFilters={editFilters.selected}
                onToggleFilter={handleToggleFilter}
                intensity={editFilters.intensity}
                onIntensityChange={(intensity) => setEditFilters({ intensity })}
                stackMode={editFilters.stackMode}
                onStackModeChange={(stackMode) => setEditFilters({ stackMode })}
                previewImage={currentImage ?? undefined}
              />
            </motion.div>
          )}

          {/* Crop Tab */}
          {activeTab === 'crop' && (
            <motion.div
              key="crop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4"
            >
              <CropControls
                cropAspect={cropAspect}
                onCropAspectChange={setCropAspect}
                rotation={rotation}
                onRotationChange={setRotation}
                flipH={flipH}
                onFlipHChange={setFlipH}
                flipV={flipV}
                onFlipVChange={setFlipV}
                cropDimensions={cropDimensions}
                customWidth={customWidth}
                onCustomWidthChange={setCustomWidth}
                customHeight={customHeight}
                onCustomHeightChange={setCustomHeight}
                onApply={handleApplyCrop}
                onCancel={() => setActiveTab('adjustments')}
                isApplying={isCropping}
              />
              {cropError && (
                <p role="alert" className="mt-3 type-caption text-status-error">
                  {cropError}
                </p>
              )}
            </motion.div>
          )}

          {/* Text Tab */}
          {activeTab === 'text' && (
            <motion.div
              key="text"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4"
            >
              <TextControls />
            </motion.div>
          )}

          {/* AI Tools Tab */}
          {activeTab === 'ai' && (
            <motion.div
              key="ai"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4"
            >
              <AIToolsPanel />
            </motion.div>
          )}

          {/* Canvas Control Layer Tab */}
          {activeTab === 'control' && (
            <motion.div
              key="control"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4"
            >
              {activeCanvasControlLayer && activeSceneId ? (
                <CanvasControlLayerProperties
                  layer={activeCanvasControlLayer}
                  activeMaskTool={activeMaskTool}
                  onMaskToolChange={setActiveMaskTool}
                  onUpdate={(updates) =>
                    updateCanvasControlLayer(activeSceneId, activeCanvasControlLayer.id, updates)
                  }
                  onDelete={() => deleteCanvasControlLayer(activeSceneId, activeCanvasControlLayer.id)}
                />
              ) : (
                <EmptyState
                  className="h-auto"
                  title="No control layer selected"
                  description={
                    activeSceneId
                      ? 'Add a control layer, then draw its mask on the canvas.'
                      : 'Select a scene first. Control layers belong to a scene.'
                  }
                >
                  <div className="grid w-full max-w-xs gap-2" role="group" aria-label="Add control layer">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleCreateCanvasControlLayer('controlnet')}
                      disabled={!activeSceneId}
                    >
                      Add ControlNet Layer
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCreateCanvasControlLayer('reference-image')}
                      disabled={!activeSceneId}
                    >
                      Add Reference Layer
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCreateCanvasControlLayer('inpaint-mask')}
                      disabled={!activeSceneId}
                    >
                      Add Inpaint Mask
                    </Button>
                  </div>
                </EmptyState>
              )}
            </motion.div>
          )}

          {/* Region Lock Tab */}
          {activeTab === 'region' && (
            <motion.div
              key="region"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-4"
            >
              {activeRegionLock ? (
                <>
                  <RegionLockProperties
                    region={activeRegionLock}
                    onUpdate={(updates) => updateRegionLock(activeRegionLock.sceneId, activeRegionLock.id, updates)}
                    onDelete={() => {
                      deleteRegionLock(activeRegionLock.sceneId, activeRegionLock.id);
                    }}
                    isGenerating={regionTool.isRunning}
                    runningJobId={regionTool.jobId}
                    onGenerate={() => {
                      if (regionTool.isRunning) return;
                      if (!currentImageAssetPath || isVideoSource) {
                        setRegionError('Load a still image from Assets before generating a region.');
                        return;
                      }
                      const plan = planRegionLockGeneration(activeRegionLock, currentImageAssetPath);
                      if (!plan.ok) {
                        setRegionError(plan.error);
                        return;
                      }
                      setRegionError(null);
                      void regionTool.runGuided(plan.operation, plan.input);
                    }}
                  />
                  {(regionError || regionTool.error) && (
                    <p role="alert" className="mt-2 type-caption text-status-error">
                      {regionError ?? regionTool.error}
                    </p>
                  )}
                  {!regionError && !regionTool.error && regionTool.notice && (
                    <p role="status" className="mt-2 type-caption text-status-warning">
                      {regionTool.notice}
                    </p>
                  )}
                </>
              ) : (
                <EmptyState
                  className="h-auto"
                  title="No region selected"
                  description={
                    activeSceneId
                      ? 'Create a region lock, then draw its mask on the canvas.'
                      : 'Select a scene first. Region locks belong to a scene.'
                  }
                >
                  <Button
                    variant="primary"
                    size="sm"
                    data-testid="create-region-lock"
                    disabled={!activeSceneId}
                    onClick={() => {
                      if (!activeSceneId) return;
                      const frameId = activeScene?.frames[0]?.id ?? `${activeSceneId}-frame-default`;
                      const index = (activeScene?.regionLocks.length ?? 0) + 1;
                      const lock = createRegionLock(activeSceneId, frameId, {
                        name: `Region ${index}`,
                      });
                      setActiveRegionId(lock.id);
                      setActiveMaskTool('rectangle');
                    }}
                  >
                    Create Region Lock
                  </Button>
                </EmptyState>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
