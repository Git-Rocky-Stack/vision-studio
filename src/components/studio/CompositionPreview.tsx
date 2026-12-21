import { useState, useRef, useEffect, useCallback, memo } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { CompositionLayerBar, CompositionZoomBar } from '@/components/studio/CompositionLayerBar';
import { AspectRatioFrame } from '@/components/studio/AspectRatioFrame';
import { ReferenceOverlay } from '@/components/studio/ReferenceOverlay';
import { ProgressivePreview } from '@/components/studio/ProgressivePreview';
import { Led } from '@/components/hardware';
import { Button } from '@/components/ui/Button';
import { MediaPreview, isLikelyVideoPath } from '@/components/ui/MediaPreview';
import { extractFrameToEdit } from '@/features/media/frameExtraction';
import { runStudioGeneration } from '@/features/studio/runStudioGeneration';
import { useStepImageSubscription } from '@/features/studio/useStepImageSubscription';

/** Default zoom level for the composition canvas. */
const DEFAULT_ZOOM = 1;

/**
 * Composition Preview panel that renders a layered visualization of the
 * reference image and the aspect-ratio frame. (ControlNet and region-mask
 * overlays were planned but have no renderer data - no preprocessed map or
 * rasterised mask exists for this preview - so they are not drawn.)
 * When a generation is in progress (isPreviewActive), renders the
 * ProgressivePreview component instead.
 */
