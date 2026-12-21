import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { Profiler } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/appStore';
import { EditPropertiesPanel } from './EditPropertiesPanel';

describe('EditPropertiesPanel', () => {
  beforeEach(() => {
    cleanup();
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  it('renders the initial adjustment tab without a runtime initialization error', () => {
    expect(() => render(<EditPropertiesPanel />)).not.toThrow();

    expect(screen.getByRole('tab', { name: /adjust/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('No layers')).not.toBeInTheDocument();
  });

  it('switches to the control inspector when an active canvas control layer exists', async () => {
    const state = useAppStore.getState();
    const project = state.createProject('Canvas controls');
    const scene = state.addScene(project.id, { name: 'Shot 1' });

    state.setActiveProject(project.id);
    state.setActiveScene(scene.id);
    state.createCanvasControlLayer(scene.id, { name: 'Guide layer' });

    render(<EditPropertiesPanel />);

    await waitFor(() => {
      expect(screen.getByTestId('canvas-control-layer-properties')).toBeInTheDocument();
    });

    expect(screen.getByRole('tab', { name: /control/i })).toHaveAttribute('aria-selected', 'true');
  });

  describe('region tab sync', () => {
    function seedRegion() {
      const state = useAppStore.getState();
      const project = state.createProject('Regions');
      const scene = state.addScene(project.id, { name: 'Shot 1' });
      state.setActiveProject(project.id);
      state.setActiveScene(scene.id);
      return useAppStore.getState().createRegionLock(scene.id, 'frame-1', { name: 'Region 1' });
    }

    it('lets the user leave the Region tab while a region is selected', async () => {
      const lock = seedRegion();
      useAppStore.setState({ regionMode: true, activeRegionId: lock.id });
      render(<EditPropertiesPanel />);
      await waitFor(() =>
        expect(screen.getByRole('tab', { name: /region/i })).toHaveAttribute('aria-selected', 'true'),
      );

      await act(async () => {
        screen.getByRole('tab', { name: /adjust/i }).click();
      });

      expect(screen.getByRole('tab', { name: /adjust/i })).toHaveAttribute('aria-selected', 'true');
      expect(useAppStore.getState().regionMode).toBe(false);
    });

    it('turns region mode off when the panel unmounts (leaving the Canvas tab)', async () => {
      const lock = seedRegion();
      useAppStore.setState({ regionMode: true, activeRegionId: lock.id });
      const { unmount } = render(<EditPropertiesPanel />);
      await waitFor(() =>
        expect(screen.getByRole('tab', { name: /region/i })).toHaveAttribute('aria-selected', 'true'),
      );
      unmount();
      expect(useAppStore.getState().regionMode).toBe(false);
    });

    it('opens the Region tab, keeping the selection, when region mode is turned on elsewhere', async () => {
      const lock = seedRegion();
      render(<EditPropertiesPanel />);
      expect(screen.getByRole('tab', { name: /adjust/i })).toHaveAttribute('aria-selected', 'true');

      await act(async () => {
        useAppStore.setState({ regionMode: true, activeRegionId: lock.id });
      });

      await waitFor(() =>
        expect(screen.getByRole('tab', { name: /region/i })).toHaveAttribute('aria-selected', 'true'),
      );
      expect(useAppStore.getState().regionMode).toBe(true);
      expect(useAppStore.getState().activeRegionId).toBe(lock.id);
    });
  });

  // Same defect class EditCanvas was fixed for: this panel derived the active
  // region lock, the active scene and the active control layer by hand from a
  // `projects` array subscription. Every project writer rebuilds `projects`
  // wholesale (projectSlice.ts:715), so a new array identity reached useShallow
  // on writes with nothing to do with this panel -- renaming another project,
  // writing a region on another scene -- and re-rendered the whole inspector,
  // including the filter grid and every slider under it.
  describe('render isolation from unrelated project state', () => {
    function seedActiveRegion() {
      const state = useAppStore.getState();
      const active = state.createProject('Active');
      const scene = state.addScene(active.id, { name: 'Shot 1' });
      state.setActiveProject(active.id);
      state.setActiveScene(scene.id);
      const lock = useAppStore.getState().createRegionLock(scene.id, 'frame-1', { name: 'Region 1' });
      useAppStore.setState({ regionMode: true, activeRegionId: lock.id });
      const unrelated = useAppStore.getState().createProject('Unrelated');
      return { sceneId: scene.id, lockId: lock.id, unrelatedId: unrelated.id };
    }

    function renderCounted() {
      let commits = 0;
      render(
        <Profiler id="edit-properties" onRender={() => { commits += 1; }}>
          <EditPropertiesPanel />
        </Profiler>,
      );
      return () => commits;
    }

    /**
     * Absorbs the one commit every subtree pays on its first post-mount store
     * notification, whatever changed.
     *
     * Measured, not assumed: writing `promptHistory` -- a field nothing in this
     * subtree subscribes to -- costs 1 commit the first time and 0 every time
     * after, and with that write done first an unrelated `updateProject` costs
     * 0 rather than 1. Counting from a cold mount therefore measured a
     * useSyncExternalStore snapshot settling, not a `projects` subscription,
     * and would have reported the defect as fixed at 1 commit either way.
     * Warming first is what makes the assertions below exact.
     */
    async function warmStoreSubscription(commits: () => number) {
      await act(async () => {
        useAppStore.setState({ promptHistory: useAppStore.getState().promptHistory });
      });
      await settleCommits(commits);
    }

    /**
     * Waits until no commit lands across two macrotask turns, so a late
     * commit from mount work (an image decode, a child effect) cannot fall
     * between the baseline read and the write under test. Under full-suite
     * load that late commit arrived after the baseline and failed the
     * isolation assertion although the panel was correctly isolated.
     */
    async function settleCommits(commits: () => number) {
      let stableTurns = 0;
      for (let turn = 0; turn < 50 && stableTurns < 2; turn += 1) {
        const before = commits();
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
        stableTurns = commits() === before ? stableTurns + 1 : 0;
      }
    }

    it('does not re-render when an unrelated project mutates', async () => {
      const { unrelatedId } = seedActiveRegion();
      const commits = renderCounted();
      await act(async () => {});

      // Sanity: the region inspector really is mounted, so we are counting
      // commits of the live panel rather than an early-returned placeholder.
      expect(screen.getByRole('tab', { name: /region/i })).toHaveAttribute('aria-selected', 'true');

      await warmStoreSubscription(commits);
      const baseline = commits();
      await act(async () => {
        useAppStore.getState().updateProject(unrelatedId, { name: 'Renamed' });
      });

      expect(commits()).toBe(baseline);
    });

    it('does not re-render when a region on another scene is written', async () => {
      const state = useAppStore.getState();
      const active = state.createProject('Active');
      const scene = state.addScene(active.id, { name: 'Shot 1' });
      const otherScene = useAppStore.getState().addScene(active.id, { name: 'Shot 2' });
      state.setActiveProject(active.id);
      state.setActiveScene(scene.id);
      const lock = useAppStore.getState().createRegionLock(scene.id, 'frame-1', { name: 'Region 1' });
      useAppStore.setState({ regionMode: true, activeRegionId: lock.id });

      const commits = renderCounted();
      await act(async () => {});

      await warmStoreSubscription(commits);
      const baseline = commits();
      await act(async () => {
        useAppStore.getState().createRegionLock(otherScene.id, 'frame-1', { name: 'Elsewhere' });
      });

      expect(commits()).toBe(baseline);
    });

    it('still re-renders when the active region lock itself changes', async () => {
      const { sceneId, lockId } = seedActiveRegion();
      const commits = renderCounted();
      await act(async () => {});

      const baseline = commits();
      await act(async () => {
        useAppStore.getState().updateRegionLock(sceneId, lockId, { name: 'Renamed region' });
      });

      expect(commits()).toBeGreaterThan(baseline);
    });

    it('still re-renders when the active scene itself changes', async () => {
      const state = useAppStore.getState();
      const active = state.createProject('Active');
      const scene = state.addScene(active.id, { name: 'Shot 1' });
      state.setActiveProject(active.id);
      state.setActiveScene(scene.id);
      state.createCanvasControlLayer(scene.id, { name: 'Guide layer' });

      const commits = renderCounted();
      await waitFor(() => {
        expect(screen.getByTestId('canvas-control-layer-properties')).toBeInTheDocument();
      });

      const baseline = commits();
      await act(async () => {
        useAppStore.getState().createCanvasControlLayer(scene.id, { name: 'Second layer' });
      });

      expect(commits()).toBeGreaterThan(baseline);
    });
  });
});
