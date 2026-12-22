import { describe, expect, it } from 'vitest';

import { STYLE_TRANSFER_PRESETS } from '@/features/edit/styleTransferPresets';
import type { PipelineStep } from '@/types/pipeline';
import { normalizeStepParams, UPSCALE_MODEL_OPTIONS } from './stepParams';

function step(type: PipelineStep['type'], params: Record<string, unknown>): PipelineStep {
  return { id: 's', type, label: type, params, enabled: true };
}

const normalize = (type: PipelineStep['type'], params: Record<string, unknown>) =>
  normalizeStepParams(step(type, params));

describe('normalizeStepParams', () => {
  it('offers only the upscalers that run: the two Real-ESRGAN records and Lanczos', () => {
    expect(UPSCALE_MODEL_OPTIONS.map((option) => option.value)).toEqual(['general', 'anime', 'lanczos']);
    expect(UPSCALE_MODEL_OPTIONS.map((option) => option.label)).toEqual([
      'Real-ESRGAN',
      'Real-ESRGAN Anime',
      'Lanczos',
    ]);
  });

  it('reads stored upscale models, mapping the old names onto what runs', () => {
    expect(normalize('upscale', {})).toEqual({ scale: 4, model: 'general', face_enhance: false });
    expect(normalize('upscale', { model: 'Real-ESRGAN', scale: 2 })).toEqual({
      scale: 2,
      model: 'general',
      face_enhance: false,
    });
    // SwinIR never ran; the panel shows, and the run uses, Real-ESRGAN.
    expect(normalize('upscale', { model: 'SwinIR' })).toMatchObject({ model: 'general' });
    expect(normalize('upscale', { model: 'Lanczos' })).toMatchObject({ model: 'lanczos' });
    expect(normalize('upscale', { model: 'Real-ESRGAN Anime' })).toMatchObject({ model: 'anime' });
    expect(normalize('upscale', { model: 42 })).toMatchObject({ model: 'general' });
  });

  it('keeps face enhance only where it runs (the Real-ESRGAN models)', () => {
    expect(normalize('upscale', { model: 'anime', face_enhance: true })).toMatchObject({ face_enhance: true });
    expect(normalize('upscale', { model: 'lanczos', face_enhance: true })).toMatchObject({ face_enhance: false });
    expect(normalize('upscale', { face_enhance: 'yes' })).toMatchObject({ face_enhance: false });
  });

  it('holds the upscale scale to the 2x and 4x the backend accepts', () => {
    expect(normalize('upscale', { scale: 1 })).toMatchObject({ scale: 2 });
    expect(normalize('upscale', { scale: '2' })).toMatchObject({ scale: 2 });
    expect(normalize('upscale', { scale: 8 })).toMatchObject({ scale: 4 });
  });

  it('drops the face restore model: GFPGAN is the only one that runs', () => {
    expect(normalize('face-restore', { model: 'CodeFormer', strength: 0.6 })).toEqual({ strength: 0.6 });
    expect(normalize('face-restore', {})).toEqual({ strength: 0.8 });
    expect(normalize('face-restore', { strength: 3 })).toEqual({ strength: 1 });
  });

  it('drops the RMBG and SAM choice and carries the edge refinement U2-Net uses', () => {
    expect(normalize('background-remove', { model: 'SAM' })).toEqual({ edge_refinement: 50 });
    expect(normalize('background-remove', { model: 'RMBG', edge_refinement: 72.4 })).toEqual({ edge_refinement: 72 });
    expect(normalize('background-remove', { edge_refinement: 500 })).toEqual({ edge_refinement: 100 });
    expect(normalize('background-remove', { edge_refinement: -3 })).toEqual({ edge_refinement: 0 });
  });

  it('drops the style transfer reference path and keeps a known style preset', () => {
    expect(normalize('style-transfer', { referencePath: 'C:/ref.png', strength: 0.5 })).toEqual({
      style: 'van-gogh',
      prompt: '',
      strength: 0.5,
    });
    expect(normalize('style-transfer', {})).toEqual({ style: 'van-gogh', prompt: '', strength: 0.8 });
    expect(normalize('style-transfer', { style: 'monet', prompt: 'a harbour at dawn' })).toMatchObject({
      style: 'monet',
      prompt: 'a harbour at dawn',
    });
    // A preset's display name, as an older build might have stored it.
    expect(normalize('style-transfer', { style: 'Pencil Sketch' })).toMatchObject({ style: 'pencil' });
  });

  it('shows and runs an unknown stored style as the default preset, never a hidden prompt', () => {
    // The old built-in stored style 'artistic', which the panel never showed.
    expect(normalize('style-transfer', { style: 'artistic' })).toMatchObject({ style: 'van-gogh' });
    expect(STYLE_TRANSFER_PRESETS.some((preset) => preset.id === 'van-gogh')).toBe(true);
  });

  it('reads a stored step with no params at all as the defaults', () => {
    const bare = (type: PipelineStep['type']) =>
      normalizeStepParams({ type, params: undefined as unknown as Record<string, unknown> });
    expect(bare('upscale')).toEqual({ scale: 4, model: 'general', face_enhance: false });
    expect(bare('style-transfer')).toEqual({ style: 'van-gogh', prompt: '', strength: 0.8 });
    expect(bare('blur')).toEqual({});
  });

  it('leaves pixel step params as they are', () => {
    expect(normalize('color-correct', { brightness: 10 })).toEqual({ brightness: 10 });
    expect(normalize('blur', { blurType: 'box', radius: 2 })).toEqual({ blurType: 'box', radius: 2 });
  });
});
