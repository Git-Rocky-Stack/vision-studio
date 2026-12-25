import { useMemo } from 'react';

import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { MediaPreview } from '@/components/ui/MediaPreview';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/utils/cn';
import { resolveAssetThumbnail, viewerItemIdForAsset } from '@/features/assets/assetRecords';
import { ReviewDensityToggle } from './ReviewDensityToggle';

interface GalleryItem {
  id: string;
  label: string;
  prompt: string;
  mediaPath: string;
  posterPath: string | null;
  generationType: 'image' | 'video';
  createdAt: number;
}

export function WorkbenchGalleryDock() {
  const {
    activeTab,
    activeViewerItemId,
    assetLibrary,
    batchResults,
    layoutPreferences,
    setActiveTab,
    setActiveViewerItemId,
    setCenterView,
    setReviewDensity,
  } = useAppStore(
    useShallow((state) => ({
      activeTab: state.activeTab,
      activeViewerItemId: state.activeViewerItemId,
      assetLibrary: state.assetLibrary,
      batchResults: state.batchResults,
      layoutPreferences: state.layoutPreferences,
      setActiveTab: state.setActiveTab,
      setActiveViewerItemId: state.setActiveViewerItemId,
      setCenterView: state.setCenterView,
      setReviewDensity: state.setReviewDensity,
    })),
  );

  const reviewDensity = layoutPreferences.reviewDensity;
  const isCompact = reviewDensity === 'compact';

  const items = useMemo<GalleryItem[]>(() => {
    const assetItems = assetLibrary.map((asset) => ({
      id: viewerItemIdForAsset(asset.id),
      label: asset.name || 'Generated asset',
      prompt: asset.prompt || 'No prompt saved',
      mediaPath: asset.type === 'video' ? asset.path : asset.previewUrl || asset.path,
      posterPath: resolveAssetThumbnail(asset) || asset.path,
      generationType: (asset.type === 'video' ? 'video' : 'image') as 'image' | 'video',
      createdAt: new Date(asset.createdAt).getTime(),
    }));

    const batchItems = batchResults.map((result) => ({
      id: `batch-${result.id}`,
      label: 'Batch result',
      prompt: result.prompt,
      mediaPath: result.imagePath,
      posterPath: result.imagePath,
      generationType: 'image' as const,
      createdAt: new Date(result.createdAt).getTime(),
    }));

    return [...assetItems, ...batchItems]
      .filter((item) => item.mediaPath)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, isCompact ? 36 : 24);
  }, [assetLibrary, batchResults, isCompact]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      {items.length === 0 ? (
        // One way out: Generate makes captures, so it is the action anywhere
        // else. On the Generate tab that would switch to the tab it is on, so
        // the action there is Assets, where existing media can be opened.
        <EmptyState size="compact" title="No captures yet" description="Review captures appear here.">
          {activeTab === 'generate' ? (
            <Button variant="secondary" size="sm" onClick={() => setActiveTab('assets')}>
              Open Assets
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setActiveTab('generate')}>
              Open Generate
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2">
            <p className="mono-label min-w-0 truncate text-text-muted">{items.length} recent</p>
            <ReviewDensityToggle
              density={reviewDensity}
              onChange={setReviewDensity}
            />
          </div>
          <div
            data-testid="gallery-grid"
            className={cn(
              'scroll-shadow-y grid flex-1 auto-rows-min overflow-y-auto p-3',
              isCompact ? 'grid-cols-3 gap-1.5' : 'grid-cols-2 gap-2',
            )}
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Review ${item.label}`}
                aria-pressed={activeViewerItemId === item.id}
                onClick={() => {
                  setActiveViewerItemId(item.id);
                  setCenterView('viewer');
                }}
                className={cn(
                  'min-w-0 overflow-hidden rounded-sm border bg-elevated text-left transition',
                  activeViewerItemId === item.id
                    ? 'border-accent-primary-border ring-1 ring-accent-primary-border'
                    : 'border-border hover:border-border-hover',
                )}
              >
                <div className="aspect-square bg-void">
                  <MediaPreview
                    kind={item.generationType}
                    src={item.mediaPath}
                    poster={item.posterPath}
                    alt={item.label}
                    className="h-full w-full"
                    mediaClassName="h-full w-full object-cover"
                    fallbackClassName="h-full w-full"
                    showPlayBadge={item.generationType === 'video'}
                    posterOnly
                  />
                </div>
                <div className={cn('space-y-1', isCompact ? 'p-2' : 'p-3')}>
                  <p className="truncate text-text-primary" title={item.label}>
                    {item.label}
                  </p>
                  <p className={cn('type-caption', isCompact ? 'line-clamp-1' : 'line-clamp-2')}>
                    {item.prompt}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
