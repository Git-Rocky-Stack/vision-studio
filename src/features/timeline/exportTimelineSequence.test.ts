import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRateLimitedStatus } from '@/features/jobs/rateLimitedStatus.testutil';
import { useAppStore } from '@/store/appStore';

import {
  buildTimelineExportRequest,
  exportTimelineSequence,
  type TimelineExportStatusPatch,
} from './exportTimelineSequence';

describe('exportTimelineSequence', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: true,
      },
    }));
  });

  it('builds an export request from the active play range', () => {
    const { sequence } = seedTimelineForExport({
      fps: 10,
      dimensions: { width: 1280, height: 720 },
      playRange: { startMs: 1000, endMs: 2000 },
      clipStartMs: 500,
      clipDurationMs: 2500,
      includeAudio: true,
    });

    const request = buildTimelineExportRequest({
      state: useAppStore.getState(),
      sequenceId: sequence.id,
      outputPath: 'D:/Exports/launch-cut.mp4',
    });

    expect(request.sequence_name).toBe(sequence.name);
    expect(request.width).toBe(1280);
    expect(request.height).toBe(720);
    expect(request.fps).toBe(10);
    expect(request.output_path).toBe('D:/Exports/launch-cut.mp4');
    expect(request.frames).toHaveLength(10);
    expect(request.frames[0]).toEqual({
      time_ms: 1000,
      layers: [
        {
          source_path: 'C:/vision-studio-output/source/frame.png',
          media_type: 'image',
          source_time_ms: 0,
          opacity: 1,
        },
      ],
    });
    expect(request.audio_layers).toEqual([
      {
        source_path: 'C:/vision-studio-output/source/bed.wav',
        source_time_ms: 500,
        timeline_offset_ms: 0,
        duration_ms: 1000,
        clip_offset_ms: 500,
        clip_duration_ms: 2500,
        gain: 0.8,
        fade_in_ms: 300,
        fade_out_ms: 400,
      },
    ]);
  });

  it('uses accepted retake media in exported frames for the approved range', () => {
    const { sequence, clip } = seedTimelineForExport({
      fps: 10,
      playRange: { startMs: 1000, endMs: 1400 },
      clipStartMs: 0,
      clipDurationMs: 3000,
    });
    const state = useAppStore.getState();

    state.upsertMediaAsset({
      id: 'media-export-video',
      legacyAssetId: null,
      jobId: null,
      name: 'Original Video',
      type: 'video',
      source: 'generated',
      path: 'C:/vision-studio-output/source/original.mp4',
      previewUrl: 'file:///C:/vision-studio-output/source/original.mp4',
      thumbnailUrl: 'file:///C:/vision-studio-output/source/original.jpg',
      posterUrl: 'file:///C:/vision-studio-output/source/original.jpg',
      durationMs: 3000,
      fps: 10,
      metadata: {},
      createdAt: '2026-04-24T00:00:00.000Z',
    });
    state.upsertMediaAsset({
      id: 'media-export-retake',
      legacyAssetId: null,
      jobId: null,
      name: 'Retake Video',
      type: 'video',
      source: 'generated',
      path: 'C:/vision-studio-output/source/retake.mp4',
      previewUrl: 'file:///C:/vision-studio-output/source/retake.mp4',
      thumbnailUrl: 'file:///C:/vision-studio-output/source/retake.jpg',
      posterUrl: 'file:///C:/vision-studio-output/source/retake.jpg',
      durationMs: 1000,
      fps: 10,
      metadata: {},
      createdAt: '2026-04-24T00:00:10.000Z',
    });
    state.updateTimelineClip(clip.id, {
      mediaAssetId: 'media-export-video',
      sourceInMs: 0,
      sourceOutMs: 3000,
    });
    const range = state.createTimelineClipRetakeRange(clip.id, {
      startMs: 1000,
      endMs: 2000,
    })!;
    const take = state.createClipRetakeTake({
      clipId: clip.id,
      retakeRangeId: range.id,
      mediaAssetId: 'media-export-retake',
      prompt: 'clean hand motion',
    })!;
    state.acceptClipRetakeTake(take.id);

    const request = buildTimelineExportRequest({
      state: useAppStore.getState(),
      sequenceId: sequence.id,
      outputPath: 'D:/Exports/retake-cut.mp4',
    });

    expect(request.frames[0].layers[0]).toEqual({
      source_path: 'C:/vision-studio-output/source/retake.mp4',
      media_type: 'video',
      source_time_ms: 0,
      opacity: 1,
    });
    expect(request.frames[1].layers[0]).toEqual(
      expect.objectContaining({
        source_path: 'C:/vision-studio-output/source/retake.mp4',
        source_time_ms: 100,
      }),
    );
  });

  it('blocks export when an accepted retake candidate media file is missing', () => {
    const { sequence, clip } = seedTimelineForExport({
      fps: 10,
      playRange: { startMs: 1000, endMs: 1400 },
      clipStartMs: 0,
      clipDurationMs: 3000,
    });
    const state = useAppStore.getState();

    state.upsertMediaAsset({
      id: 'media-export-video',
      legacyAssetId: null,
      jobId: null,
      name: 'Original Video',
      type: 'video',
      source: 'generated',
      path: 'C:/vision-studio-output/source/original.mp4',
      previewUrl: 'file:///C:/vision-studio-output/source/original.mp4',
      thumbnailUrl: 'file:///C:/vision-studio-output/source/original.jpg',
      posterUrl: 'file:///C:/vision-studio-output/source/original.jpg',
      durationMs: 3000,
      fps: 10,
      metadata: {},
      createdAt: '2026-04-24T00:00:00.000Z',
    });
    state.updateTimelineClip(clip.id, {
      mediaAssetId: 'media-export-video',
      sourceInMs: 0,
      sourceOutMs: 3000,
    });
    const range = state.createTimelineClipRetakeRange(clip.id, {
      startMs: 1000,
      endMs: 2000,
    })!;
    const take = state.createClipRetakeTake({
      clipId: clip.id,
      retakeRangeId: range.id,
      mediaAssetId: 'missing-retake-media',
      prompt: 'clean hand motion',
    })!;
    state.acceptClipRetakeTake(take.id);

    expect(() =>
      buildTimelineExportRequest({
        state: useAppStore.getState(),
        sequenceId: sequence.id,
        outputPath: 'D:/Exports/retake-cut.mp4',
      }),
    ).toThrow('accepted retake candidate media is missing');
  });

  it('outlasts a three-minute job without tripping the status rate limit', async () => {
    vi.useFakeTimers();
    try {
      const { sequence } = seedTimelineForExport();
      const electron = makeElectronExportMock();
      const limited = makeRateLimitedStatus({
        job_id: 'timeline-export-job',
        type: 'video',
        created_at: '2026-12-23T08:00:00.000Z',
        result: { video: 'D:/Exports/out.mp4' },
      });
      electron.generation.getStatus = vi.fn(limited.getStatus) as never;

      const run = exportTimelineSequence({
        sequenceId: sequence.id,
        outputPath: 'D:/Exports/out.mp4',
        electron,
        store: useAppStore,
      }).then((result) => result.cancelled, (error: Error) => error.message);
      await vi.advanceTimersByTimeAsync(limited.runMs + 10_000);

      expect(await run).toBe(false);
      expect(limited.refused()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns cancelled when the save dialog is dismissed', async () => {
    const { sequence } = seedTimelineForExport({
      sequenceName: 'Launch / Cut 01',
    });
    const electron = makeElectronExportMock({
      savePath: null,
    });

    const result = await exportTimelineSequence({
      sequenceId: sequence.id,
      electron,
      store: useAppStore,
      pollIntervalMs: 0,
    });

    expect(result).toEqual({
      cancelled: true,
      jobId: null,
      outputPath: null,
    });
    expect(electron.dialog.saveFile).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultPath: 'D:/Downloads/Launch - Cut 01.mp4',
      }),
    );
    expect(electron.generation.exportTimelineSequence).not.toHaveBeenCalled();
  });

  it('rejects unsupported resolver states before submitting export', async () => {
    const { sequence } = seedTimelineForExport({
      // A transition type this build does not know (saved by another version).
      transitionIn: { type: 'spin' as never, durationMs: 400 },
    });
    const electron = makeElectronExportMock();

    await expect(
      exportTimelineSequence({
        sequenceId: sequence.id,
        outputPath: 'D:/Exports/unsupported.mp4',
        electron,
        store: useAppStore,
        pollIntervalMs: 0,
      }),
    ).rejects.toThrow('not supported');

    expect(electron.generation.exportTimelineSequence).not.toHaveBeenCalled();
  });

  it('exports wipe and zoom transitions as revealed and scaled layers', () => {
    const exportAt = (type: 'wipe-left' | 'wipe-right' | 'zoom') => {
      useAppStore.setState(useAppStore.getInitialState(), true);
      // 10 fps, clip A 0-1s leaving into clip B 1-2s over A's last 400 ms.
      const { sequence, track, clip } = seedTimelineForExport({ fps: 10, clipDurationMs: 1000 });
      useAppStore.getState().setTimelineClipTransition(clip.id, 'out', { type, durationMs: 400 });
      useAppStore.getState().createTimelineClip({
        trackId: track.id,
        mediaAssetId: 'media-export-image',
        startMs: 1000,
        durationMs: 1000,
        label: 'Closing Frame',
      });
      const request = buildTimelineExportRequest({
        state: useAppStore.getState(),
        sequenceId: sequence.id,
        outputPath: 'D:/Exports/transition.mp4',
      });
      // Frame 8 is 800 ms: halfway through the 600-1000 ms transition.
      return request.frames[8].layers;
    };

    const source = 'C:/vision-studio-output/source/frame.png';
    const base = { source_path: source, media_type: 'image', source_time_ms: 0 };
    expect(exportAt('wipe-left')).toEqual([
      { ...base, opacity: 1 },
      { ...base, opacity: 1, inset_left: 0.5, inset_right: 0 },
    ]);
    expect(exportAt('wipe-right')).toEqual([
      { ...base, opacity: 1 },
      { ...base, opacity: 1, inset_left: 0, inset_right: 0.5 },
    ]);
    expect(exportAt('zoom')).toEqual([
      { ...base, opacity: 1 },
      { ...base, opacity: 0.5, scale: 1.5 },
    ]);
  });

  it('keeps tracking through a failed status read instead of abandoning a running export (#J7)', async () => {
    const { sequence } = seedTimelineForExport();
    const electron = makeElectronExportMock({
      statuses: [
        { job_id: 'timeline-export-job', status: 'processing', type: 'video', created_at: 'x', progress: 10 },
      ],
    });
    const responses: unknown[] = [
      Promise.reject(new Error('socket hang up')),
      { job_id: 'timeline-export-job', status: 'processing', type: 'video', created_at: 'x', progress: 60 },
      { job_id: 'timeline-export-job', status: 'completed', type: 'video', created_at: 'x', progress: 100, result: { output_path: 'D:/Exports/out.mp4' } },
    ];
    electron.generation.getStatus = vi.fn(async () => {
      const next = responses.shift();
      return next instanceof Promise ? next : (next as Record<string, unknown>);
    });

    const result = await exportTimelineSequence({
      sequenceId: sequence.id,
      outputPath: 'D:/Exports/out.mp4',
      electron,
      store: useAppStore,
      pollIntervalMs: 0,
      watchOptions: { retryIntervalMs: 0 },
    });

    expect(result).toEqual({ cancelled: false, jobId: 'timeline-export-job', outputPath: 'D:/Exports/out.mp4' });
    expect(electron.generation.getStatus).toHaveBeenCalledTimes(3);
  });

  it('gives up with a clear message only after the error budget is spent', async () => {
    const { sequence } = seedTimelineForExport();
    const electron = makeElectronExportMock();
    electron.generation.getStatus = vi.fn().mockRejectedValue(new Error('backend gone'));

    await expect(
      exportTimelineSequence({
        sequenceId: sequence.id,
        outputPath: 'D:/Exports/out.mp4',
        electron,
        store: useAppStore,
        pollIntervalMs: 0,
        watchOptions: { retryIntervalMs: 0, errorCap: 3 },
      }),
    ).rejects.toThrow(/Lost connection to the AI backend while exporting/);
    expect(electron.generation.getStatus).toHaveBeenCalledTimes(3);
  });

  it('cancels the backend export when aborted mid-render (#J7)', async () => {
    const { sequence } = seedTimelineForExport();
    const electron = { ...makeElectronExportMock(), generation: { ...makeElectronExportMock().generation } };
    const controller = new AbortController();
    const patches: TimelineExportStatusPatch[] = [];
    electron.generation.getStatus = vi.fn(async () => {
      controller.abort();
      return { job_id: 'timeline-export-job', status: 'processing', type: 'video', created_at: 'x', progress: 30 };
    });
    const cancel = vi.fn().mockResolvedValue({ success: true });

    const result = await exportTimelineSequence({
      sequenceId: sequence.id,
      outputPath: 'D:/Exports/out.mp4',
      electron: { ...electron, generation: { ...electron.generation, cancel } },
      store: useAppStore,
      pollIntervalMs: 50,
      signal: controller.signal,
      onStatusChange: (patch) => patches.push(patch),
    });

    expect(result).toEqual({ cancelled: true, jobId: 'timeline-export-job', outputPath: null });
    expect(cancel).toHaveBeenCalledWith('timeline-export-job');
    expect(patches.at(-1)).toMatchObject({ status: 'idle', isExporting: false });
  });

  it('submits nothing when already aborted', async () => {
    const { sequence } = seedTimelineForExport();
    const electron = makeElectronExportMock();
    const controller = new AbortController();
    controller.abort();
    const result = await exportTimelineSequence({
      sequenceId: sequence.id,
      outputPath: 'D:/Exports/out.mp4',
      electron,
      store: useAppStore,
      signal: controller.signal,
    });
    expect(result.cancelled).toBe(true);
    expect(electron.generation.exportTimelineSequence).not.toHaveBeenCalled();
  });

  it('polls backend export progress without changing managed review state', async () => {
    const { sequence } = seedTimelineForExport();
    const initialMediaAssets = structuredClone(useAppStore.getState().mediaAssets);
    const initialViewerItemId = useAppStore.getState().activeViewerItemId;
    const statusPatches: TimelineExportStatusPatch[] = [];
    const electron = makeElectronExportMock({
      submit: { success: true, jobId: 'timeline-export-job-1' },
      statuses: [
        {
          job_id: 'timeline-export-job-1',
          status: 'processing',
          type: 'video',
          created_at: '2026-04-23T22:00:00.000Z',
          progress: 55,
        },
        {
          job_id: 'timeline-export-job-1',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T22:00:00.000Z',
          completed_at: '2026-04-23T22:00:06.000Z',
          progress: 100,
          result: {
            video: 'D:/Exports/render.mp4',
            output_path: 'D:/Exports/render.mp4',
          },
        },
      ],
    });

    const result = await exportTimelineSequence({
      sequenceId: sequence.id,
      outputPath: 'D:/Exports/render.mp4',
      electron,
      store: useAppStore,
      pollIntervalMs: 0,
      onStatusChange: (patch) => statusPatches.push(patch),
    });

    expect(result).toEqual({
      cancelled: false,
      jobId: 'timeline-export-job-1',
      outputPath: 'D:/Exports/render.mp4',
    });
    expect(electron.generation.exportTimelineSequence).toHaveBeenCalledWith(
      expect.objectContaining({
        sequence_name: sequence.name,
        output_path: 'D:/Exports/render.mp4',
      }),
    );
    expect(statusPatches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 'exporting', progress: 0 }),
        expect.objectContaining({ status: 'exporting', progress: 55 }),
        expect.objectContaining({ status: 'success', outputPath: 'D:/Exports/render.mp4' }),
      ]),
    );
    expect(useAppStore.getState().mediaAssets).toEqual(initialMediaAssets);
    expect(useAppStore.getState().activeViewerItemId).toBe(initialViewerItemId);
  });
});

