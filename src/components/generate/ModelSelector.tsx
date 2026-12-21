import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { selectModelsByCapability } from '@/store/slices/modelsSlice';
import type { ModelRecord } from '@/types/model';

const capabilityMeta: Record<ModelRecord['capability'], { label: string; className: string }> = {
  image: { label: 'Image', className: 'text-capability-image bg-capability-image/10 border-capability-image/20' },
  video: { label: 'Video', className: 'text-capability-video bg-capability-video/10 border-capability-video/20' },
  edit: { label: 'Edit', className: 'text-capability-edit bg-capability-edit/10 border-capability-edit/20' },
  inpaint: { label: 'Inpaint', className: 'text-capability-edit bg-capability-edit/10 border-capability-edit/20' },
};

const runtimeMeta: Record<ModelRecord['runtime'], { label: string; className: string }> = {
  local: { label: 'Local', className: 'text-capability-local bg-capability-local/10 border-capability-local/20' },
  comfyui: { label: 'ComfyUI', className: 'text-capability-cloud bg-capability-cloud/10 border-capability-cloud/20' },
  cloud: { label: 'Cloud', className: 'text-capability-cloud bg-capability-cloud/10 border-capability-cloud/20' },
  byom: { label: 'BYOM', className: 'text-accent-primary bg-accent-primary-muted border-accent-primary-border' },
};

const hardwareLabel: Record<ModelRecord['hardware_class'], string> = {
  laptop: 'Laptop fit',
  creator: 'Creator laptop',
  workstation: 'Workstation',
  unknown: 'Hardware unknown',
};

const qualityLabel: Record<ModelRecord['quality'], string> = {
  draft: 'Draft',
  balanced: 'Balanced',
  pro: 'Pro',
  experimental: 'Experimental',
  local: 'Local',
};

/** A word tag: capability, runtime or install state. Words only, no glyph. */
function Badge({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('mono-label inline-flex items-center rounded-md border px-1.5 py-0.5', className)}>
      {children}
    </span>
  );
}

/** Catalog rows include models whose weights are not on disk yet. */
function NotInstalledBadge() {
  return (
    <Badge className="border-status-warning/30 bg-status-warning/10 text-status-warning">
      Not installed
    </Badge>
  );
}

interface ModelSelectorProps {
  value: string;
  onChange: (modelId: string) => void;
  generationType: 'image' | 'video';
}

