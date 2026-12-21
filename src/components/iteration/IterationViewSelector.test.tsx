import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/appStore';

import { IterationViewSelector } from './IterationViewSelector';

describe('IterationViewSelector', () => {
  beforeEach(() => {
    useAppStore.setState({ ...useAppStore.getInitialState(), iterationView: 'panel' });
  });

  afterEach(cleanup);

  it('switches the iteration view with the shared segment', () => {
    render(<IterationViewSelector />);

    const overlay = screen.getByRole('tab', { name: 'Overlay' });
    expect(screen.getByRole('tab', { name: 'Panel' })).toHaveAttribute('aria-selected', 'true');
    expect(overlay).toHaveClass('vs-segment');

    fireEvent.click(overlay);
    expect(useAppStore.getState().iterationView).toBe('overlay');
  });

  // Beside the center view tabs, Panel / Timeline / Overlay needed a name.
  it('shows the History name only when labelled', () => {
    const { rerender } = render(<IterationViewSelector />);
    expect(screen.queryByText('History')).toBeNull();

    rerender(<IterationViewSelector labelled />);
    expect(screen.getByText('History')).toHaveClass('mono-label');
    expect(screen.getByRole('tablist', { name: 'Iteration view' })).toBeInTheDocument();
  });
});
