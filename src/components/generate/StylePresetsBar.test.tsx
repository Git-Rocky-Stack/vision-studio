import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';
import { CUSTOM_STYLE_COLOR, StylePresetsBar } from './StylePresetsBar';

describe('StylePresetsBar', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });
  afterEach(cleanup);

  function openAdd() {
    fireEvent.click(screen.getByRole('button', { name: 'Add style preset' }));
  }

  it('adds a custom style from the name and modifier popover', () => {
    const onToggle = vi.fn();
    render(<StylePresetsBar activePresets={[]} onTogglePreset={onToggle} />);
    openAdd();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Moody neon' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Prompt modifier' }), {
      target: { value: 'neon lighting, wet streets' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Style' }).at(-1)!);

    const custom = useAppStore.getState().customStylePresets;
    expect(custom).toEqual([
      expect.objectContaining({ name: 'Moody neon', modifier: 'neon lighting, wet streets', isCustom: true, color: CUSTOM_STYLE_COLOR }),
    ]);
    // The new style shows in an expanded Custom group and toggles like any other.
    fireEvent.click(screen.getByRole('button', { name: 'Style: Moody neon' }));
    expect(onToggle).toHaveBeenCalledWith(custom[0].id, 'neon lighting, wet streets');
  });

  // The popover's Escape used to reach the window unclaimed, so the review
  // dock drawer (and any other workspace Escape) closed with it.
  it('claims the Escape that closes the add popover, so the workspace behind ignores it', async () => {
    const user = userEvent.setup();
    const workspaceEscape = vi.fn();
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isWorkspaceShortcutBlocked(event)) workspaceEscape();
    };
    window.addEventListener('keydown', onWindowKeyDown);
    try {
      render(<StylePresetsBar activePresets={[]} onTogglePreset={vi.fn()} />);
      await user.click(screen.getByRole('button', { name: 'Add style preset' }));
      expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog', { name: 'New style' })).toBeNull();
      expect(workspaceEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
    }
  });

  it('refuses an empty or duplicate style with a reason', () => {
    render(<StylePresetsBar activePresets={[]} onTogglePreset={vi.fn()} />);
    openAdd();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Style' }).at(-1)!);
    expect(screen.getByRole('alert')).toHaveTextContent('needs a name');

    const existing = useAppStore.getState().stylePresets[0];
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: existing.name } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Prompt modifier' }), { target: { value: 'x' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Style' }).at(-1)!);
    expect(screen.getByRole('alert')).toHaveTextContent('already exists');
    expect(useAppStore.getState().customStylePresets).toHaveLength(0);
  });

  it('fills a selected chip even when its colour is a token, not a hex', () => {
    useAppStore.setState({
      customStylePresets: [
        { id: 'c1', name: 'Tokened', modifier: 'm', color: 'var(--color-feature-03)', category: 'creative', isCustom: true },
      ],
    });
    render(<StylePresetsBar activePresets={['c1']} onTogglePreset={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Custom styles' }));
    const chip = screen.getByRole('button', { name: 'Style: Tokened' });
    expect(chip.getAttribute('style')).not.toContain('NaN');
    expect(chip.getAttribute('style')).toContain('color-mix(in srgb, var(--color-feature-03) 9%, transparent)');
  });

  it('opens a category with a word, not a chevron', () => {
    const { container } = render(<StylePresetsBar activePresets={[]} onTogglePreset={vi.fn()} />);
    const header = screen.getByRole('button', { name: 'Cinematic styles' });

    expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(header).toHaveTextContent('Show');
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(header).toHaveTextContent('Hide');
    expect(container.querySelector('svg')).toBeNull();
  });

  describe('removing a custom style', () => {
    function openRemove(activePresets: string[]) {
      const onTogglePreset = vi.fn();
      useAppStore.setState({
        customStylePresets: [{ id: 'c1', name: 'Mine', modifier: 'm', color: CUSTOM_STYLE_COLOR, category: 'creative', isCustom: true }],
      });
      render(<StylePresetsBar activePresets={activePresets} onTogglePreset={onTogglePreset} />);
      fireEvent.click(screen.getByRole('button', { name: 'Custom styles' }));
      fireEvent.click(screen.getByRole('button', { name: 'Remove style Mine' }));
      return onTogglePreset;
    }

    it('asks first, and keeps the style on cancel', () => {
      openRemove([]);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(useAppStore.getState().customStylePresets).toHaveLength(1);
    });

    it('removes it once confirmed', () => {
      const onTogglePreset = openRemove([]);
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
      expect(useAppStore.getState().customStylePresets).toHaveLength(0);
      expect(onTogglePreset).not.toHaveBeenCalled();
    });

    it('takes the wording of an applied style out of the prompt too', () => {
      const onTogglePreset = openRemove(['c1']);
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
      expect(onTogglePreset).toHaveBeenCalledWith('c1', 'm');
      expect(useAppStore.getState().customStylePresets).toHaveLength(0);
    });
  });
});
