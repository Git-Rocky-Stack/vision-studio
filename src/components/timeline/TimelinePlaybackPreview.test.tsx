import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';

import { TimelinePlaybackPreview } from './TimelinePlaybackPreview';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

function seedSequence() {
  const state = useAppStore.getState();
  const project = state.createProject('Playback Project');
  const sequence = state.ensureTimelineSequenceForProject(project.id, { fps: 10 })!;
  const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;

  return { state, sequence, track };
}

describe('TimelinePlaybackPreview', () => {
  let animationTime = 0;

  beforeEach(() => {
    resetStore();
    animationTime = 0;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      window.setTimeout(() => {
        animationTime += 16;
        callback(animationTime);
      }, 16),
    );
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => {
      window.clearTimeout(handle);
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders the resolved image clip output for the active sequence', () => {
    const { state, sequence, track } = seedSequence();

    state.upsertMediaAsset({
      id: 'image-1',
      name: 'Hero still',
      type: 'image',
      source: 'generated',
      path: 'C:/vision-studio/outputs/hero.png',
      previewUrl: 'C:/vision-studio/outputs/hero.png',
      thumbnailUrl: 'C:/vision-studio/outputs/hero-thumb.png',
      posterUrl: 'C:/vision-studio/outputs/hero.png',
      metadata: {},
      createdAt: '2026-04-23T00:00:00.000Z',
    });

    state.createTimelineClip({
      trackId: track.id,
      mediaAssetId: 'image-1',
      startMs: 0,
      durationMs: 2000,
      label: 'Hero still',
    });
    state.setActiveTimelineSequence(sequence.id);

    render(<TimelinePlaybackPreview />);

    expect(screen.getByTestId('timeline-playback-preview')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Timeline playback layer 1' })).toBeInTheDocument();
    expect(screen.getByText(sequence.name)).toBeInTheDocument();
  });

  it('advances the playhead while playback is running', () => {
    const { state, sequence, track } = seedSequence();

    state.upsertMediaAsset({
      id: 'image-1',
      name: 'Hero still',
      type: 'image',
      source: 'generated',
      path: 'C:/vision-studio/outputs/hero.png',
      previewUrl: 'C:/vision-studio/outputs/hero.png',
      thumbnailUrl: 'C:/vision-studio/outputs/hero-thumb.png',
      posterUrl: 'C:/vision-studio/outputs/hero.png',
      metadata: {},
      createdAt: '2026-04-23T00:00:00.000Z',
    });

    state.createTimelineClip({
      trackId: track.id,
      mediaAssetId: 'image-1',
      startMs: 0,
      durationMs: 3000,
      label: 'Hero still',
    });
    state.setActiveTimelineSequence(sequence.id);
    useAppStore.getState().timelinePlay();

    render(<TimelinePlaybackPreview />);

    act(() => {
      vi.advanceTimersByTime(220);
    });

    expect(useAppStore.getState().playState).toBe('playing');
    expect(useAppStore.getState().currentTime).toBeGreaterThanOrEqual(100);
  });

  it('loops inside the configured play range when timeline looping is enabled', () => {
    const { state, sequence, track } = seedSequence();

    state.upsertMediaAsset({
      id: 'video-1',
      name: 'Loop clip',
      type: 'video',
      source: 'generated',
      path: 'C:/vision-studio/outputs/loop.mp4',
      previewUrl: 'C:/vision-studio/outputs/loop.mp4',
      thumbnailUrl: 'C:/vision-studio/outputs/loop.jpg',
      posterUrl: 'C:/vision-studio/outputs/loop.jpg',
      durationMs: 4000,
      fps: 10,
      metadata: {},
      createdAt: '2026-04-23T00:00:00.000Z',
    });

    state.createTimelineClip({
      trackId: track.id,
      mediaAssetId: 'video-1',
      startMs: 0,
      durationMs: 2000,
      sourceInMs: 0,
      sourceOutMs: 2000,
      label: 'Loop clip',
    });
    state.setActiveTimelineSequence(sequence.id);
    state.setTimelineSequencePlayRange(sequence.id, { startMs: 1000, endMs: 1200 });
    state.seekTo(1100);
    state.toggleTimelineLoop();

    render(<TimelinePlaybackPreview />);

    act(() => {
      useAppStore.getState().timelinePlay();
      vi.advanceTimersByTime(350);
    });

    const loopedTime = useAppStore.getState().currentTime;
    expect(loopedTime).toBeGreaterThanOrEqual(1000);
    expect(loopedTime).toBeLessThan(1200);
  });

  // The title bar is the first row of a column, not an overlay: there is
  // nothing behind it for a backdrop filter to blur.
  it('does not blur the title bar, which overlays nothing', () => {
    const { state, sequence } = seedSequence();
    state.setActiveTimelineSequence(sequence.id);

    render(<TimelinePlaybackPreview />);

    const titleBar = screen.getByTestId('timeline-playback-preview').firstElementChild;
    expect(titleBar?.className).not.toContain('backdrop-blur');
  });

  it('does not raise a playback warning on a timeline that has no clips', () => {
    const { state, sequence } = seedSequence();
    state.setActiveTimelineSequence(sequence.id);

    render(<TimelinePlaybackPreview />);

    // An empty timeline is the starting state of every project, not a fault.
    expect(screen.getByText('No active program output')).toBeInTheDocument();
    expect(screen.queryByText('Playback warning')).not.toBeInTheDocument();
  });

  describe('wipe and zoom transitions', () => {
    /** Clip A (0-2s) leaves into clip B (2-4s) over A's last 500 ms; playhead mid-way. */
    function seedTransition(type: 'wipe-left' | 'wipe-right' | 'zoom') {
      const { state, sequence, track } = seedSequence();
      for (const id of ['image-a', 'image-b']) {
        state.upsertMediaAsset({
          id,
          name: id,
          type: 'image',
          source: 'generated',
          path: `C:/vision-studio/outputs/${id}.png`,
          previewUrl: `C:/vision-studio/outputs/${id}.png`,
          thumbnailUrl: `C:/vision-studio/outputs/${id}.png`,
          posterUrl: null,
          metadata: {},
          createdAt: '2026-04-23T00:00:00.000Z',
        });
      }
      state.createTimelineClip({
        trackId: track.id,
        mediaAssetId: 'image-a',
        startMs: 0,
        durationMs: 2000,
        label: 'A',
        transitionOut: { type, durationMs: 500 },
      });
      state.createTimelineClip({ trackId: track.id, mediaAssetId: 'image-b', startMs: 2000, durationMs: 2000, label: 'B' });
      state.setActiveTimelineSequence(sequence.id);
      state.seekTo(1750);
    }

    it('reveals the incoming clip from the right edge on a Wipe Left', () => {
      seedTransition('wipe-left');
      render(<TimelinePlaybackPreview />);

      expect(screen.queryByText('Playback warning')).not.toBeInTheDocument();
      expect(screen.getByTestId('timeline-playback-layer-1').style.clipPath).toBe('');
      expect(screen.getByTestId('timeline-playback-layer-2').style.clipPath).toBe('inset(0px 0% 0px 50%)');
    });

    it('reveals the incoming clip from the left edge on a Wipe Right', () => {
      seedTransition('wipe-right');
      render(<TimelinePlaybackPreview />);

      expect(screen.getByTestId('timeline-playback-layer-2').style.clipPath).toBe('inset(0px 50% 0px 0%)');
    });

    it('grows the outgoing clip over the incoming one on a Zoom', () => {
      seedTransition('zoom');
      render(<TimelinePlaybackPreview />);

      expect(screen.queryByText('Playback warning')).not.toBeInTheDocument();
      const outgoing = screen.getByTestId('timeline-playback-layer-2');
      expect(outgoing.style.transform).toBe('scale(1.5)');
      expect(outgoing.style.opacity).toBe('0.5');
      expect(screen.getByTestId('timeline-playback-layer-1').style.transform).toBe('');
    });
  });

  describe('in Story mode', () => {
    /** Two 1s scenes: the storyboard runs 2s whatever the sequence holds. */
    function seedStoryboard() {
      const state = useAppStore.getState();
      const project = state.createProject('Story Playback');
      state.setActiveProject(project.id);
      for (let i = 0; i < 2; i++) useAppStore.getState().addScene(project.id);
      // Written directly: updateScene does not take metadata changes.
      useAppStore.setState((current) => ({
        projects: current.projects.map((item) =>
          item.id === project.id
            ? { ...item, scenes: item.scenes.map((scene) => ({ ...scene, metadata: { ...scene.metadata, duration: 1000 } })) }
            : item,
        ),
      }));
      useAppStore.getState().setTimelineMode('storyboard');
      return project;
    }

    it('plays a storyboard with no sequence to the end of its last scene, then stops', () => {
      seedStoryboard();
      render(<TimelinePlaybackPreview />);

      act(() => {
        useAppStore.getState().timelinePlay();
      });
      act(() => {
        vi.advanceTimersByTime(3000);
      });

      expect(useAppStore.getState().playState).toBe('paused');
      expect(useAppStore.getState().currentTime).toBe(2000);
    });

    it('stops at the end of the last scene even when the active sequence runs longer', () => {
      const project = seedStoryboard();
      const sequence = useAppStore.getState().ensureTimelineSequenceForProject(project.id, { fps: 10 })!;
      useAppStore.setState((state) => ({
        activeTimelineSequenceId: sequence.id,
        timelineSequences: state.timelineSequences.map((item) =>
          item.id === sequence.id ? { ...item, durationMs: 10_000 } : item,
        ),
      }));
      render(<TimelinePlaybackPreview />);

      act(() => {
        useAppStore.getState().timelinePlay();
      });
      act(() => {
        vi.advanceTimersByTime(3000);
      });

      expect(useAppStore.getState().playState).toBe('paused');
      expect(useAppStore.getState().currentTime).toBe(2000);
    });

    it('loops back to the first scene at the end of the last when loop is on', () => {
      seedStoryboard();
      useAppStore.getState().toggleTimelineLoop();
      render(<TimelinePlaybackPreview />);

      act(() => {
        useAppStore.getState().timelinePlay();
      });
      act(() => {
        vi.advanceTimersByTime(2500);
      });

      expect(useAppStore.getState().playState).toBe('playing');
      expect(useAppStore.getState().currentTime).toBeGreaterThan(0);
      expect(useAppStore.getState().currentTime).toBeLessThan(2000);
    });
  });

  it('still warns when the timeline has clips but none sits under the playhead', () => {
    const { state, sequence, track } = seedSequence();

    state.upsertMediaAsset({
      id: 'image-late',
      name: 'Late still',
      type: 'image',
      source: 'generated',
      path: 'C:/vision-studio/outputs/late.png',
      previewUrl: 'C:/vision-studio/outputs/late.png',
      thumbnailUrl: 'C:/vision-studio/outputs/late-thumb.png',
      posterUrl: 'C:/vision-studio/outputs/late.png',
      metadata: {},
      createdAt: '2026-04-23T00:00:00.000Z',
    });
    state.createTimelineClip({
      trackId: track.id,
      mediaAssetId: 'image-late',
      startMs: 2000,
      durationMs: 2000,
      label: 'Late still',
    });
    state.setActiveTimelineSequence(sequence.id);
    state.seekTo(0);

    render(<TimelinePlaybackPreview />);

    expect(screen.getByText('Playback warning')).toBeInTheDocument();
    expect(
      screen.getByText('No visible clip is active at the requested playhead time.'),
    ).toBeInTheDocument();
  });
});
