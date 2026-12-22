import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { unsupportedStepMessage } from '@/features/pipeline/runPipelineExecution';
import type { PipelineExecution } from '@/types/pipeline';

import { PipelinePreview } from './PipelinePreview';

/** An execution record as pipelineSlice.runPipeline creates it and startPipelineRun updates it. */
function makeExecution(overrides: Partial<PipelineExecution> = {}): PipelineExecution {
  return {
    id: 'exec-1',
    pipelineId: 'p1',
    sourceImageId: 'C:/assets/a.png',
    status: 'complete',
    currentStepIndex: 1,
    stepResults: [
      { stepId: 's1', status: 'complete', output: 'file:///a.png' },
      { stepId: 's2', status: 'running' },
      { stepId: 's3', status: 'pending' },
    ],
    created: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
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

  it('says what a completed step reported, such as no faces found', () => {
    render(
      <PipelinePreview
        execution={makeExecution({
          stepResults: [
            { stepId: 's1', status: 'complete', output: 'file:///a.png', notice: 'No faces detected - the image is unchanged.' },
          ],
        })}
        stepIndex={0}
      />,
    );

    expect(screen.getByText('Step 1 complete. No faces detected - the image is unchanged.')).toBeInTheDocument();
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
    // The refusal startPipelineRun records for a saved Custom step: on the
    // execution, and on the step it names. Every other step type runs.
    const refusal = unsupportedStepMessage('custom');
    const { rerender } = render(
      <PipelinePreview
        execution={makeExecution({
          status: 'error',
          error: refusal,
          stepResults: [
            { stepId: 's1', status: 'pending' },
            { stepId: 's2', status: 'pending' },
            { stepId: 's3', status: 'error', error: refusal },
          ],
        })}
        stepIndex={2}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(refusal);
    expect(screen.getByText(`Error: ${refusal}`)).toBeInTheDocument();

    rerender(<PipelinePreview execution={makeExecution({ status: 'cancelled' })} stepIndex={2} />);
    expect(screen.getByText('Pipeline cancelled')).toBeInTheDocument();
  });
});
