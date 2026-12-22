import { describe, expect, it } from 'vitest';
import { LOCAL_EXECUTABLE_NODES } from './nodeDefaults';
import {
  NODE_INPUT_SLOTS,
  NODE_OUTPUT_SLOTS,
  inputSlotType,
  namedOutputToSlot,
  slotToNamedOutput,
} from './nodeSlots';

describe('typed link inputs', () => {
  it('types every link input of the locally executable nodes as ComfyUI does', () => {
    // ComfyUI nodes.py INPUT_TYPES "required", link-typed inputs only, in
    // ComfyUI's own order (the inspector lists them in this order).
    expect(NODE_INPUT_SLOTS).toMatchObject({
      CheckpointLoaderSimple: {},
      CLIPTextEncode: { clip: 'CLIP' },
      EmptyLatentImage: {},
      KSampler: { model: 'MODEL', positive: 'CONDITIONING', negative: 'CONDITIONING', latent_image: 'LATENT' },
      VAEDecode: { samples: 'LATENT', vae: 'VAE' },
      LoraLoader: { model: 'MODEL', clip: 'CLIP' },
      PreviewImage: { images: 'IMAGE' },
      SaveImage: { images: 'IMAGE' },
    });
    expect(Object.keys(NODE_INPUT_SLOTS.KSampler)).toEqual(['model', 'positive', 'negative', 'latent_image']);
    for (const classType of LOCAL_EXECUTABLE_NODES) {
      expect(NODE_INPUT_SLOTS[classType], classType).toBeDefined();
    }
  });

  it('answers the type a link input takes, or null for a literal or unknown input', () => {
    expect(inputSlotType('VAEDecode', 'vae')).toBe('VAE');
    expect(inputSlotType('KSampler', 'negative')).toBe('CONDITIONING');
    expect(inputSlotType('KSampler', 'seed')).toBeNull();
    expect(inputSlotType('CustomNode', 'anything')).toBeNull();
  });
});

describe('nodeSlots reconciliation', () => {
  it('maps checkpoint outputs to their ComfyUI slot order', () => {
    expect(NODE_OUTPUT_SLOTS.CheckpointLoaderSimple).toEqual(['MODEL', 'CLIP', 'VAE']);
    expect(namedOutputToSlot('CheckpointLoaderSimple', 'CLIP')).toBe(1);
    expect(slotToNamedOutput('CheckpointLoaderSimple', 2)).toBe('VAE');
  });

  it('round-trips every first-class output', () => {
    for (const [classType, slots] of Object.entries(NODE_OUTPUT_SLOTS)) {
      slots.forEach((name, slot) => {
        expect(namedOutputToSlot(classType, name)).toBe(slot);
        expect(slotToNamedOutput(classType, slot)).toBe(name);
      });
    }
  });

  it('returns null for unknown class types or outputs', () => {
    expect(namedOutputToSlot('CustomNode', 'OUT')).toBeNull();
    expect(namedOutputToSlot('KSampler', 'NOPE')).toBeNull();
    expect(slotToNamedOutput('KSampler', 9)).toBeNull();
  });
});
