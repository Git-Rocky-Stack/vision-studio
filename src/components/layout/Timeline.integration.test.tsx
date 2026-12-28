import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Timeline } from './Timeline';
import { useAppStore } from '@/store/appStore';
import type { Keyframe } from '@/types/timeline';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

function seedProjectAndMedia() {
  const state = useAppStore.getState();
  const project = state.createProject('Timeline Board');
  state.setActiveProject(project.id);
  const sequence = state.ensureTimelineSequenceForProject(project.id)!;
  state.setActiveTimelineSequence(sequence.id);

  state.upsertMediaAsset({
    id: 'media-video',
    name: 'Launch Clip',
    type: 'video',
    source: 'generated',
    path: '/outputs/launch.mp4',
    previewUrl: '/outputs/launch.mp4',
    thumbnailUrl: '/outputs/launch.jpg',
    posterUrl: '/outputs/launch.jpg',
    durationMs: 4000,
    fps: 24,
    metadata: {},
    createdAt: '2026-04-22T00:00:00.000Z',
  });

  state.upsertMediaAsset({
    id: 'media-image',
    name: 'Product Still',
    type: 'image',
    source: 'imported',
    path: '/imports/product.png',
    previewUrl: '/imports/product.png',
    thumbnailUrl: '/imports/product.png',
    posterUrl: '/imports/product.png',
    metadata: {},
    createdAt: '2026-04-22T00:01:00.000Z',
  });

  state.upsertMediaAsset({
    id: 'media-audio',
    name: 'Music Bed',
    type: 'audio',
    source: 'imported',
    path: '/imports/music-bed.wav',
    previewUrl: 'file:///imports/music-bed.wav',
    thumbnailUrl: 'data:image/svg+xml;base64,audio',
    posterUrl: null,
    durationMs: 6000,
    waveformSummary: [0.2, 0.55, 0.72, 0.48, 0.64, 0.38, 0.81, 0.57],
    metadata: {},
    createdAt: '2026-04-22T00:02:00.000Z',
  });

  return { project, sequence };
}

