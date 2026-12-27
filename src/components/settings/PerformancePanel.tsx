import { useShallow } from 'zustand/react/shallow';

import { MonoLabel } from '@/components/hardware/MonoLabel';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { useAppStore } from '@/store/appStore';
import {
  selectOptionalFeatureAvailability,
  UNAVAILABLE_IN_BUILD_REASON,
  type AppliedAcceleration,
  type FeatureAvailability,
  type OptionalFeatureAvailability,
  type TriState,
} from '@/types/acceleration';

type OptimizationKey =
  | 'sdpa' | 'channelsLast' | 'compile' | 'quantization' | 'attentionSlicing' | 'tensorrt';

const OPTIMIZATIONS: Array<{ key: OptimizationKey; label: string; hint: string }> = [
  { key: 'compile', label: 'Compile', hint: 'torch.compile (reduce-overhead)' },
  { key: 'quantization', label: 'Quantization', hint: 'int8 / fp8 where proven safe' },
  { key: 'sdpa', label: 'SDPA', hint: 'Fused attention' },
  { key: 'channelsLast', label: 'Channels Last', hint: 'Conv-UNet families' },
  { key: 'attentionSlicing', label: 'Attention Slicing', hint: 'Only under VRAM pressure' },
  { key: 'tensorrt', label: 'TensorRT', hint: 'Engine build (one-time)' },
];

const TRISTATES: TriState[] = ['auto', 'on', 'off'];
const TRISTATE_LABEL: Record<TriState, string> = { auto: 'Auto', on: 'On', off: 'Off' };

/** Optimizations that depend on a separately packaged backend library. */
const AVAILABILITY_KEY: Partial<Record<OptimizationKey, keyof OptionalFeatureAvailability>> = {
  quantization: 'quantization',
  tensorrt: 'tensorrt',
};

function unavailability(
  key: OptimizationKey,
  availability: OptionalFeatureAvailability,
): FeatureAvailability | null {
  const feature = AVAILABILITY_KEY[key];
  const entry = feature ? availability[feature] : undefined;
  return entry && !entry.available ? entry : null;
}

export function PerformancePanel() {
  const { settings, updateSettings, applied, systemInfo } = useAppStore(
    useShallow((s) => ({
      settings: s.accelerationSettings,
      updateSettings: s.updateAccelerationSettings,
      applied: s.lastAppliedAcceleration,
      systemInfo: s.systemInfo,
    }))
  );
  const availability = selectOptionalFeatureAvailability(systemInfo);
  const trtStatus = tensorrtStatus(applied);

  return (
    <div className="space-y-5">
      <label className="flex items-center justify-between rounded-sm border border-border bg-elevated px-3 py-2">
        <span className="mono-label text-text-body">Master Enable</span>
        <input
          type="checkbox"
          checked={settings.masterEnable}
          onChange={(e) => updateSettings({ masterEnable: e.target.checked })}
          aria-label="Master Enable"
        />
      </label>

      <div className={`space-y-3 transition-opacity ${settings.masterEnable ? '' : 'opacity-50'}`}>
        {OPTIMIZATIONS.map(({ key, label, hint }) => {
          const missing = unavailability(key, availability);
          const reasonId = `perf-${key}-unavailable`;
          return (
            <div key={key} className="space-y-1.5" data-unavailable={missing ? 'true' : undefined}>
              <div className="flex items-center justify-between gap-3">
                <span className="mono-label text-text-body">{label}</span>
                <span className="data-mono truncate text-text-muted" title={hint}>{hint}</span>
              </div>
              <div className={`${SEGMENT_GROUP_CLASS} flex w-full`}>
                {TRISTATES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!settings.masterEnable || missing !== null}
                    onClick={() => updateSettings({ [key]: value })}
                    aria-label={`${label} ${value}`}
                    aria-pressed={settings[key] === value}
                    aria-describedby={missing ? reasonId : undefined}
                    className={segmentClass(settings[key] === value && !missing, 'flex-1')}
                  >
                    {TRISTATE_LABEL[value]}
                  </button>
                ))}
              </div>
              {missing ? (
                <p id={reasonId} className="type-caption">
                  Unavailable: {(missing.reason || UNAVAILABLE_IN_BUILD_REASON).replace(/\.?$/, '.')} Generations run
                  without it.
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {applied ? (
        <section className="space-y-2 rounded-sm border border-border bg-surface p-3">
          <MonoLabel>Applied This Run</MonoLabel>
          {trtStatus ? (
            <div className="flex items-center justify-between">
              <span className="mono-label text-text-muted">TensorRT</span>
              <span className="data-mono text-text-body">{trtStatus}</span>
            </div>
          ) : null}
          <AppliedGroup title="Applied" items={applied.applied} tone="text-accent-primary" />
          <AppliedGroup title="Skipped" items={applied.skipped} tone="text-text-muted" />
          <AppliedGroup title="Fell Back" items={applied.fellBack} tone="text-status-warning" />
        </section>
      ) : (
        <p className="type-caption">No generation has run yet this session.</p>
      )}
    </div>
  );
}

// Derive a concise TensorRT status from the applied readout. On fallback we
// return a short token rather than the full reason: the detailed reason already
// renders in the "Fell Back" group below, and duplicating it would surface the
// same text twice (and break single-match test queries).
function tensorrtStatus(applied: AppliedAcceleration | null): string | null {
  if (!applied) return null;
  const hit = applied.applied.find((a) => a.startsWith('tensorrt:'));
  if (hit === 'tensorrt:cached') return 'cached & active';
  if (hit === 'tensorrt:built') return 'built';
  const fell = applied.fellBack.find((f) => f.startsWith('tensorrt'));
  if (fell) return 'unavailable';
  return null;
}

function AppliedGroup({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <span className="mono-label text-text-muted">{title}</span>
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item} className={`data-mono ${tone}`}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
