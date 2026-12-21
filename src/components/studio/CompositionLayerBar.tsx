import { memo, useCallback, useId } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import type { CompositionLayerState } from '@/types/promptStudio';
import { Button } from '@/components/ui/Button';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';

interface CompositionLayerBarProps {
  /** Callback fired when the Generate button is clicked. */
  onGenerate: () => void;
}

interface CompositionZoomBarProps {
  /** Current zoom level. */
  zoom: number;
  /** Callback fired when zoom changes. */
  onZoomChange: (zoom: number) => void;
  /** Callback to reset the view to default zoom. */
  onResetView: () => void;
}

/**
 * Layer metadata for rendering toggle buttons. ControlNet and Masks are not
 * offered: the preview has no preprocessed map or mask image to show yet, so
 * those toggles switched nothing on screen.
 */
const LAYER_CONFIG: {
  key: keyof CompositionLayerState;
  label: string;
}[] = [
  { key: 'aspectFrame', label: 'Frame' },
  { key: 'reference', label: 'Reference' },
];

const ZOOM_STEP = 0.25;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 8;

/** Compact word button for the preview toolbars. */
const TOOL_BUTTON_CLASS =
  'mono-label h-7 rounded-md px-2 text-text-body transition-colors hover:bg-elevated hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40';

/** One hairline between control groups. */
function GroupDivider() {
  return <div className="h-5 w-px flex-shrink-0 bg-border" aria-hidden="true" />;
}

/**
 * Toolbar at the top of the composition preview: which overlays are drawn,
 * the opacity of the first visible one, and Generate. Zoom lives in its own
 * bar under the canvas (CompositionZoomBar), so this row stays one line in
 * the centre column at a 1200px window.
 */
export const CompositionLayerBar = memo(function CompositionLayerBar({
  onGenerate,
}: CompositionLayerBarProps) {
  const compositionLayers = useAppStore((s) => s.compositionLayers);
  const setCompositionLayerVisibility = useAppStore((s) => s.setCompositionLayerVisibility);
  const setCompositionLayerOpacity = useAppStore((s) => s.setCompositionLayerOpacity);
  const opacityId = useId();

  // The opacity control drives the first visible layer.
  const firstVisibleLayer =
    LAYER_CONFIG.find((cfg) => compositionLayers[cfg.key].visible) ?? null;

  const handleOpacityChange = useCallback(
    (value: number) => {
      if (firstVisibleLayer) {
        setCompositionLayerOpacity(firstVisibleLayer.key, value / 100);
      }
    },
    [firstVisibleLayer, setCompositionLayerOpacity],
  );

  const opacityValue = firstVisibleLayer
    ? Math.round(compositionLayers[firstVisibleLayer.key].opacity * 100)
    : 100;

  return (
    <div className="raised-panel relative flex max-w-full items-center gap-3 px-2 py-1.5">
      {/* Layer toggles */}
      <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Preview layers">
        {LAYER_CONFIG.map(({ key, label }) => {
          const isVisible = compositionLayers[key].visible;

          return (
            <button
              key={key}
              type="button"
              onClick={() => setCompositionLayerVisibility(key, !isVisible)}
              className={segmentClass(isVisible)}
              aria-label={`${isVisible ? 'Hide' : 'Show'} ${label} layer`}
              aria-pressed={isVisible}
              title={`${isVisible ? 'Hide' : 'Show'} ${label}`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <GroupDivider />

      {/* Opacity of the first visible layer: label, slider and value on one
          line, so the label belongs to the control instead of floating above. */}
      {firstVisibleLayer ? (
        <div className="flex items-center gap-2">
          <label htmlFor={opacityId} className="mono-label whitespace-nowrap text-text-muted">
            Opacity
          </label>
          <input
            id={opacityId}
            type="range"
            min={0}
            max={100}
            step={1}
            value={opacityValue}
            onChange={(event) => handleOpacityChange(Number(event.target.value))}
            aria-label={`${firstVisibleLayer.label} opacity`}
            className="w-20"
          />
          <span className="data-mono w-9 text-right tabular-nums text-text-body" aria-hidden="true">
            {opacityValue}%
          </span>
        </div>
      ) : (
        <span className="type-caption whitespace-nowrap">Show a layer to set its opacity</span>
      )}

      <GroupDivider />

      <Button variant="primary" size="xs" onClick={onGenerate}>
        Generate
      </Button>
    </div>
  );
});

/**
 * View controls under the composition canvas: zoom out, the zoom readout,
 * zoom in, Reset (back to the default view) and Fit (the whole frame at 100%).
 */
export const CompositionZoomBar = memo(function CompositionZoomBar({
  zoom,
  onZoomChange,
  onResetView,
}: CompositionZoomBarProps) {
  const handleZoomIn = useCallback(() => {
    onZoomChange(Math.min(zoom + ZOOM_STEP, ZOOM_MAX));
  }, [zoom, onZoomChange]);

  const handleZoomOut = useCallback(() => {
    onZoomChange(Math.max(zoom - ZOOM_STEP, ZOOM_MIN));
  }, [zoom, onZoomChange]);

  const handleZoom1x = useCallback(() => {
    onZoomChange(1);
  }, [onZoomChange]);

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Zoom">
      <button
        type="button"
        onClick={handleZoomOut}
        className={TOOL_BUTTON_CLASS}
        disabled={zoom <= ZOOM_MIN}
        aria-label="Zoom out"
        title="Zoom out"
      >
        Out
      </button>

      <span className={cn('data-mono w-12 text-center tabular-nums text-text-body')} aria-live="polite">
        {Math.round(zoom * 100)}%
      </span>

      <button
        type="button"
        onClick={handleZoomIn}
        className={TOOL_BUTTON_CLASS}
        disabled={zoom >= ZOOM_MAX}
        aria-label="Zoom in"
        title="Zoom in"
      >
        In
      </button>

      <GroupDivider />

      <button
        type="button"
        onClick={onResetView}
        className={TOOL_BUTTON_CLASS}
        aria-label="Reset view"
        title="Reset view"
      >
        Reset
      </button>

      <button
        type="button"
        onClick={handleZoom1x}
        className={TOOL_BUTTON_CLASS}
        aria-label="Zoom to 100%"
        title="Zoom to 100%"
      >
        Fit
      </button>
    </div>
  );
});
