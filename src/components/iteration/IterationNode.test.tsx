import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAppStore } from '@/store/appStore';
import type { IterationNode as IterationNodeType } from '@/types/iteration';
import { IterationNode } from './IterationNode';

const INTERACTIVE = 'button, [role="button"], a[href], input, select, textarea, [tabindex]';

function makeNode(overrides: Partial<IterationNodeType> = {}): IterationNodeType {
  return {
    id: 'iter-1',
    parentId: null,
    branchId: 'branch-1',
    childrenIds: [],
    generationJob: {
      id: 'iter-1',
      type: 'image',
      status: 'completed',
      progress: 100,
      params: { prompt: 'a lighthouse at dusk' },
      createdAt: new Date(),
    },
    thumbnail: '',
    settingsDiff: null,
    createdAt: Date.now(),
    isPinned: false,
    note: '',
    ...overrides,
  };
}

describe('IterationNode', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });
  afterEach(cleanup);

  // The node used to be a role="button" holding the Compare and Pin buttons:
  // nested controls are invalid, and its Enter / Space handler ran for keys
  // pressed on those buttons, selecting the node instead.
  it('nests no interactive element inside another', () => {
    const { container } = render(<IterationNode node={makeNode()} onClick={vi.fn()} onPin={vi.fn()} />);
    const controls = Array.from(container.querySelectorAll<HTMLElement>(INTERACTIVE));
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(control.querySelector(INTERACTIVE)).toBeNull();
    }
  });

  it('selects the iteration from its own button with Enter and Space', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<IterationNode node={makeNode()} isActive onClick={onClick} onPin={vi.fn()} />);

    const select = screen.getByRole('button', { name: /a lighthouse at dusk/ });
    expect(select).toHaveAttribute('aria-pressed', 'true');
    select.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(onClick).toHaveBeenCalledTimes(2);
    expect(onClick).toHaveBeenCalledWith('iter-1');
  });

  it('pins with Enter on Pin without selecting the iteration', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onPin = vi.fn();
    render(<IterationNode node={makeNode()} onClick={onClick} onPin={onPin} />);

    screen.getByRole('button', { name: 'Pin iteration' }).focus();
    await user.keyboard('{Enter}');

    expect(onPin).toHaveBeenCalledWith('iter-1');
    expect(onClick).not.toHaveBeenCalled();
  });

  it('adds to comparison with Space on Compare without selecting the iteration', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const node = makeNode();
    // Comparison only holds iterations the store knows about.
    useAppStore.getState().addIteration({ job: node.generationJob, parentId: null, thumbnail: '' });
    render(<IterationNode node={node} onClick={onClick} onPin={vi.fn()} />);

    screen.getByRole('button', { name: 'Compare iteration' }).focus();
    await user.keyboard(' ');

    expect(useAppStore.getState().comparisonIds).toEqual(['iter-1']);
    expect(onClick).not.toHaveBeenCalled();
  });
});
