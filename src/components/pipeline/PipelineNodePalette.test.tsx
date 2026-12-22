import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RUNNABLE_STEP_TYPES } from '@/features/pipeline/runPipelineExecution';
import { useAppStore } from '@/store/appStore';
import { PipelineNodePalette } from './PipelineNodePalette';

describe('PipelineNodePalette', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });
  afterEach(cleanup);

  it('offers exactly the step types a pipeline can run', () => {
    const onAddStep = vi.fn();
    render(<PipelineNodePalette onAddStep={onAddStep} />);

    const offered = screen.getAllByRole('button').map((button) => {
      fireEvent.click(button);
      return onAddStep.mock.lastCall?.[0];
    });

    expect([...offered].sort()).toEqual([...RUNNABLE_STEP_TYPES].sort());
    expect(offered).not.toContain('custom');
    expect(screen.queryByText('Custom')).toBeNull();
  });
});
