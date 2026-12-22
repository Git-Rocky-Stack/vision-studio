import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
});
