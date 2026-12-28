import { useId } from 'react';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { Slider } from '@/components/ui/Slider';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { cn } from '@/utils/cn';
import { fieldClass } from '@/components/ui/field';
import { NumberField } from '@/components/ui/NumberField';
import { BATCH_SEED_MAX } from '@/store/slices/batchQueueSlice';

const SCHEDULERS = [
  'Euler',
  'Euler a',
  'DPM++ 2M',
  'DPM++ 2M Karras',
  'DPM++ SDE',
  'DPM++ SDE Karras',
  'DDIM',
  'UniPC',
];

/**
 * Sampler, guidance, CLIP skip and seed for image generation. Rendered only in
 * image mode (GeneratePanel); video duration and frame rate live in
 * VideoControls, their single source.
 */
export function AdvancedGenerationSettings() {
  const {
    advancedGeneration,
    updateAdvancedGeneration,
  } = useAppStore(
    useShallow((s) => ({
      advancedGeneration: s.advancedGeneration,
      updateAdvancedGeneration: s.updateAdvancedGeneration,
    }))
  );

  const seedInputId = useId();
  const schedulerId = useId();
  const clipSkipLabelId = useId();

  const randomizeSeed = () =>
    updateAdvancedGeneration({ seed: Math.floor(Math.random() * 2147483647) });

  return (
    <div className="space-y-4">
      <Slider
        label="Sampling Steps"
        value={advancedGeneration.steps}
        min={1}
        max={50}
        onChange={(v) => updateAdvancedGeneration({ steps: v })}
      />
      <Slider
        label="CFG Scale"
        value={advancedGeneration.cfgScale}
        min={1}
        max={20}
        step={0.5}
        onChange={(v) => updateAdvancedGeneration({ cfgScale: v })}
      />

      <div className="space-y-1.5">
        <label htmlFor={schedulerId} className="block mono-label text-text-body">Scheduler</label>
        <select
          id={schedulerId}
          value={advancedGeneration.scheduler}
          onChange={(e) => updateAdvancedGeneration({ scheduler: e.target.value })}
          className={fieldClass('md', 'w-full')}
        >
          {SCHEDULERS.map((scheduler) => (
            <option key={scheduler} value={scheduler}>
              {scheduler}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        {/* A button group, not a form field: the visible name labels the group. */}
        <span id={clipSkipLabelId} className="block mono-label text-text-body">CLIP Skip</span>
        <div className={cn(SEGMENT_GROUP_CLASS, 'flex w-full')} role="group" aria-labelledby={clipSkipLabelId}>
          {[1, 2].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={advancedGeneration.clipSkip === value}
              onClick={() => updateAdvancedGeneration({ clipSkip: value })}
              className={segmentClass(advancedGeneration.clipSkip === value, 'flex-1')}
            >
              {value}
            </button>
          ))}
        </div>
        <p className="type-caption">
          For SD 1.5 models. SDXL always reads prompts the way 2 does, and other models have no such
          setting.
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor={seedInputId} className="mono-label text-text-body">Seed</label>
          <button
            type="button"
            onClick={randomizeSeed}
            className="mono-label h-7 rounded-md px-2 text-text-body transition hover:bg-elevated hover:text-text-primary"
            title="Randomize seed"
            aria-label="Randomize seed"
          >
            Random
          </button>
        </div>
        <NumberField
          id={seedInputId}
          aria-describedby={`${seedInputId}-hint`}
          value={advancedGeneration.seed}
          onChange={(seed) => updateAdvancedGeneration({ seed })}
          min={-1}
          max={BATCH_SEED_MAX}
          integer
          className="w-full"
        />
        <p id={`${seedInputId}-hint`} className="type-caption">
          Use -1 for random seed
        </p>
      </div>
    </div>
  );
}