export function ModelSelector({ value, onChange, generationType }: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const availableModels = useAppStore((s) => s.availableModels);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const positionDropdown = useCallback(() => {
    const trigger = containerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportPadding = 16;
    const gap = 6;
    const availableBelow = window.innerHeight - rect.bottom - viewportPadding;
    const availableAbove = rect.top - viewportPadding;
    const openUp = availableBelow < 280 && availableAbove > availableBelow;
    const availableSpace = openUp ? availableAbove : availableBelow;

    setDropdownStyle({
      left: rect.left,
      top: openUp ? undefined : rect.bottom + gap,
      bottom: openUp ? window.innerHeight - rect.top + gap : undefined,
      width: rect.width,
      maxHeight: Math.max(220, Math.min(384, availableSpace - gap)),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    positionDropdown();
    document.addEventListener('mousedown', handleClick);
    window.addEventListener('resize', positionDropdown);
    window.addEventListener('scroll', positionDropdown, true);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      window.removeEventListener('resize', positionDropdown);
      window.removeEventListener('scroll', positionDropdown, true);
    };
  }, [isOpen, positionDropdown]);

  const handleSelect = (modelId: string) => {
    onChange(modelId);
    setIsOpen(false);
  };

  const toggleOpen = () => {
    if (!isOpen) {
      positionDropdown();
    }
    setIsOpen((open) => !open);
  };

  const models = selectModelsByCapability(availableModels, generationType);
  const selected = models.find((m) => m.id === value) ?? models[0] ?? null;
  const firstReady = models.find((m) => m.status === 'ready') ?? null;

  // The shipped defaults (and project templates) can name a catalog model the
  // first-run install set leaves out, so a fresh install would aim its first
  // Generate at weights that are not on disk. Once per mount, when the catalog
  // first arrives, move an unknown or not-installed selection onto an
  // installed model. Later picks are the user's and are never overridden.
  const autoCorrected = useRef(false);
  useEffect(() => {
    if (autoCorrected.current || models.length === 0) return;
    autoCorrected.current = true;
    const current = models.find((m) => m.id === value);
    if (current?.status === 'ready' || !firstReady) return;
    onChange(firstReady.id);
  }, [models, value, firstReady, onChange]);

  if (!selected) {
    // Nothing to pick from: say so in a sentence and offer the one way out.
    return (
      <div ref={containerRef} className="recessed-well flex items-center justify-between gap-3 px-3 py-2.5">
        <p className="min-w-0 type-caption">No models installed. Add one in the Foundry.</p>
        <Button
          data-testid="model-selector-trigger"
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => setActiveTab('foundry')}
        >
          Open Foundry
        </Button>
      </div>
    );
  }

  const selectedCapability = capabilityMeta[selected.capability];
  const selectedRuntime = runtimeMeta[selected.runtime];

  return (
    <div ref={containerRef} className="relative">
      {/* A field, so it takes the field recipe (a recessed well), not a second
          raised card inside the section faceplate. */}
      <button
        data-testid="model-selector-trigger"
        type="button"
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={cn(
          'recessed-well w-full px-3 py-2.5 text-left transition',
          isOpen ? 'border-accent-primary' : 'hover:border-border-hover'
        )}
      >
        <span className="block truncate font-medium text-text-primary" title={selected.name}>
          {selected.name}
        </span>
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge className={selectedCapability.className}>{selectedCapability.label}</Badge>
          <Badge className={selectedRuntime.className}>{selectedRuntime.label}</Badge>
          {selected.status !== 'ready' && <NotInstalledBadge />}
        </span>
        <span className="mt-1.5 flex flex-wrap gap-x-3 data-mono text-text-muted">
          <span>{selected.tier}</span>
          <span>{hardwareLabel[selected.hardware_class]}</span>
          <span>{selected.vram}</span>
        </span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="fixed z-[var(--z-overlay)] overflow-hidden rounded-overlay border border-border bg-elevated shadow-overlay"
            style={dropdownStyle}
          >
            <div className="overflow-y-auto p-2" style={{ maxHeight: dropdownStyle.maxHeight }} role="listbox" aria-label="Select model">
              <div className="flex items-center justify-between px-2.5 py-1.5" role="presentation">
                <p className="mono-label text-text-muted">
                  {generationType === 'image' ? 'Image routing' : 'Video routing'}
                </p>
                <p className="data-mono text-text-muted">
                  {models.length} profiles
                </p>
              </div>

              {models.map((model) => {
                const modelCapability = capabilityMeta[model.capability];
                const modelRuntime = runtimeMeta[model.runtime];
                const isSelected = model.id === value;

                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => handleSelect(model.id)}
                    role="option"
                    aria-selected={isSelected}
                    className={cn(
                      'w-full rounded-md border px-2.5 py-2.5 text-left transition',
                      isSelected
                        ? 'border-accent-primary-border bg-accent-primary-muted'
                        : 'border-transparent hover:border-border hover:bg-surface'
                    )}
                  >
                    <span className="block type-section">{model.name}</span>
                    <span className="mt-1 line-clamp-2 type-caption">{model.description}</span>
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {/* The list is already filtered to this capability, so
                          its tag only shows when it says something new. */}
                      {model.capability !== generationType ? (
                        <Badge className={modelCapability.className}>{modelCapability.label}</Badge>
                      ) : null}
                      <Badge className={modelRuntime.className}>{modelRuntime.label}</Badge>
                      <Badge className="border-border bg-canvas text-text-muted">
                        {qualityLabel[model.quality]}
                      </Badge>
                      <Badge className="border-border bg-canvas text-text-muted">
                        {hardwareLabel[model.hardware_class]}
                      </Badge>
                      {model.status !== 'ready' && <NotInstalledBadge />}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
