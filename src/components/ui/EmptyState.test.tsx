import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { EmptyState } from './EmptyState';

afterEach(cleanup);

describe('EmptyState', () => {
  it('states what is missing and what to do about it', () => {
    render(
      <EmptyState title="No assets yet" description="Generate something to see it here.">
        <button type="button">Open Generate</button>
      </EmptyState>,
    );

    const state = screen.getByTestId('empty-state');
    expect(within(state).getByText('No assets yet')).toHaveClass('type-section');
    expect(within(state).getByText('Generate something to see it here.')).toBeInTheDocument();
    expect(within(state).getByRole('button', { name: 'Open Generate' })).toBeInTheDocument();
  });

  // Words only: the title carries the state, with no icon tile above it.
  it('draws no icon and no tile', () => {
    render(<EmptyState title="No assets yet" />);

    const state = screen.getByTestId('empty-state');
    expect(state.querySelector('svg')).toBeNull();
    expect(state.querySelector('.raised-control')).toBeNull();
    expect(state.firstElementChild).toHaveTextContent('No assets yet');
  });

  it('renders no empty rows when there is no description or action', () => {
    render(<EmptyState title="No iterations yet" />);

    const state = screen.getByTestId('empty-state');
    expect(state.querySelectorAll('p')).toHaveLength(1);
    expect(state.querySelector('[data-empty-state-actions]')).toBeNull();
  });

  // A title is not a heading unless the host says where it sits in the outline.
  it('renders its title as a paragraph by default and as the heading it is told to be', () => {
    const { rerender } = render(<EmptyState title="No project open" />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();

    rerender(<EmptyState title="No project open" titleAs="h2" />);
    expect(screen.getByRole('heading', { level: 2, name: 'No project open' })).toBeInTheDocument();
  });

  it('holds its description to a readable measure', () => {
    render(<EmptyState title="t" description="d" />);

    expect(screen.getByText('d').className).toMatch(/max-w-\[\d+ch\]/);
  });

  it('has a compact size for short strips that keeps the description in view', () => {
    render(<EmptyState title="t" description="d" size="compact" />);

    const root = screen.getByTestId('empty-state');
    expect(root.className).toContain('py-3');
    // A one-sentence hint stays on one line in a short strip (the timeline's
    // track area clipped the wrapped second line of a 42ch measure).
    expect(screen.getByText('d').className).toContain('max-w-[72ch]');
    expect(screen.getByText('d').className).not.toContain('max-w-[42ch]');
  });

  // "Open a project with a timeline to preview it" left "here." alone on
  // its own line. Pretty wrapping keeps the last line from being one word.
  it('wraps its description without a one-word last line', () => {
    render(<EmptyState title="t" description="d" />);
    expect(screen.getByText('d')).toHaveClass('text-pretty');
  });
});
