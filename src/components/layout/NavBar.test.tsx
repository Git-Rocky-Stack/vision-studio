import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/appStore';

import { NavBar } from './NavBar';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

describe('NavBar', () => {
  beforeEach(() => {
    resetStore();
  });

  afterEach(cleanup);

  // The rail was icon-only pads named in tooltips. Every workspace is now a
  // word you can read at a glance, and nothing in the bar is an icon.
  it('names every workspace in words, with no icons', () => {
    const { container } = render(<NavBar />);

    for (const name of ['Generate', 'Canvas', 'Story', 'Workflows', 'Assets', 'Collections', 'Foundry', 'Settings']) {
      expect(screen.getByRole('tab', { name })).toHaveTextContent(name);
    }
    expect(container.querySelector('svg')).toBeNull();
  });

  it('uses the shared segment treatment for its tabs', () => {
    render(<NavBar />);

    expect(screen.getByRole('tab', { name: 'Generate' })).toHaveClass('vs-segment', 'selected-cap');
    expect(screen.getByRole('tab', { name: 'Canvas' })).toHaveClass('vs-segment');
    expect(screen.getByRole('tab', { name: 'Canvas' })).not.toHaveClass('selected-cap');
  });

  it('highlights the active tab with data-active="true"', () => {
    useAppStore.setState({ activeTab: 'canvas' });
    render(<NavBar />);

    const canvasButton = screen.getByRole('tab', { name: 'Canvas' });
    expect(canvasButton).toHaveAttribute('data-active', 'true');

    // Other tabs should NOT have data-active
    const generateButton = screen.getByRole('tab', { name: 'Generate' });
    expect(generateButton).not.toHaveAttribute('data-active');
  });

  it('switches tab on click and updates store', async () => {
    const user = userEvent.setup();
    render(<NavBar />);

    // Default is 'generate'
    expect(useAppStore.getState().activeTab).toBe('generate');

    await user.click(screen.getByRole('tab', { name: 'Workflows' }));

    expect(useAppStore.getState().activeTab).toBe('workflows');
  });

  it('does not take focus back from a field focused right after the click', async () => {
    render(
      <>
        <NavBar />
        <textarea aria-label="Prompt" />
      </>,
    );

    // Not user.click: it waits long enough for the frame to pass.
    fireEvent.click(screen.getByRole('tab', { name: 'Generate' }));
    screen.getByLabelText('Prompt').focus();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    expect(screen.getByLabelText('Prompt')).toHaveFocus();
  });

  it('sets the default sub-mode when switching tabs', async () => {
    const user = userEvent.setup();
    render(<NavBar />);

    // Switching to 'story' should set sub-mode to 'storyboard'
    await user.click(screen.getByRole('tab', { name: 'Story' }));

    expect(useAppStore.getState().activeTab).toBe('story');
    expect(useAppStore.getState().activeSubMode).toBe('storyboard');

    // Switching to 'canvas' should set sub-mode to null
    await user.click(screen.getByRole('tab', { name: 'Canvas' }));

    expect(useAppStore.getState().activeTab).toBe('canvas');
    expect(useAppStore.getState().activeSubMode).toBeNull();
  });

  it('activates the Foundry tab on click with no sub-mode', async () => {
    const user = userEvent.setup();
    render(<NavBar />);

    await user.click(screen.getByRole('tab', { name: 'Foundry' }));

    expect(useAppStore.getState().activeTab).toBe('foundry');
    expect(useAppStore.getState().activeSubMode).toBeNull();
  });

  it('renders the library cluster after the divider', () => {
    render(<NavBar />);

    const separator = screen.getByRole('separator');
    expect(separator).toBeInTheDocument();

    // Assets and Settings should appear in the bottom cluster
    const assetsButton = screen.getByRole('tab', { name: 'Assets' });
    const settingsButton = screen.getByRole('tab', { name: 'Settings' });

    // Both should exist in the document
    expect(assetsButton).toBeInTheDocument();
    expect(settingsButton).toBeInTheDocument();

    // The separator sits between the making and the library workspaces.
    expect(separator.compareDocumentPosition(assetsButton)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it('is one navigation landmark holding both tab lists', () => {
    render(<NavBar />);

    const nav = screen.getByRole('navigation', { name: 'Workspace' });
    expect(within(nav).getByRole('tablist', { name: 'Primary workspace tabs' })).toBeInTheDocument();
    expect(within(nav).getByRole('tablist', { name: 'Secondary workspace tabs' })).toBeInTheDocument();
    // The tab lists are not navigation landmarks of their own.
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
  });

  it('exposes workspace tabs with selected state instead of current-page navigation state', () => {
    useAppStore.setState({ activeTab: 'canvas' });
    render(<NavBar />);

    expect(screen.getByRole('tablist', { name: 'Primary workspace tabs' })).toBeInTheDocument();

    const canvasTab = screen.getByRole('tab', { name: 'Canvas' });
    expect(canvasTab).toHaveAttribute('aria-selected', 'true');
    expect(canvasTab).not.toHaveAttribute('aria-current');

    expect(screen.getByRole('tab', { name: 'Generate' })).toHaveAttribute('aria-selected', 'false');
  });

  it('moves between workspace tabs with arrow keys', async () => {
    const user = userEvent.setup();
    render(<NavBar />);

    const generateTab = screen.getByRole('tab', { name: 'Generate' });
    generateTab.focus();

    await user.keyboard('{ArrowDown}');

    expect(useAppStore.getState().activeTab).toBe('canvas');
    // Focus moves on the next animation frame, after the tab re-renders. The
    // synchronous persist write used to delay the assertion long enough for
    // that frame to land; now that writes are debounced it has to be awaited.
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Canvas' })).toHaveFocus());
  });
});
