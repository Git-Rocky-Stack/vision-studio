import { useState, useCallback, useRef } from 'react';
import { useFocusWhen } from '@/hooks/useFocusWhen';
import { cn } from '@/utils/cn';
import { Slider } from '@/components/ui/Slider';
import type { LoRAConfig } from '@/types/generation';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { selectInstalledLoras, isLoraCompatible } from '@/store/slices/modelsSlice';
import type { ModelRecord } from '@/types/model';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/Button';
import { motion, AnimatePresence } from 'framer-motion';

// Identity dots for stacked LoRAs: chrome, then the LED and capability hues.
// The violet, light-blue and slate feature colours this used were off-palette.
const LORA_COLORS = [
  'var(--color-feature-01)',
  'var(--color-led-jog)',
  'var(--color-feature-03)',
  'var(--color-feature-04)',
  'var(--color-feature-05)',
  'var(--color-feature-06)',
  'var(--color-led-cue)',
  'var(--color-cap-cloud)',
];

interface LoRAMixerProps {
  configs: LoRAConfig[];
  onChange: (configs: LoRAConfig[]) => void;
  /** base_architecture of the currently selected checkpoint/video model. */
  baseArchitecture: string | null;
  onInsertTrigger: (triggerWord: string) => void;
  /** When set, the mixer renders a disabled note instead of the picker. */
  disabledReason?: string | null;
}

