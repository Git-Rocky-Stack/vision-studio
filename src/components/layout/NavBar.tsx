import { memo, useEffect, useRef } from 'react';
import { useAppStore } from '@/store/appStore';
import { segmentClass } from '@/components/ui/segment';
import type { ActiveTab } from '@/types/navigation';
import { WORKSPACE_TAB_LABELS } from './workspaceTabs';

// ---------------------------------------------------------------------------
// Tab definitions
// ---------------------------------------------------------------------------

interface NavBarTabDef {
  id: ActiveTab;
  label: string;
  cluster: 'create' | 'library';
}

const defineTab = (id: ActiveTab, cluster: NavBarTabDef['cluster']): NavBarTabDef => ({
  id,
  label: WORKSPACE_TAB_LABELS[id],
  cluster,
});

const navBarTabs: NavBarTabDef[] = [
  defineTab('generate', 'create'),
  defineTab('canvas', 'create'),
  defineTab('story', 'create'),
  defineTab('workflows', 'create'),
  defineTab('assets', 'library'),
  defineTab('collections', 'library'),
  defineTab('foundry', 'library'),
  defineTab('settings', 'library'),
];

const createTabs = navBarTabs.filter((t) => t.cluster === 'create');
const libraryTabs = navBarTabs.filter((t) => t.cluster === 'library');

// ---------------------------------------------------------------------------
// NavBar component
// ---------------------------------------------------------------------------

/**
 * Workspace navigation, in words, in the header.
 *
 * It was a 56px rail of icon-only pads whose names lived in hover tooltips, so
 * the major sections of the app could not be read at a glance and the focused
 * pad's tooltip sat over the panel title after every switch. The app ships no
 * icons: each workspace is named, in the same segment treatment every other
 * tab strip uses, and the rail's column goes back to the workspace.
 */
export const NavBar = memo(function NavBar() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  // Focus follows the activated tab on the next frame, once it re-renders. A
  // newer activation (or unmounting) cancels a pending move, so a stale frame
  // can never pull focus onto a tab the user has already left.
  const focusFrameRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    },
    [],
  );
  const focusTab = (tabId: ActiveTab) => {
    if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    focusFrameRef.current = window.requestAnimationFrame(() => {
      focusFrameRef.current = null;
      const tab = document.querySelector<HTMLButtonElement>(`[data-testid="nav-${tabId}"]`);
      const focused = document.activeElement;
      // Focus may have gone on since the click, into the prompt for example.
      if (focused === document.body || tab?.closest('nav')?.contains(focused)) tab?.focus();
    });
  };

  const activateTab = (tabId: ActiveTab) => {
    setActiveTab(tabId);
    focusTab(tabId);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: NavBarTabDef) => {
    const currentIndex = navBarTabs.findIndex((item) => item.id === tab.id);
    const lastIndex = navBarTabs.length - 1;
    let nextIndex: number;

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        nextIndex = currentIndex === lastIndex ? 0 : currentIndex + 1;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        nextIndex = currentIndex === 0 ? lastIndex : currentIndex - 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = lastIndex;
        break;
      default:
        return;
    }

    event.preventDefault();
    activateTab(navBarTabs[nextIndex].id);
  };

  const renderTab = (tab: NavBarTabDef) => {
    const isActive = activeTab === tab.id;

    return (
      <button
        key={tab.id}
        type="button"
        data-testid={`nav-${tab.id}`}
        data-active={isActive || undefined}
        role="tab"
        aria-selected={isActive}
        tabIndex={isActive ? 0 : -1}
        onClick={() => activateTab(tab.id)}
        onKeyDown={(event) => handleTabKeyDown(event, tab)}
        className={segmentClass(isActive, 'h-8 px-3')}
      >
        {tab.label}
      </button>
    );
  };

  return (
    <nav aria-label="Workspace" className="flex min-w-0 items-center gap-3">
      <div
        aria-label="Primary workspace tabs"
        className="flex items-center gap-1"
        role="tablist"
        aria-orientation="horizontal"
      >
        {createTabs.map(renderTab)}
      </div>

      {/* Machined score line between the making and the library workspaces */}
      <div role="separator" aria-orientation="vertical" className="h-5 w-px flex-shrink-0 bg-border-hover" />

      <div
        aria-label="Secondary workspace tabs"
        className="flex items-center gap-1"
        role="tablist"
        aria-orientation="horizontal"
      >
        {libraryTabs.map(renderTab)}
      </div>
    </nav>
  );
});
