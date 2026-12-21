import { memo, useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { useAppStore } from '@/store/appStore';
import { selectActiveScene } from '@/store/slices/projectSlice';
import type { CanvasControlLayer, CanvasControlLayerType } from '@/types/project';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

interface CanvasControlLayerRailProps {
  className?: string;
}

const CREATE_OPTIONS: Array<{
  type: CanvasControlLayerType;
  label: string;
  shortLabel: string;
}> = [
  { type: 'controlnet', label: 'Add Control Layer', shortLabel: 'Control' },
  { type: 'reference-image', label: 'Add Reference Layer', shortLabel: 'Reference' },
  { type: 'inpaint-mask', label: 'Add Inpaint Mask', shortLabel: 'Mask' },
];

/** dataTransfer type carrying a dragged control layer id. */
const LAYER_DRAG_TYPE = 'application/x-vision-control-layer';

/** Layer ids with `layerId` moved to `targetIndex` (clamped). */
export function moveLayerId(layerIds: string[], layerId: string, targetIndex: number): string[] {
  const from = layerIds.indexOf(layerId);
  if (from === -1) return layerIds;
  const next = layerIds.filter((id) => id !== layerId);
  const to = Math.max(0, Math.min(next.length, targetIndex));
  next.splice(to, 0, layerId);
  return next;
}

/** A word control on a layer row: the compact control-label recipe. */
const ROW_WORD =
  'mono-label inline-flex h-7 items-center rounded-md px-1.5 text-text-body transition-colors hover:bg-elevated hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-body';

const LAYER_TYPE_LABELS: Record<CanvasControlLayerType, string> = {
  controlnet: 'ControlNet',
  'reference-image': 'Reference',
  'inpaint-mask': 'Inpaint Mask',
};

function LayerRow({
  sceneId,
  layer,
  orderIndex,
  layerCount,
  isActive,
  isDropTarget,
  onMove,
  onDragStartLayer,
  onDragOverLayer,
  onDropLayer,
  onDragEndLayer,
}: {
  sceneId: string;
  layer: CanvasControlLayer;
  orderIndex: number;
  layerCount: number;
  isActive: boolean;
  isDropTarget: boolean;
  onMove: (layerId: string, targetIndex: number) => void;
  onDragStartLayer: (layerId: string) => void;
  onDragOverLayer: (layerId: string) => void;
  onDropLayer: (targetIndex: number) => void;
  onDragEndLayer: () => void;
}) {
  const {
    setActiveCanvasControlLayerId,
    setActiveRegionId,
    updateCanvasControlLayer,
    duplicateCanvasControlLayer,
    deleteCanvasControlLayer,
  } = useAppStore(
    useShallow((state) => ({
      setActiveCanvasControlLayerId: state.setActiveCanvasControlLayerId,
      setActiveRegionId: state.setActiveRegionId,
      updateCanvasControlLayer: state.updateCanvasControlLayer,
      duplicateCanvasControlLayer: state.duplicateCanvasControlLayer,
      deleteCanvasControlLayer: state.deleteCanvasControlLayer,
    })),
  );

  const typeLabel = LAYER_TYPE_LABELS[layer.type];
  const isFirst = orderIndex === 0;
  const isLast = orderIndex === layerCount - 1;

  // Alt+Arrow moves the layer in the stack (plain arrows stay with the list).
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowUp' && !isFirst) {
      event.preventDefault();
      onMove(layer.id, orderIndex - 1);
    } else if (event.key === 'ArrowDown' && !isLast) {
      event.preventDefault();
      onMove(layer.id, orderIndex + 1);
    }
  };

  return (
    <div
      data-layer-id={layer.id}
      draggable
      onDragStart={(event: DragEvent<HTMLDivElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(LAYER_DRAG_TYPE, layer.id);
        onDragStartLayer(layer.id);
      }}
      onDragOver={(event: DragEvent<HTMLDivElement>) => {
        if (!event.dataTransfer.types.includes(LAYER_DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onDragOverLayer(layer.id);
      }}
      onDrop={(event: DragEvent<HTMLDivElement>) => {
        if (!event.dataTransfer.types.includes(LAYER_DRAG_TYPE)) return;
        event.preventDefault();
        onDropLayer(orderIndex);
      }}
      onDragEnd={onDragEndLayer}
      className={cn(
        'cursor-grab rounded-sm border transition active:cursor-grabbing',
        isActive ? 'border-accent-primary-border bg-accent-primary-muted shadow-accent-subtle' : 'border-border bg-surface/75',
        isDropTarget && 'border-t-2 border-t-accent-primary',
      )}
    >
      <button
        type="button"
        data-layer-select={layer.id}
        onClick={() => {
          setActiveRegionId(null);
          setActiveCanvasControlLayerId(sceneId, layer.id);
        }}
        onKeyDown={handleKeyDown}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        className={cn(
          'flex w-full items-start rounded-md px-3 py-2.5 text-left transition-colors',
          isActive ? 'text-text-primary' : 'text-text-body hover:bg-elevated/70 hover:text-text-primary',
        )}
        aria-pressed={isActive}
        aria-label={`Select ${layer.name}`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="data-mono text-text-muted">
              {String(orderIndex + 1).padStart(2, '0')}
            </span>
            <p className="truncate type-caption text-text-primary" title={layer.name}>{layer.name}</p>
          </div>
          <p className="mt-1 mono-label text-text-muted">
            {layer.visible ? typeLabel : `${typeLabel} Hidden`}
          </p>
        </div>
      </button>

      <div className="flex items-center justify-end gap-1 border-t border-border/70 px-2 py-1">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onMove(layer.id, orderIndex - 1);
          }}
          disabled={isFirst}
          className={ROW_WORD}
          aria-label={`Move ${layer.name} up`}
          title="Move up (Alt+Up)"
        >
          Up
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onMove(layer.id, orderIndex + 1);
          }}
          disabled={isLast}
          className={ROW_WORD}
          aria-label={`Move ${layer.name} down`}
          title="Move down (Alt+Down)"
        >
          Down
        </button>
        <span className="mr-auto" aria-hidden="true" />
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            updateCanvasControlLayer(sceneId, layer.id, { visible: !layer.visible });
          }}
          className={ROW_WORD}
          aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`}
          title={layer.visible ? 'Hide layer' : 'Show layer'}
        >
          {layer.visible ? 'Hide' : 'Show'}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setActiveRegionId(null);
            duplicateCanvasControlLayer(sceneId, layer.id);
          }}
          className={ROW_WORD}
          aria-label={`Duplicate ${layer.name}`}
          title="Duplicate layer"
        >
          Duplicate
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            deleteCanvasControlLayer(sceneId, layer.id);
          }}
          className={cn(ROW_WORD, 'hover:bg-status-error-muted hover:text-status-error')}
          aria-label={`Delete ${layer.name}`}
          title="Delete layer"
        >
          Delete
        </button>
      </div>
    </div>
  );
}

export const CanvasControlLayerRail = memo(function CanvasControlLayerRail({
  className,
}: CanvasControlLayerRailProps) {
  const {
    scene,
    createCanvasControlLayer,
    reorderCanvasControlLayers,
    setActiveRegionId,
  } = useAppStore(
    useShallow((state) => ({
      // Resolved in the selector rather than subscribed as `state.projects`.
      // This rail renders inside the Konva canvas subtree, and every project
      // writer rebuilds the `projects` array wholesale, so an array
      // subscription re-rendered the rail on writes to other scenes and other
      // projects. The resolved scene keeps its identity through those writes
      // (see selectActiveScene in projectSlice.ts).
      scene: selectActiveScene(state),
      createCanvasControlLayer: state.createCanvasControlLayer,
      reorderCanvasControlLayers: state.reorderCanvasControlLayers,
      setActiveRegionId: state.setActiveRegionId,
    })),
  );

  const listRef = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // A keyboard move re-orders the DOM; focus follows the moved layer.
  const [refocusId, setRefocusId] = useState<string | null>(null);

  const sceneId = scene?.id ?? null;
  const layers = scene?.canvasControlLayers;

  const moveLayer = useCallback(
    (layerId: string, targetIndex: number, refocus: boolean) => {
      if (!sceneId || !layers) return;
      const ids = layers.map((layer) => layer.id);
      const next = moveLayerId(ids, layerId, targetIndex);
      if (next.every((id, index) => id === ids[index])) return;
      reorderCanvasControlLayers(sceneId, next);
      const name = layers.find((layer) => layer.id === layerId)?.name ?? 'Layer';
      setAnnouncement(`${name} moved to position ${next.indexOf(layerId) + 1} of ${next.length}`);
      if (refocus) setRefocusId(layerId);
    },
    [layers, reorderCanvasControlLayers, sceneId],
  );

  useEffect(() => {
    if (!refocusId) return;
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[data-layer-select]') ?? [];
    Array.from(buttons)
      .find((button) => button.dataset.layerSelect === refocusId)
      ?.focus();
    setRefocusId(null);
  }, [refocusId, layers]);

  const endDrag = useCallback(() => {
    setDraggingId(null);
    setDropTargetId(null);
  }, []);

  if (!scene) {
    return null;
  }

  return (
    <aside
      className={cn(
        'pointer-events-auto flex w-72 max-w-[calc(100vw-2rem)] flex-col raised-panel',
        className,
      )}
      aria-label="Canvas control layers"
      data-testid="canvas-control-layer-rail"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-3">
        <h2 className="type-section">Canvas Control Layers</h2>
        <span className="data-mono rounded-full border border-border px-2 text-text-muted">
          {scene.canvasControlLayers.length}
        </span>
      </div>

      <div className="flex items-center gap-1 border-b border-border px-3 py-2" role="group" aria-label="Add layer">
        <span className="mono-label mr-1 text-text-muted" aria-hidden="true">Add</span>
        {CREATE_OPTIONS.map(({ type, label, shortLabel }) => (
          <Button
            key={type}
            variant="secondary"
            size="xs"
            onClick={() => {
              setActiveRegionId(null);
              createCanvasControlLayer(scene.id, { type });
            }}
            aria-label={label}
            title={label}
          >
            {shortLabel}
          </Button>
        ))}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <div
        ref={listRef}
        className="max-h-[min(28rem,calc(100vh-12rem))] space-y-2 overflow-y-auto px-3 py-3"
      >
        {scene.canvasControlLayers.length === 0 ? (
          <EmptyState
            title="No control layers yet"
            description="Start with a ControlNet guide, a reusable reference image, or an inpaint mask."
            className="h-auto"
          />
        ) : (
          scene.canvasControlLayers.map((layer, index) => (
            <LayerRow
              key={layer.id}
              sceneId={scene.id}
              layer={layer}
              orderIndex={index}
              layerCount={scene.canvasControlLayers.length}
              isActive={scene.activeCanvasControlLayerId === layer.id}
              isDropTarget={draggingId !== null && dropTargetId === layer.id && draggingId !== layer.id}
              onMove={(layerId, targetIndex) => moveLayer(layerId, targetIndex, true)}
              onDragStartLayer={setDraggingId}
              onDragOverLayer={setDropTargetId}
              onDropLayer={(targetIndex) => {
                if (draggingId) moveLayer(draggingId, targetIndex, false);
                endDrag();
              }}
              onDragEndLayer={endDrag}
            />
          ))
        )}
      </div>
    </aside>
  );
});
