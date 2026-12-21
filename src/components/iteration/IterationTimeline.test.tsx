import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAppStore } from '@/store/appStore';
import { IterationTimeline } from './IterationTimeline';
import type { GenerationJob } from '@/store/appStore.types';

function makeIterationJob(
  id: string,
  prompt: string,
  overrides: Partial<GenerationJob['params']> = {},
): GenerationJob {
  return {
    id,
    type: 'image',
    status: 'completed',
    progress: 100,
    params: {
      prompt,
      steps: 24,
      ...overrides,
    },
    result: { images: [`/${id}.png`] },
    createdAt: new Date('2026-04-22T12:00:00.000Z'),
    completedAt: new Date('2026-04-22T12:00:02.000Z'),
  };
}

function seedIterationPath() {
  const rootJob = makeIterationJob('iter-1', 'base prompt');
  useAppStore.getState().addIteration({
    job: rootJob,
    parentId: null,
    thumbnail: 'data:image/png;base64,root',
  });

  const branchId = useAppStore.getState().iterationBranches[0].id;
  const refinedJob = makeIterationJob('iter-2', 'refined prompt');
  useAppStore.getState().addIteration({
    job: refinedJob,
    parentId: 'iter-1',
    thumbnail: 'data:image/png;base64,child',
    branchId,
  });

  useAppStore.getState().pinIteration('iter-1');
}

describe('IterationTimeline', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });

  afterEach(cleanup);

  it('renders an empty state when no iterations exist', () => {
    render(<IterationTimeline />);

    expect(screen.getByText('Iterations appear here as you branch results')).toBeInTheDocument();
  });

  it('renders branch summary and active step metadata for the current path', () => {
    seedIterationPath();

    render(<IterationTimeline />);

    expect(screen.getByTestId('iteration-timeline-summary')).toHaveTextContent('Step 2/2');
    expect(screen.getByTestId('iteration-timeline-summary')).toHaveTextContent('1 pinned');
    expect(screen.getByTestId('iteration-timeline-summary')).toHaveTextContent('1 change');
    expect(screen.getByTestId('iteration-timeline-node-iter-2')).toHaveAttribute('aria-current', 'step');
  });

  it('supports keyboard navigation across timeline steps', async () => {
    const user = userEvent.setup();
    seedIterationPath();

    render(<IterationTimeline />);

    const latestNode = screen.getByTestId('iteration-timeline-node-iter-2');
    latestNode.focus();
    await user.keyboard('{ArrowLeft}');

    await waitFor(() => {
      expect(useAppStore.getState().activeIterationId).toBe('iter-1');
    });

    expect(screen.getByTestId('iteration-timeline-summary')).toHaveTextContent('Step 1/2');
    expect(screen.getByTestId('iteration-timeline-node-iter-1')).toHaveAttribute('aria-current', 'step');
  });

  it('toggles comparison for the selected step and marks compared nodes', async () => {
    const user = userEvent.setup();
    seedIterationPath();

    render(<IterationTimeline />);

    // One word toggle in the header acts on the selected step.
    await user.click(screen.getByTestId('iteration-timeline-node-iter-1'));
    await user.click(screen.getByRole('button', { name: 'Compare iteration step 1' }));

    expect(useAppStore.getState().comparisonIds).toEqual(['iter-1']);
    expect(screen.getByTestId('iteration-timeline-node-iter-1')).toHaveAttribute('data-compare-selected', 'true');
    const toggle = screen.getByRole('button', { name: 'Remove from comparison' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent('Compared');
  });

  it('marks steps with words and LEDs, never icons', () => {
    seedIterationPath();

    const { container } = render(<IterationTimeline />);

    expect(container.querySelector('svg')).toBeNull();
  });
});
