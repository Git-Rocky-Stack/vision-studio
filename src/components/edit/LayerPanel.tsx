import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { ImageWithFallback } from '@/components/ui/ImageWithFallback';
import { Button } from '@/components/ui/Button';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Layer } from '@/types/editor';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFocusWhen } from '@/hooks/useFocusWhen';
import { fieldClass } from '@/components/ui/field';

const BLEND_MODES = [
  'Normal',
  'Multiply',
  'Screen',
  'Overlay',
  'Soft Light',
  'Hard Light',
  'Difference',
];

/* --- Sortable Layer Row -------------------------------- */

/** How the Move handle reorders, read to screen readers as its description. */
const LAYER_REORDER_INSTRUCTIONS = 'Press Arrow Up or Arrow Down to move the layer, or drag it with a pointer.';

/** A word control on a layer row: the compact control-label recipe. */
const ROW_WORD =
  'mono-label inline-flex h-7 flex-shrink-0 items-center rounded-md px-1.5 transition hover:bg-elevated hover:text-text-primary disabled:opacity-40';

function SortableLayerRow({
  layer,
  isSelected,
  onSelect,
  onToggleVisibility,
  onToggleLock,
  onOpacityChange: _onOpacityChange,
  onBlendModeChange,
  onRename,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  onNavigate,
}: {
  layer: Layer;
  isSelected: boolean;
  onSelect: () => void;
  /** Move selection/focus to a neighbouring row (arrow keys, Home / End). */
  onNavigate: (direction: 'previous' | 'next' | 'first' | 'last') => void;
  onToggleVisibility: () => void;
  onToggleLock: () => void;
  onOpacityChange: (opacity: number) => void;
  onBlendModeChange: (mode: string) => void;
  onRename: (name: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(layer.name);
  const selectButtonRef = useRef<HTMLButtonElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  // Rename replaces the name button: focus follows into the field.
  useFocusWhen(renameInputRef, isEditing);
  const restoreFocusRef = useRef(false);
  // Escape cancels; the blur that follows the input unmounting must not save.
  const cancelledRef = useRef(false);

  // After a rename ends, focus returns to the row it was started from.
  useEffect(() => {
    if (!isEditing && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      selectButtonRef.current?.focus();
    }
  }, [isEditing]);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: layer.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const startRename = () => {
    cancelledRef.current = false;
    setIsEditing(true);
    setEditName(layer.name);
  };

  const handleNameSubmit = () => {
    if (!isEditing || cancelledRef.current) return;
    restoreFocusRef.current = true;
    setIsEditing(false);
    if (editName.trim()) {
      onRename(editName.trim());
    }
  };

  const cancelRename = () => {
    cancelledRef.current = true;
    restoreFocusRef.current = true;
    setEditName(layer.name);
    setIsEditing(false);
  };

  const handleSelectKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const navigation: Record<string, 'previous' | 'next' | 'first' | 'last'> = {
      ArrowUp: 'previous',
      ArrowDown: 'next',
      Home: 'first',
      End: 'last',
    };
    if (event.key === 'F2') {
      event.preventDefault();
      startRename();
      return;
    }
    const direction = navigation[event.key];
    if (direction && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      onNavigate(direction);
    }
  };

  const handleReorderKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowUp' && canMoveUp) {
      event.preventDefault();
      event.stopPropagation();
      onMoveUp();
    }

    if (event.key === 'ArrowDown' && canMoveDown) {
      event.preventDefault();
      event.stopPropagation();
      onMoveDown();
    }
  };

  return (
    // The row is a larger pointer target for the name button, which is the
    // keyboard path to selection; presentation keeps it out of the a11y tree.
    <div
      ref={setNodeRef}
      role="presentation"
      style={style}
      onClick={onSelect}
      className={cn(
        'group flex items-center gap-1 px-2 py-1.5 rounded-md transition',
        isDragging && 'opacity-50 z-50',
        isSelected
          ? 'bg-accent-primary-muted border-l-2 border-accent-primary'
          : 'hover:bg-elevated/50 border-l-2 border-transparent'
      )}
    >
      {/* Drag handle */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        onKeyDown={handleReorderKeyDown}
        aria-label={`Reorder ${layer.name}`}
        aria-keyshortcuts="ArrowUp ArrowDown"
        className={cn(ROW_WORD, 'cursor-grab text-text-muted active:cursor-grabbing')}
      >
        Move
      </button>

      {/* Visibility */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggleVisibility(); }}
        aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
        aria-pressed={!layer.visible}
        className={cn(ROW_WORD, layer.visible ? 'text-text-muted' : 'text-text-primary')}
      >
        {layer.visible ? 'Hide' : 'Show'}
      </button>

      {/* Thumbnail */}
      <div className="w-7 h-7 rounded bg-surface border border-border flex-shrink-0 overflow-hidden">
        {typeof layer.data?.thumbnail === 'string' && layer.data.thumbnail ? (
          <ImageWithFallback
            src={layer.data.thumbnail}
            alt={layer.name}
            className="w-full h-full object-cover"
            fallbackClassName="w-full h-full"
          />
        ) : (
          // Text and shape layers have no raster to preview; their names say what they are.
          <div className="w-full h-full bg-gradient-to-br from-elevated to-surface" />
        )}
      </div>

      {/* Name + details */}
      <div className="flex-1 min-w-0">
        {isEditing ? (
          <input
            value={editName}
            aria-label={`Rename ${layer.name}`}
            onChange={(e) => setEditName(e.target.value)}
            onBlur={handleNameSubmit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleNameSubmit();
              } else if (e.key === 'Escape') {
                // The rename owns this Escape; nothing behind it should see it.
                e.preventDefault();
                e.stopPropagation();
                cancelRename();
              }
            }}
            ref={renameInputRef}
            className="w-full bg-surface border border-accent-primary rounded px-1 py-0.5 type-caption text-text-primary"
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <button
            ref={selectButtonRef}
            type="button"
            data-layer-select={layer.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            onDoubleClick={startRename}
            onKeyDown={handleSelectKeyDown}
            aria-pressed={isSelected}
            aria-label={`Select ${layer.name}`}
            aria-keyshortcuts="ArrowUp ArrowDown Home End F2"
            title={`${layer.name}. Double-click or press F2 to rename`}
            className="block w-full truncate rounded-sm text-left type-caption text-text-primary"
          >
            {layer.name}
          </button>
        )}
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="data-mono text-text-muted">
            {Math.round(layer.opacity * 100)}%
          </span>
          <select
            aria-label={`Blend mode for ${layer.name}`}
            value={layer.blendMode || 'Normal'}
            onChange={(e) => { e.stopPropagation(); onBlendModeChange(e.target.value); }}
            onClick={(e) => e.stopPropagation()}
            className={fieldClass('compact', 'min-w-0')}
          >
            {BLEND_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Rename */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); startRename(); }}
        aria-label={`Rename ${layer.name}`}
        title="Rename (F2)"
        disabled={isEditing}
        className={cn(
          ROW_WORD,
          'text-text-muted',
          // Shown on the selected row, on hover and on focus: F2 and
          // double-click rename too, so the word need not crowd every row.
          !isSelected && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
        )}
      >
        Rename
      </button>

      {/* Lock */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggleLock(); }}
        aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
        aria-pressed={layer.locked}
        className={cn(ROW_WORD, layer.locked ? 'text-status-warning' : 'text-text-muted')}
      >
        {layer.locked ? 'Unlock' : 'Lock'}
      </button>
    </div>
  );
}