describe('Timeline integration', () => {
  beforeEach(resetStore);
  afterEach(cleanup);

  it('renders timeline component without crashing', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    expect(screen.getByLabelText('Skip to beginning')).toBeInTheDocument();
    expect(screen.getByLabelText('Add track')).toBeInTheDocument();
  });

  // The transport bar is a row in the timeline's own column, not an overlay.
  it('does not blur the transport bar, which overlays nothing', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    let bar: HTMLElement | null = screen.getByLabelText('Skip to beginning');
    while (bar && !bar.classList.contains('border-b')) bar = bar.parentElement;

    expect(bar).not.toBeNull();
    expect(bar?.className).toContain('bg-elevated');
    expect(bar?.className).not.toContain('backdrop-blur');
  });

  // A region that scrolls has to be reachable from the keyboard, or its
  // overflow cannot be read without a pointer (axe: scrollable-region-focusable).
  // With no tracks the list holds only a message, so nothing inside it takes focus.
  it('makes the scrolling track list a keyboard stop', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    const trackList = screen.getByRole('region', { name: 'Timeline tracks' });
    expect(trackList).toHaveAttribute('tabindex', '0');
    expect(trackList).toHaveClass('overflow-y-auto');
  });

  it('can switch between timeline modes', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    expect(useAppStore.getState().timelineMode).toBe('canvas');

    await user.click(screen.getByLabelText('storyboard mode'));
    expect(useAppStore.getState().timelineMode).toBe('storyboard');

    await user.click(screen.getByLabelText('animation mode'));
    expect(useAppStore.getState().timelineMode).toBe('animation');

    await user.click(screen.getByLabelText('canvas mode'));
    expect(useAppStore.getState().timelineMode).toBe('canvas');
  });

  it('play/pause/stop controls work via store', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    expect(useAppStore.getState().playState).toBe('stopped');

    useAppStore.getState().timelinePlay();
    expect(useAppStore.getState().playState).toBe('playing');

    useAppStore.getState().timelinePause();
    expect(useAppStore.getState().playState).toBe('paused');

    useAppStore.getState().timelineStop();
    expect(useAppStore.getState().playState).toBe('stopped');
  });

  it('seekTo updates currentTime', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    useAppStore.getState().seekTo(3000);
    expect(useAppStore.getState().currentTime).toBe(3000);

    useAppStore.getState().seekTo(-100);
    expect(useAppStore.getState().currentTime).toBe(0);
  });

  // The playhead readouts subscribe to currentTime themselves (the Timeline
  // body no longer does), so a seek must still reach the ruler.
  it('moves the ruler playhead when the store time changes', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    act(() => {
      useAppStore.getState().seekTo(2500);
    });

    expect(screen.getByRole('slider', { name: 'Time ruler' })).toHaveAttribute('aria-valuenow', '2500');
  });

  it('seeks from the keyboard on the focusable time ruler', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);
    const ruler = screen.getByRole('slider', { name: 'Time ruler' });
    expect(ruler).toHaveAttribute('tabindex', '0');

    ruler.focus();
    await user.keyboard('{ArrowRight}');
    expect(useAppStore.getState().currentTime).toBe(1000);
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    expect(useAppStore.getState().currentTime).toBe(Math.min(11000, Number(ruler.getAttribute('aria-valuemax'))));
    await user.keyboard('{End}');
    expect(useAppStore.getState().currentTime).toBe(Number(ruler.getAttribute('aria-valuemax')));
    await user.keyboard('{Home}');
    expect(useAppStore.getState().currentTime).toBe(0);
    expect(ruler).toHaveAttribute('aria-valuetext', expect.stringMatching(/^0s of /));
  });

  // Onion skin draws over the storyboard frames, so its toggle is offered in
  // storyboard mode, where it has an effect.
  it('onion skin toggle works', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    expect(screen.queryByLabelText('Toggle onion skin')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('storyboard mode'));
    expect(useAppStore.getState().onionSkinEnabled).toBe(false);

    await user.click(screen.getByLabelText('Toggle onion skin'));
    expect(useAppStore.getState().onionSkinEnabled).toBe(true);

    await user.click(screen.getByLabelText('Toggle onion skin'));
    expect(useAppStore.getState().onionSkinEnabled).toBe(false);
  });

  it('can add and delete keyframes', () => {
    seedProjectAndMedia();
    render(<Timeline />);

    const kf: Keyframe = {
      id: 'kf-1',
      entityId: 'track-1',
      entityType: 'layer',
      property: 'opacity',
      time: 1000,
      value: 1,
      interpolation: 'linear',
      easingStrength: 0.5,
    };

    useAppStore.getState().addKeyframe(kf);
    expect(useAppStore.getState().keyframes).toHaveLength(1);

    useAppStore.getState().deleteKeyframe('kf-1');
    expect(useAppStore.getState().keyframes).toHaveLength(0);
  });

  it('adds clips from selected media and supports split duplicate and delete actions', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-video');
    await user.click(screen.getByLabelText('Add clip to timeline'));
    expect(useAppStore.getState().timelineClips).toHaveLength(1);

    const clipId = useAppStore.getState().timelineClips[0].id;
    await user.click(screen.getByTestId(`timeline-clip-${clipId}`));
    useAppStore.getState().seekTo(1000);

    await user.click(screen.getByLabelText('Split clip'));
    expect(useAppStore.getState().timelineClips).toHaveLength(2);

    await user.click(screen.getByLabelText('Duplicate clip'));
    expect(useAppStore.getState().timelineClips).toHaveLength(3);

    await user.click(screen.getByLabelText('Delete clip'));
    await user.click(screen.getByRole('button', { name: 'Delete Clip' }));

    expect(useAppStore.getState().timelineClips).toHaveLength(2);
  });

  it('makes a clip of an import as long as its file', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    const take = useAppStore.getState().mediaAssets.find((asset) => asset.id === 'media-video')!;
    useAppStore.setState({ mediaAssets: [{ ...take, durationMs: undefined }] });
    const element = { duration: 12.5, removeAttribute: vi.fn(), load: vi.fn() } as unknown as HTMLVideoElement;
    const createElement = document.createElement.bind(document);
    const spy = vi
      .spyOn(document, 'createElement')
      .mockImplementation((tag: string) => (tag === 'video' && !element.src ? element : createElement(tag)) as never);
    render(<Timeline />);
    await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-video');
    await user.click(screen.getByLabelText('Add clip to timeline'));
    act(() => element.onloadedmetadata?.(new Event('loadedmetadata')));
    spy.mockRestore();

    await waitFor(() => expect(useAppStore.getState().timelineClips[0]?.durationMs).toBe(12_500));
  });

  it('disables the clip tools and the Delete key on a locked track', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-video');
    await user.click(screen.getByLabelText('Add clip to timeline'));
    const clip = useAppStore.getState().timelineClips[0];
    await user.click(screen.getByTestId(`timeline-clip-${clip.id}`));
    act(() => {
      useAppStore.getState().updateTimelineTrack(clip.trackId, { locked: true });
    });

    for (const name of ['Split clip', 'Duplicate clip', 'Delete clip']) {
      expect(screen.getByLabelText(name)).toBeDisabled();
    }
    await user.keyboard('{Delete}');
    expect(screen.queryByRole('button', { name: 'Delete Clip' })).not.toBeInTheDocument();
    expect(useAppStore.getState().timelineClips).toHaveLength(1);
  });

  it('marks and clears a play range on the active sequence', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    useAppStore.getState().seekTo(1000);
    await user.click(screen.getByLabelText('Mark range in'));

    useAppStore.getState().seekTo(2500);
    await user.click(screen.getByLabelText('Mark range out'));

    const sequence = useAppStore.getState().timelineSequences[0];
    expect(sequence.playRange).toEqual({ startMs: 1000, endMs: 2500 });

    await user.click(screen.getByLabelText('Clear play range'));
    expect(useAppStore.getState().timelineSequences[0].playRange).toBeNull();
  });

  it('opens the timeline export dialog from the tool row', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    await user.click(screen.getByLabelText('Add clip to timeline'));
    await user.click(screen.getByLabelText('Export timeline as MP4'));

    expect(screen.getByTestId('timeline-export-dialog')).toBeInTheDocument();
    expect(screen.getByText('Timeline Export')).toBeInTheDocument();
  });

  it('can collapse and expand timeline', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    expect(screen.getByLabelText('Skip to beginning')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Collapse timeline'));
    await waitFor(() => {
      expect(screen.getByLabelText('Expand timeline')).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText('Expand timeline'));
    await waitFor(() => {
      expect(screen.getByLabelText('Skip to beginning')).toBeInTheDocument();
    });
  });

  it('can collapse the track list and clip inspector to free timeline width', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    const SIDEBAR = 'timeline-track-sidebar';
    const INSPECTOR = 'timeline-clip-inspector-empty';
    const openPanes = () =>
      [SIDEBAR, INSPECTOR].filter((testId) => screen.queryByTestId(testId) !== null);
    // jsdom has no layout, so the width a collapsed pane gives back shows up as
    // the deck's column template: split while both panes are open, a single
    // column with one, and no deck at all with neither.
    const deckColumns = () => {
      const deck = screen.queryByTestId('timeline-details-deck');
      if (!deck) return 'no deck';
      if (deck.classList.contains('grid-cols-1')) return 'one column';
      return [...deck.classList].some((name) => name.startsWith('grid-cols-['))
        ? 'two columns'
        : 'no column template';
    };

    expect(openPanes()).toEqual([SIDEBAR, INSPECTOR]);
    expect(deckColumns()).toBe('two columns');

    await user.click(screen.getByLabelText('Collapse track list'));
    expect(openPanes()).toEqual([INSPECTOR]);
    expect(deckColumns()).toBe('one column');

    await user.click(screen.getByLabelText('Collapse clip inspector'));
    expect(openPanes()).toEqual([]);
    expect(deckColumns()).toBe('no deck');

    await user.click(screen.getByLabelText('Expand track list'));
    expect(openPanes()).toEqual([SIDEBAR]);
    expect(deckColumns()).toBe('one column');

    await user.click(screen.getByLabelText('Expand clip inspector'));
    expect(openPanes()).toEqual([SIDEBAR, INSPECTOR]);
    expect(deckColumns()).toBe('two columns');
  });

  it('supports frame stepping and stop transport controls', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    useAppStore.getState().seekTo(1000);
    await user.click(screen.getByLabelText('Step forward one frame'));
    expect(useAppStore.getState().currentTime).toBeGreaterThan(1000);

    await user.click(screen.getByLabelText('Step backward one frame'));
    expect(useAppStore.getState().currentTime).toBe(1000);

    await user.click(screen.getByLabelText('Play'));
    expect(useAppStore.getState().playState).toBe('playing');

    await user.click(screen.getByLabelText('Stop playback'));
    expect(useAppStore.getState().playState).toBe('stopped');
    expect(useAppStore.getState().currentTime).toBe(0);
  });

  it('authors retake ranges from the toolbar on selected video clips', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-video');
    await user.click(screen.getByLabelText('Add clip to timeline'));

    const clip = useAppStore.getState().timelineClips[0];
    await user.click(screen.getByTestId(`timeline-clip-${clip.id}`));

    // Retake marking takes the tool row over until it is done.
    await user.click(screen.getByRole('button', { name: 'Mark retake range' }));
    expect(screen.getByTestId('timeline-retake-toolbar-status')).toHaveTextContent('Mark in and out.');
    expect(screen.getByLabelText('Create Retake')).toBeDisabled();

    useAppStore.getState().seekTo(300);
    await user.click(screen.getByLabelText('Mark Retake In'));
    useAppStore.getState().seekTo(1100);
    await user.click(screen.getByLabelText('Mark Retake Out'));

    expect(screen.getByTestId('timeline-retake-toolbar-status')).toHaveTextContent('0.3s to 1.1s');
    await user.click(screen.getByLabelText('Create Retake'));

    const updatedClip = useAppStore.getState().timelineClips.find((item) => item.id === clip.id)!;
    expect(updatedClip.retakeRanges).toHaveLength(1);
    expect(useAppStore.getState().activeTimelineRetakeRangeId).toBe(updatedClip.retakeRanges[0].id);
    expect(screen.getByTestId(`timeline-clip-retake-range-${clip.id}-${updatedClip.retakeRanges[0].id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`timeline-clip-retake-badge-${clip.id}`)).toHaveTextContent('1 retake');
    // Creating the range ends the task: the clip tools come back.
    expect(screen.queryByTestId('timeline-retake-toolbar-status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Split clip')).toBeInTheDocument();
  });

  // The tool row used to hold about nine always-disabled buttons and a clipped
  // uppercase status chip. Groups that cannot apply now stay out of it.
  describe('tool row', () => {
    it('leaves the clip tools out until a clip is selected', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);

      for (const name of ['Split clip', 'Duplicate clip', 'Delete clip', 'Mark retake range', 'Mark Retake In']) {
        expect(screen.queryByLabelText(name)).not.toBeInTheDocument();
      }
      // The sequence-level range stays: it needs no clip.
      expect(screen.getByLabelText('Mark range in')).toBeEnabled();

      await user.click(screen.getByLabelText('Add clip to timeline'));
      expect(screen.getByLabelText('Split clip')).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Mark retake range' })).toBeEnabled();
    });

    it('says once what enables the clip tools when the inspector is closed', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);

      // The open inspector says it; the row does not repeat it.
      expect(screen.queryByText('Select a clip to edit it.')).not.toBeInTheDocument();

      await user.click(screen.getByLabelText('Collapse clip inspector'));
      const caption = screen.getByText('Select a clip to edit it.');
      expect(caption).toHaveClass('type-caption');
      expect(caption).not.toHaveClass('mono-label');
    });

    it('offers retakes on video clips only, and says why', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);

      await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-image');
      await user.click(screen.getByLabelText('Add clip to timeline'));

      const retake = screen.getByRole('button', { name: 'Mark retake range' });
      expect(retake).toBeDisabled();
      expect(retake).toHaveAttribute('title', 'Retakes need a video clip.');
    });

    it('keeps Export MP4 in view, disabled with a reason, until the sequence has a clip', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);

      const exportButton = screen.getByLabelText('Export timeline as MP4');
      expect(exportButton).toBeDisabled();
      expect(exportButton).toHaveAttribute('title', 'Add a clip to the sequence to export it.');

      await user.click(screen.getByLabelText('Add clip to timeline'));
      expect(exportButton).toBeEnabled();
    });

    it('explains a missing media picker instead of showing an empty one', () => {
      const state = useAppStore.getState();
      const project = state.createProject('No media');
      state.setActiveProject(project.id);
      state.setActiveTimelineSequence(state.ensureTimelineSequenceForProject(project.id)!.id);
      render(<Timeline />);

      expect(screen.queryByLabelText('Media asset for timeline')).not.toBeInTheDocument();
      expect(screen.getByText('Import or generate media to add clips.')).toHaveClass('type-caption');
      expect(screen.getByLabelText('Add track')).toBeEnabled();
    });
  });

  // Words, not icons: every timeline control carries a mono instrument label.
  it('draws its controls as words, with no icons', () => {
    seedProjectAndMedia();
    const { container } = render(<Timeline />);

    expect(container.querySelector('svg')).toBeNull();
    for (const [label, word] of [
      ['Skip to beginning', 'Start'],
      ['Step backward one frame', 'Back'],
      ['Play', 'Play'],
      ['Stop playback', 'Stop'],
      ['Step forward one frame', 'Next'],
      ['Skip to end', 'End'],
      ['Collapse timeline', 'Hide'],
      ['Zoom out', 'Out'],
      ['Zoom in', 'In'],
      ['Add track', 'Add track'],
    ] as const) {
      const control = screen.getByLabelText(label);
      expect(control).toHaveTextContent(word);
      expect(control.className + (control.firstElementChild?.className ?? '')).toContain('mono-label');
    }
    // The mode switch is the shared segment, not capitalised sans.
    const canvasMode = screen.getByLabelText('canvas mode');
    expect(canvasMode).toHaveClass('vs-segment');
    expect(canvasMode).toHaveAttribute('aria-pressed', 'true');
    expect(canvasMode).not.toHaveClass('capitalize');
  });

  // One empty state for an empty sequence, not one in the lanes and another
  // in the track list.
  it('shows a single empty state when the sequence has no tracks', () => {
    const { sequence } = seedProjectAndMedia();
    const state = useAppStore.getState();
    for (const track of state.timelineTracks.filter((item) => item.sequenceId === sequence.id)) {
      state.deleteTimelineTrack(track.id);
    }
    render(<Timeline />);

    expect(screen.getAllByTestId('empty-state')).toHaveLength(1);
    expect(screen.getByText('No tracks yet')).toHaveClass('type-section');
    expect(screen.queryByText(/No tracks yet\. Add a track/)).not.toBeInTheDocument();
  });

  it('shows storyboard-derived scene context and beat markers on timeline clips', () => {
    const { project, sequence } = seedProjectAndMedia();
    const state = useAppStore.getState();
    const scene = state.addScene(project.id, {
      name: 'Launch Scene',
      shotBeats: [
        {
          id: 'beat-1',
          orderIndex: 0,
          summary: 'Product reveal',
          promptSeed: 'product reveal',
          notes: 'Push in to the hero frame.',
          durationMs: 1000,
          elementIds: [],
          metadata: {},
        },
      ],
    });
    const primaryTrack = state.timelineTracks.find((track) => track.sequenceId === sequence.id)!;
    const clip = state.createTimelineClip({
      trackId: primaryTrack.id,
      mediaAssetId: 'media-video',
      sceneId: scene.id,
      startMs: 0,
      durationMs: 2000,
      label: 'Launch Scene Clip',
      posterUrl: '/outputs/launch.jpg',
      storyboardDerived: true,
      storyboardDerivedAt: '2026-04-23T00:00:00.000Z',
      storyboardBeatMarkers: [
        {
          id: 'marker-1',
          sourceBeatId: 'beat-1',
          label: 'Product reveal',
          promptSeed: 'product reveal',
          notes: 'Push in to the hero frame.',
          relativeStartMs: 400,
          durationMs: 1000,
          elementIds: [],
        },
      ],
    })!;

    render(<Timeline />);

    const clipElement = screen.getByTestId(`timeline-clip-${clip.id}`);
    expect(within(clipElement).getByText('Derived')).toBeInTheDocument();
    expect(within(clipElement).getByText('Launch Scene')).toBeInTheDocument();
    expect(screen.getByTestId(`timeline-clip-beat-marker-${clip.id}-marker-1`)).toBeInTheDocument();
    // No outgoing transition carried from the storyboard: no transition chip.
    expect(screen.queryByTestId(`timeline-clip-transition-out-${clip.id}`)).toBeNull();

    act(() => {
      useAppStore.getState().setTimelineClipTransition(clip.id, 'out', { type: 'dissolve', durationMs: 500 });
    });
    expect(screen.getByTestId(`timeline-clip-transition-out-${clip.id}`)).toHaveTextContent(/dissolve/);
  });

  it('uses the active play range for skip to start and skip to end', async () => {
    const user = userEvent.setup();
    const { sequence } = seedProjectAndMedia();
    useAppStore.getState().setTimelineSequencePlayRange(sequence.id, {
      startMs: 500,
      endMs: 1500,
    });

    render(<Timeline />);

    useAppStore.getState().seekTo(1000);
    await user.click(screen.getByLabelText('Skip to end'));
    expect(useAppStore.getState().currentTime).toBe(1500);

    await user.click(screen.getByLabelText('Skip to beginning'));
    expect(useAppStore.getState().currentTime).toBe(500);
  });

  it('adds audio clips onto audio tracks and supports solo state', async () => {
    const user = userEvent.setup();
    seedProjectAndMedia();
    render(<Timeline />);

    await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-audio');
    await user.click(screen.getByLabelText('Add clip to timeline'));

    const audioTrack = useAppStore.getState().timelineTracks.find((track) => track.kind === 'audio');
    const audioClip = useAppStore.getState().timelineClips.find((clip) => clip.mediaAssetId === 'media-audio');

    expect(audioTrack).toBeTruthy();
    expect(audioClip?.trackId).toBe(audioTrack?.id);
    expect(audioClip?.durationMs).toBe(6000);
    expect(screen.getByTestId(`timeline-clip-${audioClip!.id}`)).toHaveTextContent('Gain 100% / Fade 0s');

    await user.click(screen.getByLabelText('Solo track'));
    expect(useAppStore.getState().timelineTracks.find((track) => track.id === audioTrack?.id)?.solo).toBe(true);

    await user.click(screen.getByLabelText('Disable solo track'));
    expect(useAppStore.getState().timelineTracks.find((track) => track.id === audioTrack?.id)?.solo).toBe(false);
  });

  describe('window-wide transport keys', () => {
    function pressOn(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
      act(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
      });
    }

    it('plays on Space from the page, but leaves Space to a focused button elsewhere', () => {
      seedProjectAndMedia();
      render(<Timeline />);
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      try {
        pressOn(outside, ' ');
        expect(useAppStore.getState().playState).toBe('stopped');

        pressOn(document.body, ' ');
        expect(useAppStore.getState().playState).toBe('playing');
      } finally {
        outside.remove();
      }
    });

    it('leaves Space to a focused button inside the timeline, and plays from the timeline itself', () => {
      seedProjectAndMedia();
      render(<Timeline />);
      const addTrack = screen.getByRole('button', { name: 'Add track' });
      const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      act(() => {
        addTrack.dispatchEvent(space);
      });
      // Not taken: the browser presses the focused button with it.
      expect(space.defaultPrevented).toBe(false);
      expect(useAppStore.getState().playState).toBe('stopped');

      pressOn(screen.getByRole('region', { name: 'Timeline tracks' }), ' ');
      expect(useAppStore.getState().playState).toBe('playing');
    });

    it('plays on Space after a clip is clicked with the mouse', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);
      await user.click(screen.getByLabelText('Add clip to timeline'));
      const clip = useAppStore.getState().timelineClips[0];
      const clipButton = screen.getByTestId(`timeline-clip-${clip.id}`);

      await user.click(clipButton);
      expect(clipButton).toHaveFocus();
      const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      act(() => {
        clipButton.dispatchEvent(space);
      });

      // Taken by the transport, so the browser does not press the clip again.
      expect(space.defaultPrevented).toBe(true);
      expect(useAppStore.getState().playState).toBe('playing');
    });

    it('plays on Space after the time ruler is clicked to seek', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);
      const ruler = screen.getByRole('slider', { name: 'Time ruler' });

      await user.click(ruler);
      expect(ruler).toHaveFocus();
      pressOn(ruler, ' ');

      expect(useAppStore.getState().playState).toBe('playing');
    });

    it('still leaves Space to a clip reached from the keyboard after a mouse click elsewhere', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);
      await user.click(screen.getByLabelText('Add clip to timeline'));
      const clip = useAppStore.getState().timelineClips[0];
      const clipButton = screen.getByTestId(`timeline-clip-${clip.id}`);

      // A pointer focus elsewhere first, then the keyboard moves focus.
      await user.click(screen.getByRole('slider', { name: 'Time ruler' }));
      pressOn(document.activeElement ?? document.body, 'Tab');
      act(() => {
        clipButton.focus();
      });
      const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      act(() => {
        clipButton.dispatchEvent(space);
      });

      expect(space.defaultPrevented).toBe(false);
      expect(useAppStore.getState().playState).toBe('stopped');
    });

    it('leaves Space to a focused switch inside the timeline', () => {
      seedProjectAndMedia();
      render(<Timeline />);
      const region = screen.getByRole('region', { name: 'Timeline tracks' });
      const toggle = document.createElement('div');
      toggle.setAttribute('role', 'switch');
      toggle.tabIndex = 0;
      region.appendChild(toggle);
      pressOn(toggle, ' ');
      expect(useAppStore.getState().playState).toBe('stopped');
    });

    it('leaves arrow keys to a focused slider elsewhere', () => {
      seedProjectAndMedia();
      render(<Timeline />);
      useAppStore.getState().seekTo(2000);
      const slider = document.createElement('div');
      slider.setAttribute('role', 'slider');
      document.body.appendChild(slider);
      try {
        pressOn(slider, 'ArrowRight');
        expect(useAppStore.getState().currentTime).toBe(2000);
      } finally {
        slider.remove();
      }
    });

    it('ignores Ctrl/Cmd chords other than duplicate', () => {
      seedProjectAndMedia();
      render(<Timeline />);
      pressOn(document.body, ' ', { ctrlKey: true });
      pressOn(document.body, 'ArrowRight', { metaKey: true });
      expect(useAppStore.getState().playState).toBe('stopped');
      expect(useAppStore.getState().currentTime).toBe(0);
    });

    it('leaves S, Delete and Space alone while a modal dialog is open over the timeline', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);
      await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-video');
      await user.click(screen.getByLabelText('Add clip to timeline'));
      const clipId = useAppStore.getState().timelineClips[0].id;
      act(() => {
        useAppStore.getState().setActiveTimelineClip(clipId);
        useAppStore.getState().seekTo(1000);
      });

      const modal = document.createElement('div');
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      document.body.appendChild(modal);
      try {
        pressOn(document.body, 's');
        pressOn(document.body, 'Delete');
        pressOn(document.body, ' ');
        expect(useAppStore.getState().timelineClips).toHaveLength(1);
        expect(screen.queryByRole('dialog', { name: 'Delete Clip' })).not.toBeInTheDocument();
        expect(useAppStore.getState().playState).toBe('stopped');
      } finally {
        modal.remove();
      }

      pressOn(document.body, 's');
      expect(useAppStore.getState().timelineClips).toHaveLength(2);
    });
  });

  describe('track deletion', () => {
    it('deletes a track and its clips only after confirming', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      render(<Timeline />);
      await user.selectOptions(screen.getByLabelText('Media asset for timeline'), 'media-audio');
      await user.click(screen.getByLabelText('Add clip to timeline'));
      const audioTrack = useAppStore.getState().timelineTracks.find((track) => track.kind === 'audio')!;
      expect(useAppStore.getState().timelineClips).toHaveLength(1);

      await user.click(screen.getByRole('button', { name: `Delete track ${audioTrack.name}` }));
      const confirm = screen.getByRole('dialog', { name: 'Delete Track' });
      expect(confirm).toHaveTextContent(`Delete "${audioTrack.name}" and the 1 clip on it?`);

      await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
      expect(useAppStore.getState().timelineTracks.some((track) => track.id === audioTrack.id)).toBe(true);

      await user.click(screen.getByRole('button', { name: `Delete track ${audioTrack.name}` }));
      await user.click(screen.getByRole('button', { name: 'Delete Track' }));
      expect(useAppStore.getState().timelineTracks.some((track) => track.id === audioTrack.id)).toBe(false);
      expect(useAppStore.getState().timelineClips).toHaveLength(0);
      expect(useAppStore.getState().activeTimelineClipId).toBeNull();
    });

    it('describes an empty track and refuses to delete a locked one', async () => {
      const user = userEvent.setup();
      const { sequence } = seedProjectAndMedia();
      const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;
      render(<Timeline />);

      await user.click(screen.getByRole('button', { name: `Delete track ${track.name}` }));
      expect(screen.getByRole('dialog', { name: 'Delete Track' })).toHaveTextContent(
        `Delete the empty track "${track.name}"?`,
      );
      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      await user.click(screen.getByLabelText('Lock track'));
      expect(screen.getByRole('button', { name: `Delete track ${track.name}` })).toBeDisabled();
    });

    it('selects a track from its row button by keyboard, with the toggles as siblings', async () => {
      const user = userEvent.setup();
      const { sequence } = seedProjectAndMedia();
      const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;
      render(<Timeline />);

      const select = screen.getByRole('button', { name: `Select track ${track.name}` });
      expect(select).toHaveAttribute('aria-pressed', 'false');
      select.focus();
      await user.keyboard('{Enter}');
      expect(select).toHaveAttribute('aria-pressed', 'true');

      // No control is nested inside another: the row holds siblings only.
      const row = screen.getByTestId(`timeline-track-row-${track.id}`);
      expect(row).not.toHaveAttribute('role');
      for (const control of within(row).getAllByRole('button')) {
        expect(control.querySelector('button, [role="button"]')).toBeNull();
      }
    });

    it('lets Enter reach a track toggle instead of selecting the row', async () => {
      const user = userEvent.setup();
      const { sequence } = seedProjectAndMedia();
      const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;
      render(<Timeline />);

      screen.getByLabelText('Lock track').focus();
      await user.keyboard('{Enter}');
      expect(useAppStore.getState().timelineTracks.find((item) => item.id === track.id)?.locked).toBe(true);
    });
  });

  describe('sequence frame rate', () => {
    it('shows the sequence fps and routes a change through setTimelineFps', async () => {
      const user = userEvent.setup();
      seedProjectAndMedia();
      const setTimelineFps = vi.fn();
      useAppStore.setState({ setTimelineFps });
      render(<Timeline />);

      const select = screen.getByRole('combobox', { name: 'Sequence frame rate' });
      expect(select).toHaveValue('24');
      await user.selectOptions(select, '30');
      expect(setTimelineFps).toHaveBeenCalledWith(30);
    });

    it('is disabled until a sequence exists', () => {
      render(<Timeline />);
      expect(screen.getByRole('combobox', { name: 'Sequence frame rate' })).toBeDisabled();
    });
  });
});
