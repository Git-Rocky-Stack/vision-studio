import { useState } from 'react';
import { cn } from '@/utils/cn';
import { Led } from '@/components/hardware';
import { Slider } from '@/components/ui/Slider';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { LOOK_FILTERS, lookFilterCss } from '@/features/edit/imageFilters';

// One definition drives both the CSS preview thumbnails here and the pixel
// pipeline the canvas (and Export) renders with.
const FILTERS = LOOK_FILTERS.map((f) => ({ ...f, css: lookFilterCss(f.ops) }));

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'bw', label: 'B&W' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'landscape', label: 'Landscape' },
  { id: 'creative', label: 'Creative' },
];

interface FilterGridProps {
  selectedFilters: string[];
  onToggleFilter: (filterId: string) => void;
  intensity: number;
  onIntensityChange: (value: number) => void;
  stackMode: boolean;
  onStackModeChange: (enabled: boolean) => void;
  previewImage?: string;
}

export function FilterGrid({
  selectedFilters,
  onToggleFilter,
  intensity,
  onIntensityChange,
  stackMode,
  onStackModeChange,
  previewImage,
}: FilterGridProps) {
  const [activeCategory, setActiveCategory] = useState('all');

  const filteredFilters = FILTERS.filter(
    (f) => activeCategory === 'all' || f.category === activeCategory
  );

  return (
    <div className="space-y-4">
      {/* Category chips. The Filters tab already names this panel, so it
          opens on the choices rather than a second title. */}
      <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Filter category">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setActiveCategory(cat.id)}
            aria-pressed={activeCategory === cat.id}
            className={segmentClass(activeCategory === cat.id)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Filter Grid */}
      <div className="grid grid-cols-2 gap-2">
        {filteredFilters.map((filter) => {
          const isSelected = selectedFilters.includes(filter.id);
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => onToggleFilter(filter.id)}
              aria-pressed={isSelected}
              aria-label={`Filter: ${filter.name}`}
              className={cn(
                'rounded-md border overflow-hidden transition text-left',
                isSelected
                  ? 'border-accent-primary shadow-accent-subtle'
                  : 'border-border hover:border-border-hover'
              )}
            >
              {/* Preview thumbnail */}
              <div
                className="w-full aspect-[4/3] bg-elevated relative"
                style={{ filter: filter.css }}
              >
                {previewImage ? (
                  <img
                    src={previewImage}
                    alt={filter.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-surface to-elevated" />
                )}
                {isSelected && <div className="absolute inset-0 bg-accent-primary/10" aria-hidden="true" />}
              </div>
              <div className="flex min-w-0 items-center gap-1.5 px-2 py-1.5">
                {isSelected && <Led color="play" size={5} className="flex-shrink-0" />}
                <span
                  className={cn('mono-label truncate', isSelected ? 'text-accent-primary' : 'text-text-primary')}
                  title={filter.name}
                >
                  {filter.name}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Intensity Slider */}
      {selectedFilters.length > 0 && (
        <div className="pt-2">
          <Slider
            label="Intensity"
            value={intensity}
            min={0}
            max={100}
            onChange={onIntensityChange}
            valueFormatter={(v) => `${v}%`}
          />
        </div>
      )}

      {/* Stack Filters Toggle */}
      <div className="flex items-center justify-between py-2 border-t border-border">
        <span className="mono-label text-text-body">Stack filters</span>
        <button
          type="button"
          role="switch"
          aria-checked={stackMode}
          aria-label="Toggle stack filters"
          onClick={() => onStackModeChange(!stackMode)}
          className={cn(
            'w-9 h-5 rounded-full transition relative',
            stackMode ? 'bg-accent-primary' : 'bg-elevated border border-border'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-4 h-4 rounded-full transition-[left,background-color]',
              stackMode ? 'left-[18px] bg-void' : 'left-0.5 bg-text-primary'
            )}
          />
        </button>
      </div>
    </div>
  );
}