/* --- Layer Panel --------------------------------------- */

export function LayerPanel() {
  const {
    editLayers,
    selectedLayerId,
    setSelectedLayerId,
    addEditLayer,
    updateEditLayer,
    removeEditLayer,
    reorderEditLayers,
  } = useAppStore(
    useShallow((s) => ({
      editLayers: s.editLayers,
      // #32: selection is shared with EditCanvas and TextControls.
      selectedLayerId: s.selectedEditLayerId,
      setSelectedLayerId: s.setSelectedEditLayerId,
      addEditLayer: s.addEditLayer,
      updateEditLayer: s.updateEditLayer,
      removeEditLayer: s.removeEditLayer,
      reorderEditLayers: s.reorderEditLayers,
    }))
  );

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // Arrow-key selection moves focus with it; applied once the row re-renders.
  const [focusLayerId, setFocusLayerId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusLayerId) return;
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[data-layer-select]') ?? [];
    Array.from(buttons)
      .find((button) => button.dataset.layerSelect === focusLayerId)
      ?.focus();
    setFocusLayerId(null);
  }, [focusLayerId]);

  const handleNavigate = (fromIndex: number, direction: 'previous' | 'next' | 'first' | 'last') => {
    if (editLayers.length === 0) return;
    const target =
      direction === 'first'
        ? 0
        : direction === 'last'
          ? editLayers.length - 1
          : Math.max(0, Math.min(editLayers.length - 1, fromIndex + (direction === 'next' ? 1 : -1)));
    const layer = editLayers[target];
    setSelectedLayerId(layer.id);
    setFocusLayerId(layer.id);
  };

  // Pointer drags only. The keyboard moves a layer one step per Arrow Up /
  // Down on its Move handle (handleReorderKeyDown), which replaces dnd-kit's
  // keyboard listener, so a KeyboardSensor here could never start a drag.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = editLayers.findIndex((l) => l.id === active.id);
    const newIndex = editLayers.findIndex((l) => l.id === over.id);
    const reordered = arrayMove(editLayers, oldIndex, newIndex);
    reorderEditLayers(reordered.map((l) => l.id));
  };

  const handleMoveLayer = (layerId: string, offset: -1 | 1) => {
    const oldIndex = editLayers.findIndex((layer) => layer.id === layerId);
    const newIndex = oldIndex + offset;
    if (oldIndex < 0 || newIndex < 0 || newIndex >= editLayers.length) return;

    const reordered = arrayMove(editLayers, oldIndex, newIndex);
    reorderEditLayers(reordered.map((layer) => layer.id));
  };

  const handleAddLayer = () => {
    addEditLayer({
      id: crypto.randomUUID(),
      name: `Layer ${editLayers.length + 1}`,
      type: 'image',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'Normal',
      data: {},
    });
  };

  const handleDuplicateLayer = () => {
    if (!selectedLayerId) return;
    const source = editLayers.find((l) => l.id === selectedLayerId);
    if (!source) return;
    addEditLayer({
      ...source,
      id: crypto.randomUUID(),
      name: `${source.name} copy`,
      data: { ...source.data },
    });
  };

  const handleDeleteLayer = () => {
    if (!selectedLayerId) return;
    setShowDeleteConfirm(true);
  };

  const confirmDeleteLayer = () => {
    if (!selectedLayerId) return;
    // removeEditLayer clears the shared selection for the removed layer (#32).
    removeEditLayer(selectedLayerId);
    setShowDeleteConfirm(false);
  };

  const selectedLayer = editLayers.find((l) => l.id === selectedLayerId);

  return (
    <div className="border-t border-border">
      {/* Header. The dock stripe above already says LAYERS, so the row
          carries the count and the three layer actions. */}
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="mono-label text-text-muted">
          {editLayers.length} {editLayers.length === 1 ? 'layer' : 'layers'}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={handleAddLayer}
            aria-label="New layer"
            title="New layer"
          >
            New
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleDuplicateLayer}
            disabled={!selectedLayerId}
            aria-label="Duplicate layer"
            title={selectedLayerId ? 'Duplicate layer' : 'Select a layer to duplicate it'}
          >
            Duplicate
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleDeleteLayer}
            disabled={!selectedLayerId}
            className="hover:bg-status-error-muted hover:text-status-error"
            aria-label={`Remove layer ${editLayers.find((l) => l.id === selectedLayerId)?.name ?? ''}`}
            title={selectedLayerId ? 'Remove layer' : 'Select a layer to remove it'}
          >
            Remove
          </Button>
        </div>
      </div>

      {/* Layer List */}
      <div
        ref={listRef}
        role="group"
        aria-label="Layer list"
        className="max-h-[200px] overflow-y-auto px-1 pb-2 scrollbar-hide"
      >
        {editLayers.length === 0 ? (
          <EmptyState
            size="compact"
            className="h-auto"
            title="No layers"
            description="Add a layer, or load an image to start."
          />
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            // The handle's description: dnd-kit's default tells screen readers
            // to pick the item up with Space, which this list does not do.
            accessibility={{ screenReaderInstructions: { draggable: LAYER_REORDER_INSTRUCTIONS } }}
          >
            <SortableContext
              items={editLayers.map((l) => l.id)}
              strategy={verticalListSortingStrategy}
            >
              {editLayers.map((layer, index) => (
                <SortableLayerRow
                  key={layer.id}
                  layer={layer}
                  isSelected={selectedLayerId === layer.id}
                  onSelect={() => setSelectedLayerId(layer.id)}
                  onNavigate={(direction) => handleNavigate(index, direction)}
                  onMoveUp={() => handleMoveLayer(layer.id, -1)}
                  onMoveDown={() => handleMoveLayer(layer.id, 1)}
                  canMoveUp={index > 0}
                  canMoveDown={index < editLayers.length - 1}
                  onToggleVisibility={() =>
                    updateEditLayer(layer.id, { visible: !layer.visible })
                  }
                  onToggleLock={() =>
                    updateEditLayer(layer.id, { locked: !layer.locked })
                  }
                  onOpacityChange={(opacity) =>
                    updateEditLayer(layer.id, { opacity })
                  }
                  onBlendModeChange={(blendMode) =>
                    updateEditLayer(layer.id, { blendMode })
                  }
                  onRename={(name) =>
                    updateEditLayer(layer.id, { name })
                  }
                />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Delete Layer"
        message={`Are you sure you want to delete "${selectedLayer?.name ?? 'this layer'}"?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDeleteLayer}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}
