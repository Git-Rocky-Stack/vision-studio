import { useCallback, useDeferredValue, useId, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { Led } from '@/components/hardware';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/appStore';
import type { AssetRecord } from '@/types/assets';
import {
  createImportedAssetRecords,
  createMediaAssetFromImportedFile,
  resolveAssetThumbnail,
  viewerItemIdForAsset,
} from '@/features/assets/assetRecords';
import { extractFrameToEdit } from '@/features/media/frameExtraction';
import { withMediaDuration } from '@/features/media/mediaDuration';
import { MediaPreview } from '@/components/ui/MediaPreview';
import { reportActionError, runExport } from '@/features/notices';
import { AddToCollectionMenu } from '@/components/collections/AddToCollectionMenu';
import { useVirtualGridNavigation } from '@/hooks/useVirtualGridNavigation';
import { motion } from 'framer-motion';
import { formatCount, formatDimensions } from '@/utils/formatUtils';

type ViewMode = 'grid' | 'list';
type AssetType = 'all' | 'image' | 'video' | 'audio';

const ASSET_TYPES: { id: AssetType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Image' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
];

/** One word button in a tile's action row; legible over any thumbnail. */
const TILE_ACTION_CLASS =
  'mono-label h-7 px-2 rounded-md bg-surface/80 text-text-body transition hover:bg-surface hover:text-text-primary focus-visible:opacity-100 disabled:cursor-not-allowed disabled:opacity-50';

/** Tiles fade in on mount; the stagger stops growing after the first screenful. */
const MAX_STAGGER_INDEX = 12;

function formatAssetMeta(asset: AssetRecord) {
  if (asset.type === 'audio') {
    if (typeof asset.duration === 'number' && Number.isFinite(asset.duration)) {
      return `${asset.duration.toFixed(asset.duration >= 10 ? 0 : 1)}s audio`;
    }

    return 'Audio';
  }

  if (asset.type === 'video') {
    const parts = [];

    if (typeof asset.duration === 'number' && Number.isFinite(asset.duration)) {
      parts.push(`${asset.duration.toFixed(asset.duration >= 10 ? 0 : 1)}s`);
    }

    if (typeof asset.fps === 'number' && Number.isFinite(asset.fps)) {
      parts.push(`${asset.fps} fps`);
    }

    if (parts.length > 0) {
      return parts.join(' / ');
    }
  }

  if (asset.width && asset.height) {
    return formatDimensions(asset.width, asset.height);
  }

  return asset.type === 'image' ? 'Image' : 'Video';
}

export function AssetsPanel() {
  const {
    assetLibrary,
    deleteAssetRecord,
    toggleAssetFavorite,
    upsertMediaAsset,
    setActiveViewerItemId,
    setCenterView,
  } = useAppStore(
    useShallow((s) => ({
      assetLibrary: s.assetLibrary,
      deleteAssetRecord: s.deleteAssetRecord,
      toggleAssetFavorite: s.toggleAssetFavorite,
      upsertMediaAsset: s.upsertMediaAsset,
      setActiveViewerItemId: s.setActiveViewerItemId,
      setCenterView: s.setCenterView,
    }))
  );
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filter, setFilter] = useState<AssetType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAssets, setSelectedAssets] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<AssetRecord | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [extractingAssetId, setExtractingAssetId] = useState<string | null>(null);

  // The field updates on every keystroke; the filter over up to 500 records
  // (and the virtualised grid behind it) runs at deferred priority, so typing
  // never waits on it.
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredAssets = useMemo(() => {
    const query = deferredSearchQuery.toLowerCase();
    return assetLibrary.filter((asset) => {
      if (filter !== 'all' && asset.type !== filter) {
        return false;
      }

      if (!query) {
        return true;
      }

      return (
        asset.name.toLowerCase().includes(query) ||
        asset.prompt.toLowerCase().includes(query) ||
        asset.model?.toLowerCase().includes(query)
      );
    });
  }, [assetLibrary, filter, deferredSearchQuery]);

  const selectedAssetRecords = useMemo(
    () => filteredAssets.filter((asset) => selectedAssets.has(asset.id)),
    [filteredAssets, selectedAssets],
  );

  const toggleSelection = (id: string) => {
    setSelectedAssets((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAll = () => {
    if (selectedAssets.size === filteredAssets.length) {
      setSelectedAssets(new Set());
      return;
    }

    setSelectedAssets(new Set(filteredAssets.map((asset) => asset.id)));
  };

  const handlePreview = async (asset: AssetRecord) => {
    if (asset.type === 'audio') {
      return;
    }

    setActiveViewerItemId(viewerItemIdForAsset(asset.id));
    setCenterView('viewer');
  };

  const handleImport = async () => {
    if (isImporting) {
      return;
    }

    setIsImporting(true);

    try {
      const sourcePaths = await window.electron.dialog.selectMediaFiles();
      if (sourcePaths.length === 0) {
        return;
      }

      const result = await window.electron.assets.importFiles(sourcePaths);
      if (!result.success) {
        reportActionError(result.error ? `Import failed: ${result.error}` : 'Import failed.');
        return;
      }
      if (!result.files?.length) {
        reportActionError('Nothing was imported. Choose image, video or audio files.');
        return;
      }

      useAppStore.setState((state) => ({
        assetLibrary: createImportedAssetRecords(state.assetLibrary, result.files ?? []),
      }));

      for (const importedFile of result.files) {
        const mediaAsset = createMediaAssetFromImportedFile(importedFile);
        upsertMediaAsset(mediaAsset);
        // So a clip of it, and a storyboard scene, is as long as the file.
        void withMediaDuration(mediaAsset);
      }
    } catch (error) {
      reportActionError(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsImporting(false);
    }
  };

  const handleExtractFrame = async (asset: AssetRecord) => {
    if (asset.type !== 'video' || extractingAssetId === asset.id) {
      return;
    }

    setExtractingAssetId(asset.id);

    try {
      await extractFrameToEdit({
        sourcePath: asset.path,
        prompt: asset.prompt,
        negativePrompt: asset.negativePrompt,
        model: asset.model,
      });
    } catch (error) {
      reportActionError(
        `Could not extract a frame from "${asset.name}": ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setExtractingAssetId((current) => (current === asset.id ? null : current));
    }
  };

  const handleExport = async (asset: AssetRecord) => {
    const destinationPath = await window.electron.dialog.saveFile({
      defaultPath: asset.path.split('/').pop() || asset.name,
      filters:
        asset.type === 'image'
          ? [
              { name: 'Image Files', extensions: ['png', 'jpg', 'jpeg', 'webp'] },
            ]
          : asset.type === 'video'
            ? [
              { name: 'Video Files', extensions: ['mp4', 'webm', 'gif'] },
              ]
            : [
                { name: 'Audio Files', extensions: ['wav', 'mp3', 'm4a', 'flac'] },
              ],
    });

    if (!destinationPath) {
      return;
    }

    await runExport(() => window.electron.assets.export(asset.path, destinationPath));
  };

  const handleExportMultiple = async () => {
    if (selectedAssetRecords.length === 0) {
      return;
    }

    const destinationDir = await window.electron.dialog.selectFolder();
    if (!destinationDir) {
      return;
    }

    await runExport(() =>
      window.electron.assets.exportMany(
        selectedAssetRecords.map((asset) => asset.path),
        destinationDir
      )
    );
  };

  const handleDelete = (asset: AssetRecord) => {
    setDeleteTarget(asset);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }

    let result: { success: boolean; error?: string };
    try {
      result = await window.electron.assets.delete(deleteTarget.path);
    } catch (error) {
      result = { success: false, error: error instanceof Error ? error.message : String(error) };
    }
    if (!result.success) {
      reportActionError(
        `Could not delete "${deleteTarget.name}"${result.error ? `: ${result.error}` : ''}. It is still in the library.`,
      );
      setDeleteTarget(null);
      return;
    }

    deleteAssetRecord(deleteTarget.id);
    setSelectedAssets((current) => {
      const next = new Set(current);
      next.delete(deleteTarget.id);
      return next;
    });
    setDeleteTarget(null);
  };

  const completedCount = assetLibrary.length;

  const parentRef = useRef<HTMLDivElement>(null);
  const COLS = viewMode === 'grid' ? 2 : 1;
  const rowCount = Math.ceil(filteredAssets.length / COLS);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (viewMode === 'grid' ? 180 : 64),
    overscan: 5,
  });

  // Keyboard: one roving tab stop across the virtualized asset cards.
  const orderedAssetIds = useMemo(() => filteredAssets.map((asset) => asset.id), [filteredAssets]);
  const scrollToRow = useCallback(
    (rowIndex: number) => rowVirtualizer.scrollToIndex(rowIndex, { align: 'auto' }),
    [rowVirtualizer],
  );
  const { getItemProps, handleNavigationKey } = useVirtualGridNavigation({
    ids: orderedAssetIds,
    columns: COLS,
    containerRef: parentRef,
    scrollToRow,
  });
  const keyboardHintId = useId();

  // Keys on the card body only; a focused inner button keeps its own keys.
  const handleCardKeyDown = (asset: AssetRecord, event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter') {
      if (asset.type === 'audio') return;
      event.preventDefault();
      void handlePreview(asset);
      return;
    }
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      toggleSelection(asset.id);
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      handleDelete(asset);
      return;
    }
    if (handleNavigationKey(asset.id, event)) event.preventDefault();
  };

  return (
    <div className="h-full flex flex-col bg-surface" data-testid="assets-panel">
      <h1 className="sr-only">Assets</h1>
      <div className="p-4 border-b border-border space-y-3">
        <input
          type="search"
          aria-label="Search assets"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search assets"
          className="recessed-well w-full px-3 py-2 text-text-primary placeholder:text-text-muted focus:border-accent-primary transition"
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Asset type">
              {ASSET_TYPES.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => setFilter(type.id)}
                  aria-pressed={filter === type.id}
                  className={segmentClass(filter === type.id)}
                >
                  {type.label}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleImport}
              isLoading={isImporting}
              loadingLabel="Importing"
            >
              Import
            </Button>
          </div>

          <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Layout">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={segmentClass(viewMode === 'grid')}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              className={segmentClass(viewMode === 'list')}
            >
              List
            </button>
          </div>
        </div>

        {selectedAssets.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-2 px-3 py-2 bg-accent-primary-muted border border-accent-primary-border rounded-md"
          >
            <span className="mono-label text-accent-primary" aria-live="polite">
              {selectedAssets.size} selected
            </span>
            <div className="flex-1" />
            <Button type="button" variant="ghost" size="xs" onClick={handleExportMultiple}>
              Export
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setSelectedAssets(new Set())}
              aria-label="Clear selection"
              title="Clear selection"
            >
              Clear
            </Button>
          </motion.div>
        )}
      </div>

      <div ref={parentRef} className="flex-1 overflow-y-auto p-4">
        {filteredAssets.length === 0 ? (
          assetLibrary.length === 0 ? (
            <EmptyState
              title="No assets yet"
              description="Generated images, videos and audio land here. Import media to add files from disk."
            >
              <Button type="button" variant="secondary" size="sm" onClick={handleImport} disabled={isImporting}>
                Import media
              </Button>
            </EmptyState>
          ) : (
            <EmptyState title="No matches" description="No asset matches the current search or type filter." />
          )
        ) : (
          <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
            <p id={keyboardHintId} className="sr-only">
              Space selects or deselects. Enter opens the asset in the viewer. Delete asks to delete it.
              Arrow keys, Home and End move between assets.
            </p>
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const startIdx = virtualRow.index * COLS;
              const rowAssets = filteredAssets.slice(startIdx, startIdx + COLS);
              return (
                <div
                  key={virtualRow.key}
                  // Tiles are square, so a grid row is as tall as the panel is
                  // wide: measure each row instead of trusting the estimate.
                  ref={rowVirtualizer.measureElement}
                  data-index={virtualRow.index}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={cn(viewMode === 'grid' ? 'grid grid-cols-2 gap-3 pb-3' : 'pb-2')}
                >
                  {rowAssets.map((asset, colIdx) => (
                    <motion.div
                      key={asset.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(startIdx + colIdx, MAX_STAGGER_INDEX) * 0.03 }}
                      onClick={() => toggleSelection(asset.id)}
                      {...getItemProps(asset.id)}
                      onKeyDown={(event) => handleCardKeyDown(asset, event)}
                      role="group"
                      aria-roledescription="asset"
                      aria-label={`${asset.name}${selectedAssets.has(asset.id) ? ', selected' : ''}`}
                      aria-describedby={keyboardHintId}
                      data-testid={`asset-card-${asset.id}`}
                      className={cn(
                        'group relative rounded-md border cursor-pointer transition overflow-hidden',
                        viewMode === 'grid' ? 'aspect-square' : 'flex items-center gap-3 p-2',
                        selectedAssets.has(asset.id)
                          ? 'border-accent-primary-border bg-accent-primary-muted'
                          : 'border-border hover:border-border-hover bg-elevated'
                      )}
                    >
                      <div
                        className={cn(
                          'bg-surface flex items-center justify-center relative',
                          viewMode === 'grid' ? 'absolute inset-0' : 'w-12 h-12 rounded overflow-hidden'
                        )}
                      >
                        <MediaPreview
                          kind={asset.type}
                          src={asset.type === 'image' ? asset.previewUrl || asset.path : asset.path}
                          poster={resolveAssetThumbnail(asset) || asset.path}
                          alt={asset.name}
                          className="h-full w-full"
                          mediaClassName="w-full h-full object-cover"
                          fallbackClassName="w-full h-full"
                          showPlayBadge={asset.type === 'video'}
                          testId={`asset-preview-${asset.id}`}
                        />
                      </div>

                      <div
                        className={cn(
                          'flex-1 min-w-0',
                          viewMode === 'grid' &&
                            'absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-void/80 to-transparent'
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-text-primary truncate" title={asset.name}>
                            {asset.name}
                          </span>
                          {selectedAssets.has(asset.id) && (
                            <span className="inline-flex flex-shrink-0 items-center gap-1.5">
                              <Led color="play" />
                              <span className="mono-label text-text-primary">Selected</span>
                            </span>
                          )}
                          {asset.favorite && viewMode === 'grid' && (
                            <span className="mono-label flex-shrink-0 text-accent-primary">Favorite</span>
                          )}
                        </div>
                        <div
                          className={cn(
                            'flex items-center gap-2 data-mono',
                            viewMode === 'grid' ? 'text-text-body' : 'text-text-muted'
                          )}
                        >
                          <span>{formatAssetMeta(asset)}</span>
                          <span className="h-3 w-px bg-border" aria-hidden="true" />
                          <span>{new Date(asset.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <div
                        className={cn(
                          'flex flex-wrap items-center justify-end gap-1',
                          viewMode === 'grid'
                            ? 'absolute top-2 left-2 right-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity'
                            : 'flex-shrink-0'
                        )}
                      >
                        <button
                          type="button"
                          aria-label="Toggle favorite"
                          aria-pressed={Boolean(asset.favorite)}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleAssetFavorite(asset.id);
                          }}
                          className={cn(TILE_ACTION_CLASS, asset.favorite && 'text-accent-primary')}
                        >
                          {asset.favorite ? 'Favorited' : 'Favorite'}
                        </button>
                        {asset.type !== 'audio' ? (
                          <button
                            type="button"
                            aria-label="Open in viewer"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePreview(asset);
                            }}
                            className={TILE_ACTION_CLASS}
                          >
                            Open
                          </button>
                        ) : null}
                        {asset.type === 'video' ? (
                          <button
                            type="button"
                            aria-label="Extract frame to edit"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleExtractFrame(asset);
                            }}
                            disabled={extractingAssetId === asset.id}
                            className={TILE_ACTION_CLASS}
                          >
                            {extractingAssetId === asset.id ? 'Extracting' : 'Extract frame'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label="Export asset"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleExport(asset);
                          }}
                          className={TILE_ACTION_CLASS}
                        >
                          Export
                        </button>
                        <AddToCollectionMenu assetId={asset.id} triggerClassName={TILE_ACTION_CLASS} />
                        <button
                          type="button"
                          aria-label="Delete asset"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(asset);
                          }}
                          className={cn(TILE_ACTION_CLASS, 'hover:bg-status-error-muted hover:text-status-error')}
                        >
                          Delete
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 py-2 border-t border-border bg-elevated">
        <span className="data-mono text-text-muted" aria-live="polite">{formatCount(completedCount, 'item')}</span>
        {filteredAssets.length > 0 && (
          <button
            type="button"
            onClick={selectAll}
            className="mono-label h-7 rounded-md px-2 text-text-body transition hover:bg-surface hover:text-text-primary"
          >
            {selectedAssets.size === filteredAssets.length ? 'Deselect all' : 'Select all'}
          </button>
        )}
      </div>
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Asset"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