export const CompositionPreview = memo(function CompositionPreview() {
  const compositionLayers = useAppStore((s) => s.compositionLayers);
  const isPreviewActive = useAppStore((s) => s.isPreviewActive);
  const currentImage = useAppStore((s) => s.currentImage);
  const currentImageAssetPath = useAppStore((s) => s.currentImageAssetPath);
  const previewError = useAppStore((s) => s.previewError);
  const setPreviewError = useAppStore((s) => s.setPreviewError);
  // The frame shows the ratio the next generation will actually use.
  const frameRatio = useAppStore((s) =>
    s.aspectRatio === 'custom' ? `${s.customWidth}:${s.customHeight}` : s.aspectRatio,
  );

  // #33: receive decoded step frames for the tracked run.
  useStepImageSubscription();

  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [isExtractingFrame, setIsExtractingFrame] = useState(false);
  const [frameStatus, setFrameStatus] = useState<string | null>(null);
  const videoPreviewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFrameStatus(null);
    setIsExtractingFrame(false);
  }, [currentImage, currentImageAssetPath]);

  const handleZoomChange = useCallback((newZoom: number) => {
    setZoom(newZoom);
  }, []);

  const handleResetView = useCallback(() => {
    setZoom(DEFAULT_ZOOM);
  }, []);

  const handleGenerate = useCallback(() => {
    // #33: submit the Studio prompt config as a real job; the feature
    // function owns validation, the preview lifecycle, and error surfacing.
    void runStudioGeneration();
  }, []);
  const hasReferenceImage = Boolean(currentImage || currentImageAssetPath);
  const isVideoSource = isLikelyVideoPath(currentImageAssetPath ?? currentImage);
  const handleExtractFrame = useCallback(async () => {
    const sourcePath = currentImageAssetPath ?? currentImage;
    if (!sourcePath) {
      setFrameStatus('No managed video source is loaded.');
      return;
    }

    const previewVideo = videoPreviewRef.current?.querySelector('video');
    const timeMs =
      previewVideo && Number.isFinite(previewVideo.currentTime) && previewVideo.currentTime > 0
        ? Math.round(previewVideo.currentTime * 1000)
        : 0;

    setIsExtractingFrame(true);
    setFrameStatus(null);

    try {
      const extracted = await extractFrameToEdit({
        sourcePath,
        timeMs,
      });
      setFrameStatus(`Frame extracted at ${(extracted.timeMs / 1000).toFixed(1)}s and opened in Canvas.`);
    } catch (error) {
      setFrameStatus(error instanceof Error ? error.message : 'Video frame extraction failed.');
    } finally {
      setIsExtractingFrame(false);
    }
  }, [currentImage, currentImageAssetPath]);

  // When preview is active (generation in progress), show the progressive preview
  if (isPreviewActive) {
    return (
      <div className={cn('flex h-full w-full items-center justify-center bg-void')}>
        <ProgressivePreview />
      </div>
    );
  }

  return (
    <div className={cn('flex h-full w-full flex-col overflow-hidden bg-void')}>
      {/* Layer bar */}
      <div className="flex items-center justify-center px-3 pt-2">
        <CompositionLayerBar onGenerate={handleGenerate} />
      </div>

      {/* #33: last run failure - dismissible, survives preview teardown */}
      {previewError ? (
        <div
          role="alert"
          data-testid="studio-preview-error"
          className="mx-3 mt-2 flex items-center gap-2 rounded-sm border border-status-error-border bg-status-error-muted px-3 py-2"
        >
          <Led color="rec" className="shrink-0" />
          <p className="flex-1 type-caption text-status-error">{previewError}</p>
          <button
            type="button"
            aria-label="Dismiss generation error"
            onClick={() => setPreviewError(null)}
            className="mono-label h-7 shrink-0 rounded-md px-2 text-status-error transition-colors hover:bg-elevated hover:text-text-primary"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Composition canvas area */}
      <div className={cn('relative flex-1 overflow-auto')}>
        <div
          className={cn(
            'flex h-full w-full items-center justify-center p-4',
          )}
        >
          {hasReferenceImage && !isVideoSource ? (
            <div
              className={cn('relative overflow-hidden rounded-sm')}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            >
              {/* Base reference image */}
              <img
                src={currentImage!}
                alt="Composition reference"
                className={cn('max-h-[calc(100vh-12rem)] max-w-full object-contain')}
                draggable={false}
              />

              {/* Layer overlays */}
              <ReferenceOverlay
                imageUrl={currentImage}
                layers={compositionLayers.reference}
              />
              {/* ControlNet and region-mask overlays are not rendered: no
                  preprocessed map or mask image exists for this preview yet,
                  and their layer toggles are hidden until one does. */}
              <AspectRatioFrame
                ratio={frameRatio}
                visible={compositionLayers.aspectFrame.visible}
                opacity={compositionLayers.aspectFrame.opacity}
              />
            </div>
          ) : hasReferenceImage && isVideoSource ? (
            <div className="flex w-full max-w-2xl flex-col items-center gap-4 text-center">
              <div
                ref={(node) => {
                  videoPreviewRef.current = node;
                }}
                className="aspect-video w-full overflow-hidden rounded-sm border border-border bg-void"
              >
                <MediaPreview
                  kind="video"
                  src={currentImageAssetPath ?? currentImage}
                  poster={currentImage}
                  alt="Composition video source"
                  className="h-full w-full"
                  mediaClassName="h-full w-full object-contain"
                  fallbackClassName="h-full w-full"
                  showPlayBadge
                />
              </div>
              <div className="space-y-1">
                <p className="type-section">Video source loaded</p>
                <p className="type-caption">
                  Overlays apply to stills. Extract a frame to continue in Canvas and reuse it as a reference.
                </p>
                {frameStatus ? <p className="type-caption text-text-body">{frameStatus}</p> : null}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleExtractFrame()}
                isLoading={isExtractingFrame}
                loadingLabel="Extracting"
              >
                Extract frame to Edit
              </Button>
            </div>
          ) : (
            <p className="type-caption max-w-[42ch] text-center">
              Drop a reference image or start generating
            </p>
          )}
        </div>
      </div>

      {/* View controls */}
      <div className="flex items-center justify-center border-t border-border px-3 py-1.5">
        <CompositionZoomBar zoom={zoom} onZoomChange={handleZoomChange} onResetView={handleResetView} />
      </div>
    </div>
  );
});
