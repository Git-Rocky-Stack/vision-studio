import { describe, expect, it } from 'vitest';

import type { ModelRecord } from '@/types/model';
import {
  buildCheckpointChoices,
  describeServerCheckpoints,
  findUnknownCheckpoint,
  isSendableComfyModelName,
} from './workflowCheckpoints';

function model(overrides: Partial<ModelRecord>): ModelRecord {
  return {
    id: 'flux-dev',
    name: 'FLUX.1 dev',
    artifact_type: 'checkpoint',
    capability: 'image',
    status: 'ready',
    availability: 'available',
    base_architecture: 'flux',
    locations: ['C:/models/checkpoints/flux-dev.safetensors'],
    ...overrides,
  } as ModelRecord;
}

describe('isSendableComfyModelName (the ComfyUI graph guard rule)', () => {
  it('accepts plain names and subfolders with forward slashes', () => {
    expect(isSendableComfyModelName('flux1-dev.safetensors')).toBe(true);
    expect(isSendableComfyModelName('SDXL/juggernaut_v9@fp16.safetensors')).toBe(true);
  });

  it('refuses names the backend guard would refuse', () => {
    for (const name of ['', 'with space.safetensors', 'SDXL\\base.safetensors', '../up.safetensors', 'a+b.ckpt']) {
      expect(isSendableComfyModelName(name), name).toBe(false);
    }
  });
});

describe('buildCheckpointChoices', () => {
  const models = [
    model({}),
    model({ id: 'sdxl-base', name: 'SDXL Base', locations: ['D:/ComfyUI/models/checkpoints/sd_xl_base_1.0.safetensors'] }),
    model({ id: 'downloading', name: 'Still downloading', status: 'downloading' as ModelRecord['status'] }),
    model({ id: 'gone', name: 'Moved away', availability: 'unavailable' as ModelRecord['availability'] }),
    model({ id: 'ink', name: 'Ink LoRA', artifact_type: 'lora' as ModelRecord['artifact_type'] }),
    model({ id: 'wan', name: 'Wan video', capability: 'video' as ModelRecord['capability'] }),
  ];

  it('offers the installed image checkpoints by record id, the name the local engine loads', () => {
    const choices = buildCheckpointChoices(models, { status: 'not-connected' });
    expect(choices.installed).toEqual([
      { value: 'flux-dev', label: 'FLUX.1 dev', disabled: false },
      { value: 'sdxl-base', label: 'SDXL Base', disabled: false },
    ]);
    expect(choices.server).toEqual([]);
  });

  it("offers the server's checkpoints by their ComfyUI names, disabling ones the guard refuses", () => {
    const choices = buildCheckpointChoices(
      models,
      { status: 'connected', names: ['sd_xl_base_1.0.safetensors', 'my model.safetensors', 'flux1-dev.safetensors'] },
    );
    expect(choices.server).toEqual([
      { value: 'sd_xl_base_1.0.safetensors', label: 'sd_xl_base_1.0.safetensors (also installed)', disabled: false },
      { value: 'my model.safetensors', label: 'my model.safetensors (name cannot be sent)', disabled: true },
      { value: 'flux1-dev.safetensors', label: 'flux1-dev.safetensors', disabled: false },
    ]);
  });

  it('keeps a current value no list offers, so the select shows what is set', () => {
    const choices = buildCheckpointChoices(models, { status: 'connected', names: ['flux1-dev.safetensors'] });
    expect(findUnknownCheckpoint(choices, 'old-model.safetensors')).toEqual({
      value: 'old-model.safetensors',
      label: 'old-model.safetensors (not found)',
      disabled: false,
    });
    expect(findUnknownCheckpoint(choices, 'flux-dev')).toBeNull();
    expect(findUnknownCheckpoint(choices, 'flux1-dev.safetensors')).toBeNull();
    expect(findUnknownCheckpoint(choices, '')).toBeNull();
  });
});

describe('describeServerCheckpoints', () => {
  it('says plainly what the server list holds', () => {
    expect(describeServerCheckpoints({ status: 'connected', names: ['a.safetensors', 'b.safetensors'] })).toBe(
      'The connected ComfyUI server lists 2 checkpoints.',
    );
    expect(describeServerCheckpoints({ status: 'connected', names: [] })).toBe(
      'The connected ComfyUI server lists no checkpoints.',
    );
    expect(describeServerCheckpoints({ status: 'not-connected' })).toBe(
      'No ComfyUI server is connected, so only installed checkpoints are offered.',
    );
    expect(describeServerCheckpoints({ status: 'error', message: 'The AI backend is not running.' })).toBe(
      'The ComfyUI checkpoint list could not be read: The AI backend is not running.',
    );
    expect(describeServerCheckpoints({ status: 'loading' })).toBe('Reading the ComfyUI checkpoint list.');
  });
});
