import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PipelineExecution } from '@/types/pipeline';

import { PipelinePreview } from './PipelinePreview';

function makeExecution(overrides: Partial<PipelineExecution> = {}): PipelineExecution {
  return {
    id: 'exec-1',
    pipelineId: 'p1',
    status: 'complete',
    startedAt: 0,
    stepResults: [
      { stepId: 's1', status: 'complete', output: 'file:///a.png' },
      { stepId: 's2', status: 'running', output: null },
      { stepId: 's3', status: 'pending', output: null },
    ],
    ...overrides,
  } as PipelineExecution;
}

describe('PipelinePreview step markers', () => {
  afterEach(cleanup);

  it('moves the preview to the step whose marker is clicked', () => {
    const onStepSelect = vi.fn();
    render(
      <PipelinePreview execution={makeExecution()} stepIndex={0} onStepSelect={onStepSelect} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Step 3:/ }));

    expect(onStepSelect).toHaveBeenCalledWith(2);
  });

  it('renders the markers as plain status indicators when selection is unavailable', () => {
    render(<PipelinePreview execution={makeExecution()} stepIndex={0} />);

    // Without a handler the markers must not claim to be actionable controls.
    expect(screen.queryByRole('button', { name: /^Step 3:/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Step 3:/)).toBeInTheDocument();
  });

  it('marks only the active marker as selected', () => {
    render(
      <PipelinePreview execution={makeExecution()} stepIndex={1} onStepSelect={vi.fn()} />,
    );

    expect(screen.getByRole('button', { name: /^Step 2:/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /^Step 1:/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('names each marker with its real step status', () => {
    render(
      <PipelinePreview execution={makeExecution()} stepIndex={0} onStepSelect={vi.fn()} />,
    );

    expect(screen.getByRole('button', { name: 'Step 1: complete' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Step 2: running' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Step 3: pending' })).toBeInTheDocument();
  });

  it('lights running and complete steps with the semantic LED colours', () => {
    render(<PipelinePreview execution={makeExecution()} stepIndex={0} onStepSelect={vi.fn()} />);
    const ledStyle = (name: string) =>
      screen.getByRole('button', { name }).querySelector('[aria-hidden="true"]')?.getAttribute('style') ?? '';
    expect(ledStyle('Step 1: complete')).toContain('var(--color-led-play)');
    expect(ledStyle('Step 2: running')).toContain('var(--color-led-cue)');
  });

  it('marks steps with words and LEDs, not icons, in the shared segment style', () => {
    const { container } = render(
      <PipelinePreview execution={makeExecution()} stepIndex={0} onStepSelect={vi.fn()} />,
    );
    expect(container.querySelector('svg')).toBeNull();
    const first = screen.getByRole('button', { name: 'Step 1: complete' });
    expect(first).toHaveClass('vs-segment');
    expect(first).toHaveTextContent('1');
  });

  it('shows a word-only empty state before any run', () => {
    const { container } = render(<PipelinePreview execution={null} stepIndex={null} />);
    expect(screen.getByText('No preview')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('shows a busy label while the step is still processing', () => {
    render(
      <PipelinePreview execution={makeExecution({ status: 'running' })} stepIndex={1} onStepSelect={vi.fn()} />,
    );
    expect(screen.getByTestId('busy-indicator')).toHaveTextContent('Processing');
    expect(screen.queryByText(/\.\.\./)).toBeNull();
  });

  it('shows the execution error and the cancelled state', () => {
    const { rerender } = render(
      <PipelinePreview
        execution={makeExecution({ status: 'error', error: 'Denoise steps have no backend operation yet.' })}
        stepIndex={2}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Denoise steps have no backend operation yet.');

    rerender(<PipelinePreview execution={makeExecution({ status: 'cancelled' })} stepIndex={2} />);
    expect(screen.getByText('Pipeline cancelled')).toBeInTheDocument();
  });
});
