import { memo, useState } from 'react';
import { cn } from '@/utils/cn';
import { motion } from 'framer-motion';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Led } from '@/components/hardware';
import type { ElementType, Scene, SceneStatus } from '@/types/project';

interface SceneElementChip {
  id: string;
  name: string;
  type: ElementType;
  color: string;
  sceneCount: number;
}

/**
 * Every callback takes the scene id, so a list can hand the same stable
 * function to every card and the memoised card only re-renders when its own
 * scene, selection or move bounds change.
 */
interface SceneCardProps {
  scene: Scene;
  linkedElements?: readonly SceneElementChip[];
  isSelected: boolean;
  onClick: (sceneId: string) => void;
  onDelete?: (sceneId: string) => void;
  onDuplicate?: (sceneId: string) => void;
  onSendToTimeline?: (sceneId: string) => void;
  onMoveUp?: (sceneId: string) => void;
  onMoveDown?: (sceneId: string) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

const NO_LINKED_ELEMENTS: readonly SceneElementChip[] = [];

/** Status reads as an LED and a word; a draft's LED is unlit. */
const STATUS_CONFIG: Record<SceneStatus, { label: string; led: string; pulse?: boolean }> = {
  draft: { label: 'draft', led: 'var(--color-text-muted)' },
  queued: { label: 'queued', led: 'cue' },
  generating: { label: 'generating', led: 'cue', pulse: true },
  complete: { label: 'complete', led: 'play' },
  error: { label: 'error', led: 'rec' },
};

/** A compact word button for the card's action row. */
const ACTION_CLASS = cn(
  'mono-label flex h-7 items-center rounded-md border border-border bg-elevated/90 px-2 backdrop-blur-sm',
  'text-text-body transition duration-150 hover:bg-surface hover:text-text-primary',
  'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-elevated/90 disabled:hover:text-text-body',
);

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function elementTypeClass(type: ElementType) {
  switch (type) {
    case 'character':
      return 'border-status-success/30 bg-status-success-muted/40 text-status-success';
    case 'location':
      return 'border-accent-primary/30 bg-accent-primary-muted/30 text-accent-primary';
    case 'style':
      return 'border-status-warning-border bg-status-warning-muted text-status-warning';
    case 'object':
    default:
      return 'border-border bg-surface text-text-body';
  }
}

export const SceneCard = memo(function SceneCard({
  scene,
  linkedElements = NO_LINKED_ELEMENTS,
  isSelected,
  onClick,
  onDelete,
  onDuplicate,
  onSendToTimeline,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
}: SceneCardProps) {
  const [isHovered, setIsHovered] = useState(false);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: scene.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const sceneNumber = String(scene.orderIndex + 1).padStart(2, '0');
  const status = STATUS_CONFIG[scene.status];
  const visibleElements = linkedElements.slice(0, 3);
  const hiddenElementCount = Math.max(0, linkedElements.length - visibleElements.length);
  const shotBeatCount = scene.shotBeats?.length ?? 0;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick(scene.id);
    }
  };

  const showControls = isHovered || isSelected || isDragging;