function SortableLoRACard({
  config,
  onWeightChange,
  onRemove,
  onInsertTrigger,
}: {
  config: LoRAConfig;
  onWeightChange: (weight: number) => void;
  onRemove: () => void;
  onInsertTrigger: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: config.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  // A row in the mixer's well, not a card of its own: hairlines separate the
  // stacked LoRAs so the section never holds a card inside a card.
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'relative flex items-start gap-2 border-t border-border pt-2 first:border-t-0 first:pt-0',
        isDragging && 'z-10 bg-elevated shadow-overlay'
      )}
    >
      {/* Identity colour: the same hue marks this LoRA wherever it is listed. */}
      <div
        className="mt-1 h-8 w-1 flex-shrink-0 rounded-full"
        style={{ backgroundColor: config.color }}
        aria-hidden="true"
      />

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate font-medium text-text-primary" title={config.name}>
            {config.name}
          </span>
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label="Drag to reorder"
            className="mono-label h-7 flex-shrink-0 cursor-grab rounded-md px-1.5 text-text-muted transition hover:bg-elevated hover:text-text-primary active:cursor-grabbing"
          >
            Move
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${config.name}`}
            className="mono-label h-7 flex-shrink-0 rounded-md px-1.5 text-text-muted transition hover:bg-status-error-muted hover:text-status-error"
          >
            Remove
          </button>
        </div>
        <Slider
          label="Weight"
          value={config.weight}
          min={0}
          max={2}
          step={0.05}
          onChange={onWeightChange}
        />
        {config.triggerWord && (
          <button
            type="button"
            onClick={onInsertTrigger}
            aria-label={`Insert trigger ${config.triggerWord}`}
            className="mt-2 inline-flex h-7 max-w-full items-center gap-2 rounded-md px-1.5 text-text-muted transition hover:bg-elevated hover:text-text-primary"
          >
            <span className="mono-label">Insert</span>
            <span className="truncate data-mono">{config.triggerWord}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function LoRAMixer({
  configs,
  onChange,
  baseArchitecture,
  onInsertTrigger,
  disabledReason = null,
}: LoRAMixerProps) {
  const [showBrowser, setShowBrowser] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Opening the browser replaces the Add button: focus follows into the search.
  useFocusWhen(searchInputRef, showBrowser);
  const [searchQuery, setSearchQuery] = useState('');
  const [showIncompatible, setShowIncompatible] = useState(false);
  const [isExpanded, setIsExpanded] = useState(configs.length > 0);

  const installed = useAppStore(useShallow((s) => selectInstalledLoras(s.availableModels)));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = configs.findIndex((c) => c.id === active.id);
      const newIndex = configs.findIndex((c) => c.id === over.id);
      onChange(arrayMove(configs, oldIndex, newIndex));
    },
    [configs, onChange]
  );

  const addLoRA = useCallback(
    (record: ModelRecord) => {
      const newConfig: LoRAConfig = {
        id: record.id,
        name: record.name,
        triggerWord: record.trigger_words?.[0] ?? '',
        weight: record.default_weight ?? 1.0,
        color: LORA_COLORS[configs.length % LORA_COLORS.length],
      };
      onChange([...configs, newConfig]);
      setShowBrowser(false);
      setSearchQuery('');
      setIsExpanded(true);
    },
    [configs, onChange]
  );

  const updateWeight = useCallback(
    (id: string, weight: number) => {
      onChange(configs.map((c) => (c.id === id ? { ...c, weight } : c)));
    },
    [configs, onChange]
  );

  const removeLoRA = useCallback(
    (id: string) => {
      onChange(configs.filter((c) => c.id !== id));
    },
    [configs, onChange]
  );

  const selectedIds = new Set(configs.map((c) => c.id));
  const matchesQuery = (r: ModelRecord) =>
    !searchQuery || r.name.toLowerCase().includes(searchQuery.toLowerCase());
  const compatibleLoras = installed.filter(
    (r) => !selectedIds.has(r.id) && matchesQuery(r) && isLoraCompatible(baseArchitecture, r.base_architecture),
  );
  const incompatibleLoras = installed.filter(
    (r) => !selectedIds.has(r.id) && matchesQuery(r) && !isLoraCompatible(baseArchitecture, r.base_architecture),
  );
  const browserLoras = showIncompatible ? [...compatibleLoras, ...incompatibleLoras] : compatibleLoras;

  if (disabledReason) {
    return (
      <p className="type-caption">{disabledReason}</p>
    );
  }

  if (!isExpanded && configs.length === 0) {
    return (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        fullWidth
        onClick={() => {
          setIsExpanded(true);
          setShowBrowser(true);
        }}
        aria-expanded={isExpanded}
        aria-controls="lora-mixer-panel"
      >
        Add LoRA
      </Button>
    );
  }

  return (
    <div id="lora-mixer-panel" className="recessed-well overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="mono-label text-text-primary">LoRA Models</span>
        <span className="data-mono text-text-muted ml-auto">
          {configs.length}
        </span>
      </div>

      <div className="px-3 pb-3 space-y-2">
        {/* Active LoRAs */}
        {configs.length > 0 && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={configs.map((c) => c.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {configs.map((config) => (
                  <SortableLoRACard
                    key={config.id}
                    config={config}
                    onWeightChange={(w) => updateWeight(config.id, w)}
                    onRemove={() => removeLoRA(config.id)}
                    onInsertTrigger={() => onInsertTrigger(config.triggerWord)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}

        {/* Add Button / Browser */}
        <AnimatePresence>
          {showBrowser ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className={cn('space-y-2', configs.length > 0 && 'border-t border-border pt-2')}>
                {/* Search */}
                <div>
                  <input
                    ref={searchInputRef}
                    type="search"
                    aria-label="Search LoRAs"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search LoRAs"
                    className="w-full bg-elevated border border-border rounded-md px-3 py-1.5 text-text-primary placeholder:text-text-muted focus:border-accent-primary transition"
                  />
                </div>

                {/* LoRA List */}
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {browserLoras.map((record) => {
                    const compatible = isLoraCompatible(baseArchitecture, record.base_architecture);
                    return (
                      <button
                        key={record.id}
                        type="button"
                        onClick={() => addLoRA(record)}
                        className="group w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md hover:bg-elevated transition text-left"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-text-primary" title={record.name}>
                            {record.name}
                          </p>
                          <p className="flex flex-wrap items-center gap-x-2">
                            <span className="data-mono text-text-muted">{record.size}</span>
                            {!compatible ? (
                              <span className="mono-label text-status-warning">Incompatible</span>
                            ) : null}
                          </p>
                        </div>
                        <span className="mono-label flex-shrink-0 text-text-muted group-hover:text-text-primary">Add</span>
                      </button>
                    );
                  })}
                  {browserLoras.length === 0 && (
                    <p className="type-caption text-center py-3">
                      {installed.length === 0
                        ? 'No LoRAs installed. Add some in the Foundry.'
                        : 'No compatible LoRAs found'}
                    </p>
                  )}
                </div>

                {incompatibleLoras.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowIncompatible((v) => !v)}
                    title="Incompatible LoRAs may fail on this model"
                    className="mono-label w-full h-7 rounded-md text-text-muted hover:bg-elevated hover:text-text-primary text-center"
                  >
                    {showIncompatible
                      ? 'Hide incompatible'
                      : `Show incompatible (${incompatibleLoras.length})`}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowBrowser(false);
                    setSearchQuery('');
                  }}
                  className="mono-label w-full h-7 rounded-md text-text-muted hover:bg-elevated hover:text-text-primary text-center"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          ) : (
            <Button type="button" variant="secondary" size="xs" onClick={() => setShowBrowser(true)}>
              Add LoRA
            </Button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
