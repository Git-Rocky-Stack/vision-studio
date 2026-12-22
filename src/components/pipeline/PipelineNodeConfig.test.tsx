import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { STYLE_TRANSFER_PRESETS } from '@/features/edit/styleTransferPresets';
import { unsupportedStepMessage } from '@/features/pipeline/runPipelineExecution';
import type { PipelineStep } from '@/types/pipeline';
import { PipelineNodeConfig } from './PipelineNodeConfig';

function step(type: PipelineStep['type'], params: Record<string, unknown> = {}): PipelineStep {
  return { id: 's', type, label: type, params, enabled: true };
}

describe('PipelineNodeConfig', () => {
  afterEach(cleanup);

  it('offers only the blur types the blur step performs', () => {
    render(<PipelineNodeConfig step={step('blur')} onUpdate={vi.fn()} />);

    const type = screen.getByLabelText('Type') as HTMLSelectElement;
    expect(Array.from(type.options).map((option) => option.value)).toEqual(['gaussian', 'box']);
  });

  it('sets the sharpen radius in the whole pixels the sharpen step uses', () => {
    render(<PipelineNodeConfig step={step('sharpen')} onUpdate={vi.fn()} />);

    const sliders = screen.getAllByRole('slider');
    const radius = sliders.find((slider) => slider.getAttribute('aria-valuemax') === '5')!;
    expect(radius).toHaveAttribute('aria-valuemin', '1');
    expect(radius).toHaveAttribute('aria-valuenow', '1');
  });

  it('offers only the upscalers that run, and shows an old SwinIR choice as the Real-ESRGAN it runs', () => {
    render(<PipelineNodeConfig step={step('upscale', { model: 'SwinIR', scale: 4 })} onUpdate={vi.fn()} />);

    const model = screen.getByLabelText('Model') as HTMLSelectElement;
    expect(Array.from(model.options).map((option) => option.value)).toEqual(['general', 'anime', 'lanczos']);
    expect(Array.from(model.options).map((option) => option.text)).toEqual(['Real-ESRGAN', 'Real-ESRGAN Anime', 'Lanczos']);
    expect(model.value).toBe('general');
  });

  it('stores the chosen upscaler and drops the old name', () => {
    const onUpdate = vi.fn();
    render(<PipelineNodeConfig step={step('upscale', { model: 'SwinIR', scale: 2 })} onUpdate={onUpdate} />);

    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'anime' } });

    expect(onUpdate).toHaveBeenCalledWith({ scale: 2, model: 'anime', face_enhance: false });
  });

  it('offers face enhance with Real-ESRGAN, and not with Lanczos, which cannot run it', () => {
    const onUpdate = vi.fn();
    const { rerender } = render(<PipelineNodeConfig step={step('upscale', { model: 'anime' })} onUpdate={onUpdate} />);

    fireEvent.click(screen.getByRole('switch', { name: 'Face enhance' }));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ model: 'anime', face_enhance: true }));

    rerender(<PipelineNodeConfig step={step('upscale', { model: 'lanczos' })} onUpdate={onUpdate} />);
    expect(screen.queryByRole('switch', { name: 'Face enhance' })).not.toBeInTheDocument();
  });

  it('offers no face restore model: GFPGAN is the one that runs', () => {
    render(<PipelineNodeConfig step={step('face-restore', { model: 'CodeFormer' })} onUpdate={vi.fn()} />);

    expect(screen.queryByLabelText('Model')).not.toBeInTheDocument();
    expect(screen.queryByText(/CodeFormer/)).not.toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Strength' })).toBeInTheDocument();
  });

  it('offers background removal edge refinement instead of a model choice', () => {
    const onUpdate = vi.fn();
    render(<PipelineNodeConfig step={step('background-remove', { model: 'RMBG' })} onUpdate={onUpdate} />);

    expect(screen.queryByLabelText('Model')).not.toBeInTheDocument();
    const edge = screen.getByRole('slider', { name: 'Edge refinement' });
    expect(edge).toHaveAttribute('aria-valuemin', '0');
    expect(edge).toHaveAttribute('aria-valuemax', '100');
    expect(edge).toHaveAttribute('aria-valuenow', '50');
    fireEvent.keyDown(edge, { key: 'ArrowRight' });
    expect(onUpdate).toHaveBeenCalledWith({ edge_refinement: 51 });
  });

  it('sets style transfer by preset, description and strength, with no reference path', () => {
    const onUpdate = vi.fn();
    render(
      <PipelineNodeConfig
        step={step('style-transfer', { style: 'artistic', referencePath: 'C:/ref.png', strength: 0.5 })}
        onUpdate={onUpdate}
      />,
    );

    expect(screen.queryByLabelText(/Reference/)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('C:/ref.png')).not.toBeInTheDocument();
    const style = screen.getByLabelText('Style') as HTMLSelectElement;
    expect(Array.from(style.options).map((option) => option.value)).toEqual(STYLE_TRANSFER_PRESETS.map((p) => p.id));
    expect(Array.from(style.options).map((option) => option.text)).toEqual(STYLE_TRANSFER_PRESETS.map((p) => p.name));
    // The hidden 'artistic' of older builds shows, and runs, as the default preset.
    expect(style.value).toBe('van-gogh');
    expect(screen.getByRole('slider', { name: 'Strength' })).toHaveAttribute('aria-valuenow', '0.5');

    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'a harbour at dawn' } });
    expect(onUpdate).toHaveBeenLastCalledWith({ style: 'van-gogh', prompt: 'a harbour at dawn', strength: 0.5 });
  });

  it('offers no settings for a saved Custom step, which cannot run, and says so', () => {
    render(<PipelineNodeConfig step={step('custom', { endpoint: 'https://example.test' })} onUpdate={vi.fn()} />);

    expect(screen.queryByLabelText(/Endpoint/)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('https://example.test')).not.toBeInTheDocument();
    expect(screen.getByText(unsupportedStepMessage('custom'))).toBeInTheDocument();
  });
});
