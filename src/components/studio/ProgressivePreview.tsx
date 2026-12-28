import { memo, useState, useCallback, useMemo, useRef } from 'react';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { cancelRunningJob } from '@/features/jobs/appJobWatcher';
import { useAppStore } from '@/store/appStore';
import { ProgressiveStepOverlay } from './ProgressiveStepOverlay';

/** Minimum and maximum zoom levels (multiples) */
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;
/** Zoom step per scroll-notch */
const ZOOM_STEP = 0.25;
/** Opacity transition duration for image appearance (ms) */
const OPACITY_TRANSITION_MS = 150;

/**
 * ProgressivePreview renders a step-by-step preview image during generation.
 *
 * Features:
 * - Displays the newest decoded step frame with a smooth opacity transition
 * - Shows ProgressiveStepOverlay with cancel and step counter
 * - Ctrl+scroll to zoom (0.25x to 8x) with percentage display
 * - A busy LED before the first step; an honest counter-only state when
 *   steps tick without any decoded frames (decoder-less / hosted runs)
 */
export const ProgressivePreview = memo(function ProgressivePreview() {
  const stepImages = useAppStore((s) => s.stepImages);
  const currentStep = useAppStore((s) => s.currentStep);
  const totalSteps = useAppStore((s) => s.totalSteps);
  const clearPreview = useAppStore((s) => s.clearPreview);

  const [zoom, setZoom] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);

  // #33: show the newest decoded frame. The poll-driven counter legitimately
  // runs ahead of the 0.5s-throttled decoder, so an exact-key lookup would
  // blank the image back to the busy state between frames.
  const latestFrame = useMemo(() => {
    let latest: { step: number; image: string } | null = null;
    for (const [step, image] of stepImages) {
      if (!latest || step > latest.step) {
        latest = { step, image };
      }
    }
    return latest;
  }, [stepImages]);

  // --- Zoom handler (Ctrl+scroll) ---
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();

      setZoom((prev) => {
        const delta = e.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP;
        const next = Math.round((prev + delta) * 100) / 100; // avoid float drift
        return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
      });
    },
    [],
  );

  // --- Cancel handler ---
  const handleCancel = useCallback(() => {
    const jobId = useAppStore.getState().previewJobId;
    if (!jobId) {
      clearPreview();
      return;
    }
    // #33: stop the backend job, then tear the preview down. A job that had
    // finished shows its picture, and one that could not be cancelled goes on.
    void cancelRunningJob(jobId).then(({ success, finished }) => {
      if (success && !finished && useAppStore.getState().previewJobId === jobId) clearPreview();
    });
  }, [clearPreview]);

  // --- Zoom percentage label ---
  const zoomPercent = Math.round(zoom * 100);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-canvas"
    >
      {/* Overlay always rendered when generation is active */}
      <ProgressiveStepOverlay
        currentStep={currentStep}
        totalSteps={totalSteps}
        onCancel={handleCancel}
      />

      {latestFrame ? (
        /* ---- Step image ---- */
        <img
          src={latestFrame.image}
          alt={`Generation step ${latestFrame.step}`}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
            transition: `opacity ${OPACITY_TRANSITION_MS}ms ease-out, transform 150ms ease-out`,
          }}
        />
      ) : currentStep >= 2 ? (
        /* ---- Decoder-less / hosted run: honest counter-only state ---- */
        <p className="text-text-body" role="status">
          Rendering. Step preview is not available on this run.
        </p>
      ) : (
        /* ---- Before the first step ---- */
        <BusyIndicator label="Initializing generation" />
      )}

      {/* Zoom percentage badge */}
      {zoom !== 1 && (
        <div
          className="data-mono pointer-events-none absolute bottom-3 left-3 rounded-md bg-surface/80 px-2 py-0.5 tabular-nums text-text-body backdrop-blur-sm"
          aria-hidden="true"
        >
          {zoomPercent}%
        </div>
      )}
    </div>
  );
});
