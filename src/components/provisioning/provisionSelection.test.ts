import { describe, expect, it } from 'vitest';
import type { ProvisionModel } from '@/types/model';
import {
  customInstallModels,
  defaultCustomSelection,
  groupByTier,
  installChoices,
  modelRemainingBytes,
  modelSize,
  nonCommercialModels,
  summarizeSelection,
} from './provisionSelection';

const GB = 1024 ** 3;

function model(over: Partial<ProvisionModel> = {}): ProvisionModel {
  return {
    id: 'm', name: 'M', license: null, attribution: null, approx_bytes: 4 * GB, format: 'safetensors',
    gated: false, status: 'missing', progress: 0, error: null, gate_url: null, ...over,
  };
}

describe('provisionSelection', () => {
  it('prefers the exact K3 size over the registry estimate', () => {
    expect(modelSize(model())).toBe(4 * GB);
    expect(modelSize(model({ size_bytes: 3 * GB }))).toBe(3 * GB);
    expect(modelSize(model({ size_bytes: Number.NaN }))).toBe(4 * GB);
  });

  it('counts only the unfetched share of a resumable model', () => {
    expect(modelRemainingBytes(model({ status: 'cancelled', progress: 0.25 }))).toBe(3 * GB);
    expect(modelRemainingBytes(model({ status: 'ready', progress: 1 }))).toBe(0);
  });

  it('treats a tierless model as core when the backend reports tiers for others', () => {
    const models = [model({ id: 'a', tier: 'extended' }), model({ id: 'b' })];
    expect(installChoices(models).core?.ids).toEqual(['b']);
    expect(groupByTier(models).map((g) => g.tier)).toEqual(['core', 'extended']);
  });

  it('offers no core choice for a backend without tiers', () => {
    const models = [model({ id: 'a' }), model({ id: 'b' })];
    const choices = installChoices(models);
    expect(choices.tiered).toBe(false);
    expect(choices.core).toBeNull();
    expect(choices.everything.ids).toEqual(['a', 'b']);
    expect(groupByTier(models)).toHaveLength(1);
  });

  it('leaves paused and failed models to Resume / Retry rather than the install choices', () => {
    const models = [
      model({ id: 'paused', status: 'paused', tier: 'core' }),
      model({ id: 'failed', status: 'error', tier: 'core' }),
      model({ id: 'fresh', tier: 'core' }),
    ];
    expect(installChoices(models).everything.ids).toEqual(['fresh']);
    expect([...defaultCustomSelection(models)]).toEqual(['fresh']);
  });

  // The AI Director embedder installs with the set but the Library never
  // lists it, so no count or tooltip may include it (libraryModelCounts).
  describe('hidden runtime artifacts', () => {
    const embedder = model({
      id: 'embedder-all-minilm-l6-v2', name: 'all-MiniLM-L6-v2', tier: 'core',
      manifest_only: true, size_bytes: 1 * GB,
    });
    const models = [
      model({ id: 'core-a', tier: 'core', size_bytes: 3 * GB }),
      embedder,
      model({ id: 'ext-a', tier: 'extended', size_bytes: 9 * GB }),
    ];

    it('counts only listed models while still installing and sizing the hidden ones', () => {
      const choices = installChoices(models);
      expect(choices.core?.count).toBe(1);
      expect(choices.core?.ids).toEqual(['core-a', 'embedder-all-minilm-l6-v2']);
      expect(choices.core?.bytes).toBe(4 * GB);
      expect(choices.everything.count).toBe(2);
      expect(choices.everything.ids).toHaveLength(3);
      expect(summarizeSelection([embedder]).count).toBe(0);
    });

    it('leaves them out of the custom checklist and its default selection', () => {
      const listed = groupByTier(models).flatMap((group) => group.models.map((m) => m.id));
      expect(listed).toEqual(['core-a', 'ext-a']);
      expect([...defaultCustomSelection(models)]).toEqual(['core-a']);
    });

    it('rides them along with any custom pick, and with nothing when nothing is picked', () => {
      expect(customInstallModels(models, new Set(['ext-a'])).map((m) => m.id)).toEqual([
        'ext-a', 'embedder-all-minilm-l6-v2',
      ]);
      expect(customInstallModels(models, new Set())).toEqual([]);
      // Already installed: nothing to ride along.
      const installed = [models[0], { ...embedder, status: 'ready' as const }];
      expect(customInstallModels(installed, new Set(['core-a'])).map((m) => m.id)).toEqual(['core-a']);
    });
  });

  it('finds the models whose license allows non-commercial use only', () => {
    const models = [
      model({ id: 'annotator-openpose', non_commercial: true }),
      model({ id: 'sd-1-5' }),
      model({ id: 'x', non_commercial: false }),
    ];
    expect(nonCommercialModels(models).map((m) => m.id)).toEqual(['annotator-openpose']);
  });
});