  return (
    // Hover is tracked on the wrapper, not the card: the handle and the action
    // row sit over the card as siblings, so pointing at them must not count as
    // leaving it.
    <div
      ref={setNodeRef}
      style={style}
      className="relative"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Drag handle: a word on the thumbnail's lower edge. */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder scene"
        className={cn(
          'mono-label absolute left-4 top-12 z-20 flex h-6 items-center rounded-md bg-void/80 px-1.5',
          'text-text-body hover:text-text-primary transition-opacity duration-150',
          'opacity-0 focus-visible:opacity-100',
          showControls && 'opacity-100',
          'cursor-grab active:cursor-grabbing'
        )}
      >
        Move
      </button>

      <motion.article
        data-testid="scene-card"
        aria-label={`Scene ${sceneNumber}: ${scene.name}, ${scene.status}`}
        aria-pressed={isSelected}
        onClick={() => onClick(scene.id)}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsHovered(true)}
        onBlur={() => setIsHovered(false)}
        tabIndex={0}
        role="button"
        layout
        initial={false}
        animate={{
          scale: isSelected ? 1.02 : 1,
          opacity: 1,
        }}
        transition={{ duration: 0.15 }}
        className={cn(
          'group flex gap-3 p-3 rounded-md border cursor-pointer select-none',
          'transition duration-200 min-h-[88px]',
          'bg-elevated border-border hover:border-accent-primary/40',
          // The selected card reserves a row at the bottom for its action buttons,
          // so they sit under the status line instead of on top of it.
          isSelected && 'ring-2 ring-accent-primary bg-accent-primary-muted/10 border-accent-primary/60 shadow-accent-subtle pb-11'
        )}
      >
        {/* Thumbnail */}
        <div className="relative w-24 h-16 rounded-md overflow-hidden flex-shrink-0 bg-void border border-border">
          {scene.thumbnail ? (
            <img
              src={scene.thumbnail}
              alt="Scene thumbnail"
              className="w-full h-full object-cover"
            />
          ) : (
            <div
              data-testid="scene-card-placeholder"
              className="w-full h-full flex items-center justify-center"
            >
              <span className="mono-label text-text-muted">No frame</span>
            </div>
          )}

          {/* Scene number badge */}
          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-void/80 data-mono text-text-primary">
            {sceneNumber}
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="type-section truncate leading-tight" title={scene.name}>
              {scene.name}
            </h3>
          </div>

          {visibleElements.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {visibleElements.map((element) => (
                <span
                  key={element.id}
                  title={element.name}
                  className={cn(
                    'mono-label inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5',
                    elementTypeClass(element.type),
                  )}
                >
                  {/* The element's own colour swatch: data, not an icon. */}
                  <span
                    className="h-2 w-2 flex-shrink-0 rounded-full"
                    style={{ backgroundColor: element.color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 truncate">{element.name}</span>
                  {element.sceneCount > 1 ? (
                    <span className="flex-shrink-0 text-text-muted">{element.sceneCount} scenes</span>
                  ) : null}
                </span>
              ))}
              {hiddenElementCount > 0 ? (
                <span className="mono-label inline-flex items-center rounded-full border border-border px-2 py-0.5 text-text-muted">
                  {hiddenElementCount} more
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 mt-1">
            {/* Status badge */}
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Led color={status.led} pulse={status.pulse} />
                <span className="mono-label text-text-body">{status.label}</span>
              </span>
              {shotBeatCount > 0 ? (
                <span className="mono-label text-text-muted">
                  {shotBeatCount} beat{shotBeatCount !== 1 ? 's' : ''}
                </span>
              ) : null}
            </div>

            {/* Duration */}
            <span className="data-mono text-text-muted">
              {formatDuration(scene.metadata.duration)}
            </span>
          </div>
        </div>
      </motion.article>

      {/* Action row: reorder, send, duplicate, delete, as words. */}
      <div className={cn(
        // Bottom-right, over the meta line: five actions do not fit beside the
        // title in a 300px rail, and at the top they covered the scene name.
        'absolute bottom-2 right-2 z-10 flex items-center gap-1',
        'transition-opacity duration-150',
        'opacity-0 pointer-events-none focus-within:opacity-100 focus-within:pointer-events-auto',
        (isHovered || isSelected) && 'opacity-100 pointer-events-auto'
      )}>
        {onMoveUp && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMoveUp(scene.id);
            }}
            disabled={!canMoveUp}
            aria-label="Move scene up"
            className={ACTION_CLASS}
          >
            Up
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMoveDown(scene.id);
            }}
            disabled={!canMoveDown}
            aria-label="Move scene down"
            className={ACTION_CLASS}
          >
            Down
          </button>
        )}
        {onSendToTimeline && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSendToTimeline(scene.id);
            }}
            aria-label="Send scene to timeline"
            className={ACTION_CLASS}
          >
            Timeline
          </button>
        )}
        {onDuplicate && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(scene.id);
            }}
            aria-label="Duplicate scene"
            className={ACTION_CLASS}
          >
            Copy
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(scene.id);
            }}
            aria-label="Delete scene"
            className={cn(ACTION_CLASS, 'hover:bg-status-error-muted hover:text-status-error')}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
});