function seedTimelineForExport(options?: {
  sequenceName?: string;
  fps?: number;
  dimensions?: { width: number; height: number };
  playRange?: { startMs: number; endMs: number };
  clipStartMs?: number;
  clipDurationMs?: number;
  includeAudio?: boolean;
  transitionIn?: { type: 'cut' | 'fade' | 'dissolve' | 'wipe-left' | 'wipe-right' | 'zoom'; durationMs: number } | null;
}) {
  const state = useAppStore.getState();
  const project = state.createProject('Timeline Export Project', options?.dimensions ?? { width: 1920, height: 1080 });
  state.setActiveProject(project.id);
  const sequence = state.ensureTimelineSequenceForProject(project.id, {
    name: options?.sequenceName ?? 'Launch Sequence',
    fps: options?.fps ?? 24,
  })!;
  const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;

  state.upsertMediaAsset({
    id: 'media-export-image',
    legacyAssetId: null,
    jobId: null,
    name: 'Source Frame',
    type: 'image',
    source: 'imported',
    path: 'C:/vision-studio-output/source/frame.png',
    previewUrl: 'file:///C:/vision-studio-output/source/frame.png',
    thumbnailUrl: 'file:///C:/vision-studio-output/source/frame.png',
    posterUrl: null,
    width: options?.dimensions?.width ?? 1920,
    height: options?.dimensions?.height ?? 1080,
    metadata: {},
    createdAt: '2026-04-23T12:00:00.000Z',
  });

  const clip = state.createTimelineClip({
    trackId: track.id,
    mediaAssetId: 'media-export-image',
    startMs: options?.clipStartMs ?? 0,
    durationMs: options?.clipDurationMs ?? 2000,
    label: 'Opening Frame',
    transitionIn: options?.transitionIn ?? null,
  })!;

  if (options?.includeAudio) {
    const audioTrack = state.createTimelineTrack(sequence.id, { kind: 'audio', name: 'Audio Bed' })!;
    state.upsertMediaAsset({
      id: 'media-export-audio',
      legacyAssetId: null,
      jobId: null,
      name: 'Audio Bed',
      type: 'audio',
      source: 'imported',
      path: 'C:/vision-studio-output/source/bed.wav',
      previewUrl: 'file:///C:/vision-studio-output/source/bed.wav',
      thumbnailUrl: 'data:image/svg+xml;base64,audio',
      posterUrl: null,
      durationMs: 5000,
      metadata: {},
      createdAt: '2026-04-23T12:00:10.000Z',
    });
    state.createTimelineClip({
      trackId: audioTrack.id,
      mediaAssetId: 'media-export-audio',
      startMs: options?.clipStartMs ?? 0,
      durationMs: options?.clipDurationMs ?? 2000,
      sourceInMs: 0,
      sourceOutMs: options?.clipDurationMs ?? 2000,
      gain: 0.8,
      fadeInMs: 300,
      fadeOutMs: 400,
      label: 'Audio Bed',
    });
  }

  if (options?.playRange) {
    state.setTimelineSequencePlayRange(sequence.id, options.playRange);
  }

  return {
    project,
    sequence,
    track,
    clip,
  };
}

function makeElectronExportMock(options?: {
  savePath?: string | null;
  submit?: { success: boolean; jobId?: string; error?: string };
  statuses?: Array<Record<string, unknown>>;
  defaultOutputPath?: string;
}) {
  const statuses = [...(options?.statuses ?? [])];

  return {
    app: {
      getPath: vi.fn().mockResolvedValue('D:/Downloads'),
    },
    dialog: {
      saveFile: vi
        .fn()
        .mockResolvedValue(options && 'savePath' in options ? options.savePath : 'D:/Exports/timeline-export.mp4'),
    },
    settings: {
      get: vi.fn().mockResolvedValue({
        defaultOutputPath: options?.defaultOutputPath ?? '',
      }),
    },
    generation: {
      exportTimelineSequence: vi
        .fn()
        .mockResolvedValue(options?.submit ?? { success: true, jobId: 'timeline-export-job' }),
      getStatus: vi.fn().mockImplementation(async () => statuses.shift()),
    },
  };
}
