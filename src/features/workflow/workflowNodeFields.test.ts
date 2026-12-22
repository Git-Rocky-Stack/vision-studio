import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  NODE_NUMBER_FIELDS,
  PROMPT_TEXT_MAX_LENGTH,
  SEED_MAX,
  validateNodeLiteral,
} from './workflowNodeFields';

const mainPy = readFileSync(join(process.cwd(), 'backend', 'main.py'), 'utf8');

/** The ge/le bounds of one ImageGenerationRequest field in backend/main.py. */
function backendBounds(field: string): { ge: string; le: string } {
  const classBody = mainPy.slice(
    mainPy.indexOf('class ImageGenerationRequest(BaseModel):'),
    mainPy.indexOf('def _guided_payload'),
  );
  const line = classBody.split('\n').find((entry) => entry.trim().startsWith(`${field}:`));
  const match = line?.match(/ge=([\w.*-]+),\s*le=([\w.*-]+)/);
  if (!match) throw new Error(`no bounds for ${field}`);
  return { ge: match[1], le: match[2] };
}

describe('node value rules follow the backend request bounds', () => {
  it('uses the image request bounds of backend/main.py', () => {
    expect(backendBounds('width')).toEqual({ ge: '256', le: '2048' });
    expect(backendBounds('height')).toEqual({ ge: '256', le: '2048' });
    expect(backendBounds('steps')).toEqual({ ge: '1', le: '100' });
    expect(backendBounds('cfg_scale')).toEqual({ ge: '1', le: '30' });
    expect(backendBounds('seed')).toEqual({ ge: '-1', le: 'SEED_MAX' });
    expect(mainPy).toMatch(/^SEED_MAX = 2\*\*32 - 1$/m);
    expect(mainPy).toMatch(/^MAX_PROMPT_LENGTH = 4000$/m);

    expect(NODE_NUMBER_FIELDS.EmptyLatentImage.width).toMatchObject({ min: 256, max: 2048, multipleOf: 8 });
    expect(NODE_NUMBER_FIELDS.EmptyLatentImage.height).toMatchObject({ min: 256, max: 2048, multipleOf: 8 });
    expect(NODE_NUMBER_FIELDS.KSampler.steps).toMatchObject({ min: 1, max: 100, integer: true });
    expect(NODE_NUMBER_FIELDS.KSampler.cfg).toMatchObject({ min: 1, max: 30, integer: false });
    expect(NODE_NUMBER_FIELDS.KSampler.seed).toMatchObject({ min: -1, max: SEED_MAX, integer: true });
    expect(SEED_MAX).toBe(2 ** 32 - 1);
    expect(PROMPT_TEXT_MAX_LENGTH).toBe(4000);
    // ComfyUI's own KSampler denoise and EmptyLatentImage batch_size ranges.
    expect(NODE_NUMBER_FIELDS.KSampler.denoise).toMatchObject({ min: 0, max: 1, integer: false });
    expect(NODE_NUMBER_FIELDS.EmptyLatentImage.batch_size).toMatchObject({ min: 1, max: 64, integer: true });
  });
});

describe('validateNodeLiteral', () => {
  it('accepts values in range', () => {
    expect(validateNodeLiteral('EmptyLatentImage', 'width', 1024)).toBeNull();
    expect(validateNodeLiteral('EmptyLatentImage', 'height', 256)).toBeNull();
    expect(validateNodeLiteral('KSampler', 'steps', 100)).toBeNull();
    expect(validateNodeLiteral('KSampler', 'cfg', 7.5)).toBeNull();
    expect(validateNodeLiteral('KSampler', 'seed', -1)).toBeNull();
    expect(validateNodeLiteral('KSampler', 'seed', SEED_MAX)).toBeNull();
    expect(validateNodeLiteral('KSampler', 'denoise', 0.35)).toBeNull();
    expect(validateNodeLiteral('CLIPTextEncode', 'text', '')).toBeNull();
    expect(validateNodeLiteral('SaveImage', 'filename_prefix', 'shots/vision-studio_v2')).toBeNull();
  });

  it('refuses a size that is not a multiple of 8 or outside the backend bounds', () => {
    const message = 'Width must be a multiple of 8 from 256 to 2048.';
    expect(validateNodeLiteral('EmptyLatentImage', 'width', 1020)).toBe(message);
    expect(validateNodeLiteral('EmptyLatentImage', 'width', 248)).toBe(message);
    expect(validateNodeLiteral('EmptyLatentImage', 'width', 2056)).toBe(message);
    expect(validateNodeLiteral('EmptyLatentImage', 'height', Number.NaN)).toBe(
      'Height must be a multiple of 8 from 256 to 2048.',
    );
  });

  it('refuses sampler values the backend or ComfyUI would refuse', () => {
    expect(validateNodeLiteral('KSampler', 'steps', 0)).toBe('Steps must be a whole number from 1 to 100.');
    expect(validateNodeLiteral('KSampler', 'steps', 12.5)).toBe('Steps must be a whole number from 1 to 100.');
    expect(validateNodeLiteral('KSampler', 'cfg', 31)).toBe('CFG must be a number from 1 to 30.');
    expect(validateNodeLiteral('KSampler', 'seed', -2)).toBe('Seed must be a whole number from -1 to 4294967295.');
    expect(validateNodeLiteral('KSampler', 'seed', SEED_MAX + 1)).toBe(
      'Seed must be a whole number from -1 to 4294967295.',
    );
    expect(validateNodeLiteral('KSampler', 'denoise', 1.5)).toBe('Denoise must be a number from 0 to 1.');
    expect(validateNodeLiteral('EmptyLatentImage', 'batch_size', 0)).toBe(
      'Batch size must be a whole number from 1 to 64.',
    );
    expect(validateNodeLiteral('KSampler', 'steps', '25')).toBe('Steps must be a whole number from 1 to 100.');
  });

  it('refuses prompt text past the backend limit', () => {
    expect(validateNodeLiteral('CLIPTextEncode', 'text', 'a'.repeat(PROMPT_TEXT_MAX_LENGTH))).toBeNull();
    expect(validateNodeLiteral('CLIPTextEncode', 'text', 'a'.repeat(PROMPT_TEXT_MAX_LENGTH + 1))).toBe(
      'Prompt text must be at most 4000 characters.',
    );
  });

  it('keeps the filename prefix a safe name inside the output folder', () => {
    expect(validateNodeLiteral('SaveImage', 'filename_prefix', '  ')).toBe('Filename prefix must not be empty.');
    const unsafe =
      'Filename prefix can use letters, numbers, hyphens, underscores, dots and slashes, and must stay inside the output folder.';
    for (const value of ['../escape', '/abs', 'C:/out', 'has space', 'back\\slash', 'a*b']) {
      expect(validateNodeLiteral('SaveImage', 'filename_prefix', value), value).toBe(unsafe);
    }
  });

  it('has no rule for inputs it does not edit', () => {
    expect(validateNodeLiteral('KSampler', 'sampler_name', 'anything')).toBeNull();
    expect(validateNodeLiteral('WeirdCustomNode', 'width', -5)).toBeNull();
  });
});
