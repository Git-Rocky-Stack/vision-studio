import type { StoreApi, UseBoundStore } from 'zustand';

import { useAppStore } from '@/store/appStore';
import type { AppState } from '@/store/appStore.types';
import type { JobStatus, TimelineExportAudioLayerParams, TimelineExportParams } from '@/types/electron';
import type { TimelineCompositionIssue, TimelineCompositionIssueCode, TimelineSequence, TimelineTrack } from '@/types/timeline';
import { DEFAULT_POLL_INTERVAL_MS, watchJob, type WatchJobOptions } from '@/features/jobs/watchJob';

import { resolveSequenceComposition, resolveTimelinePlayRange } from './sequenceComposition';
import { formatFullTimecode } from './timecode';

type TimelineStore = UseBoundStore<StoreApi<AppState>>;

const BLOCKING_EXPORT_ISSUES = new Set<TimelineCompositionIssueCode>([
  'missing-media-asset',
  'missing-retake-media',
  'unsupported-track-kind',
  'unsupported-transition',
  'transition-target-missing',
]);

interface TimelineExportElectronApi {
  app: {
    getPath: (name: 'downloads') => Promise<string>;
  };
  dialog: {
    saveFile: (options: { defaultPath?: string; filters?: Array<{ name: string; extensions: string[] }> }) => Promise<string | null>;
  };
  settings: {
    get: () => Promise<{
      defaultOutputPath: string;
    }>;
  };
  generation: {
    exportTimelineSequence: (params: TimelineExportParams) => Promise<{ success: boolean; jobId?: string; error?: string }>;
    getStatus: (jobId: string) => Promise<JobStatus | { success?: boolean; error?: string }>;
    /** Stops a running backend job (the same bridge cancel generation uses). */
    cancel?: (jobId: string) => Promise<{ success: boolean; error?: string }>;
  };
}

interface BuildTimelineExportRequestOptions {
  state: AppState;
  sequenceId?: string;
  outputPath: string;
}

interface ExportTimelineSequenceOptions {
  sequenceId?: string;
  outputPath?: string;
  store?: TimelineStore;
  electron?: TimelineExportElectronApi;
  pollIntervalMs?: number;
  onStatusChange?: (patch: TimelineExportStatusPatch) => void;
  /**
   * Aborting cancels the export (#J7): before submission nothing is sent;
   * mid-render the backend job is cancelled too (it deletes the partial MP4)
   * and the run resolves as cancelled.
   */
  signal?: AbortSignal;
  /** Watch tuning for tests (retry interval, error cap). */
  watchOptions?: Pick<WatchJobOptions, 'retryIntervalMs' | 'errorCap' | 'stallTimeoutMs'>;
}

export const TIMELINE_EXPORT_CANCELLED_MESSAGE = 'Timeline export was cancelled.';
export const TIMELINE_EXPORT_LOST_MESSAGE =
  'Lost connection to the AI backend while exporting. The export may still be running; check the output folder or retry.';
export const TIMELINE_EXPORT_STALLED_MESSAGE =
  'The export stopped reporting progress and was given up on. Please retry.';

export interface TimelineExportStatusPatch {
  isExporting?: boolean;
  status?: 'idle' | 'exporting' | 'success' | 'error';
  progress?: number;
  activeJobId?: string | null;
  errorMessage?: string | null;
  outputPath?: string | null;
}

export interface TimelineExportSequenceResult {
  cancelled: boolean;
  jobId: string | null;
  outputPath: string | null;
}

interface TimelineExportContext {
  project: AppState['projects'][number];
  sequence: TimelineSequence;
}

export function buildTimelineExportRequest({
  state,
  sequenceId,
  outputPath,
}: BuildTimelineExportRequestOptions): TimelineExportParams {
  const { project, sequence } = resolveTimelineExportContext(state, sequenceId);
  const sequenceTracks = state.timelineTracks
    .filter((track) => track.sequenceId === sequence.id)
    .sort((left, right) => left.orderIndex - right.orderIndex);
  const trackIds = new Set(sequenceTracks.map((track) => track.id));
  const sequenceClips = state.timelineClips.filter((clip) => trackIds.has(clip.trackId));
  const playRange = resolveTimelinePlayRange(sequence);
  const fps = Math.max(1, Math.round(sequence.fps || project.fps || 24));
  const frameDurationMs = 1000 / fps;
  const frameCount = Math.max(1, Math.ceil(Math.max(playRange.durationMs, 1) / frameDurationMs));
  const audioLayers = buildTimelineExportAudioLayers({
    tracks: sequenceTracks,
    clips: sequenceClips,
    mediaAssets: state.mediaAssets,
    playRangeStartMs: playRange.startMs,
    playRangeEndMs: playRange.endMs,
  });

  const frames = Array.from({ length: frameCount }, (_, frameIndex) => {
    const timeMs = playRange.startMs + frameIndex * frameDurationMs;
    const composition = resolveSequenceComposition({
      sequence,
      tracks: sequenceTracks,
      clips: sequenceClips,
      clipRetakeTakes: state.clipRetakeTakes,
      mediaAssets: state.mediaAssets,
      timeMs,
    });
    const blockingIssue = composition.issues.find((issue) => BLOCKING_EXPORT_ISSUES.has(issue.code));
    if (blockingIssue) {
      throw new Error(formatBlockingIssueMessage(blockingIssue, composition.resolvedTimeMs, fps));
    }

    return {
      time_ms: Math.round(composition.resolvedTimeMs),
      layers: composition.layers.map((layer) => ({
        source_path: layer.sourcePath,
        media_type: layer.mediaType,
        source_time_ms: Math.max(0, Math.round(layer.sourceTimeMs)),
        opacity: layer.opacity,
        // A wipe's reveal and a zoom's scale travel only on the layers that
        // carry them; the backend reads their absence as none.
        ...(layer.insetLeft !== undefined || layer.insetRight !== undefined
          ? { inset_left: layer.insetLeft ?? 0, inset_right: layer.insetRight ?? 0 }
          : {}),
        ...(layer.scale !== undefined && layer.scale !== 1 ? { scale: layer.scale } : {}),
      })),
    };
  });

  return {
    sequence_name: sequence.name.slice(0, 256),
    width: project.dimensions?.width ?? 1920,
    height: project.dimensions?.height ?? 1080,
    fps,
    output_path: ensureMp4Extension(normalizePath(outputPath)),
    frames,
    audio_layers: audioLayers,
  };
}

export async function exportTimelineSequence({
  sequenceId,
  outputPath,
  store = useAppStore,
  electron = window.electron,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  onStatusChange,
  signal,
  watchOptions,
}: ExportTimelineSequenceOptions): Promise<TimelineExportSequenceResult> {
  const initialState = store.getState();
  if (!initialState.systemInfo.backendConnected) {
    throw new Error('The AI backend is not running.');
  }

  const { sequence } = resolveTimelineExportContext(initialState, sequenceId);
  const destinationPath = await resolveTimelineExportDestinationPath({
    electron,
    sequenceName: sequence.name,
    outputPath,
  });

  if (!destinationPath || signal?.aborted) {
    return {
      cancelled: true,
      jobId: null,
      outputPath: null,
    };
  }

  onStatusChange?.({
    isExporting: true,
    status: 'exporting',
    progress: 0,
    activeJobId: null,
    errorMessage: null,
    outputPath: null,
  });

  try {
    const request = buildTimelineExportRequest({
      state: store.getState(),
      sequenceId: sequence.id,
      outputPath: destinationPath,
    });

    const submitResult = await electron.generation.exportTimelineSequence(request);
    if (!submitResult.success || !submitResult.jobId) {
      throw new Error(submitResult.error || 'Timeline export failed to start.');
    }

    const jobId = submitResult.jobId;
    onStatusChange?.({
      isExporting: true,
      status: 'exporting',
      progress: 0,
      activeJobId: jobId,
      errorMessage: null,
      outputPath: null,
    });

    // The shared job watch (#J1/#J7): one failed status read no longer ends
    // tracking while the backend keeps rendering - reads are retried under
    // the error budget - and an abort cancels the backend job.
    const watch = await watchJob({
      jobId,
      getStatus: (id) => electron.generation.getStatus(id),
      signal,
      pollIntervalMs,
      maxPollIntervalMs: Math.max(pollIntervalMs, 2000),
      ...(watchOptions ?? {}),
      onUpdate: (update) => {
        onStatusChange?.({
          isExporting: true,
          status: 'exporting',
          progress: update.progress,
          activeJobId: jobId,
          errorMessage: null,
          outputPath: null,
        });
      },
    });

    if (watch.kind === 'aborted') {
      await electron.generation.cancel?.(jobId).catch(() => undefined);
      onStatusChange?.({
        isExporting: false,
        status: 'idle',
        activeJobId: null,
        errorMessage: null,
        outputPath: null,
      });
      return { cancelled: true, jobId, outputPath: null };
    }
    if (watch.kind === 'lost') {
      throw new Error(TIMELINE_EXPORT_LOST_MESSAGE);
    }
    if (watch.kind === 'stalled') {
      throw new Error(TIMELINE_EXPORT_STALLED_MESSAGE);
    }
    const finalStatus: JobStatus = watch.status;

    if (finalStatus.status === 'completed') {
      const resolvedOutputPath = normalizePath(
        (typeof finalStatus.result?.output_path === 'string' && finalStatus.result.output_path) || destinationPath,
      );

      onStatusChange?.({
        isExporting: false,
        status: 'success',
        progress: finalStatus.progress ?? 100,
        activeJobId: null,
        errorMessage: null,
        outputPath: resolvedOutputPath,
      });

      return {
        cancelled: false,
        jobId,
        outputPath: resolvedOutputPath,
      };
    }

    if (finalStatus.status === 'cancelled') {
      const message = TIMELINE_EXPORT_CANCELLED_MESSAGE;
      onStatusChange?.({
        isExporting: false,
        status: 'error',
        progress: finalStatus.progress ?? 0,
        activeJobId: null,
        errorMessage: message,
        outputPath: null,
      });

      return {
        cancelled: true,
        jobId,
        outputPath: null,
      };
    }

    throw new Error(finalStatus.error || 'Timeline export failed.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Timeline export failed.';
    onStatusChange?.({
      isExporting: false,
      status: 'error',
      activeJobId: null,
      errorMessage: message,
      outputPath: null,
    });
    throw error instanceof Error ? error : new Error(message);
  }
}

function resolveTimelineExportContext(state: AppState, requestedSequenceId?: string): TimelineExportContext {
  const activeProject = state.projects.find((project) => project.id === state.activeProjectId) ?? null;
  // Explicit request first, then the active sequence, then the project's own.
  const requestedSequence = requestedSequenceId
    ? state.timelineSequences.find((item) => item.id === requestedSequenceId)
    : undefined;
  const sequence =
    requestedSequence ??
    state.timelineSequences.find((item) => item.id === state.activeTimelineSequenceId) ??
    state.timelineSequences.find((item) => item.id === activeProject?.timelineSequenceId) ??
    null;

  if (!sequence) {
    throw new Error('Select a timeline sequence before exporting.');
  }

  const project = state.projects.find((item) => item.id === sequence.projectId) ?? activeProject;
  if (!project) {
    throw new Error('The active timeline sequence is not attached to a project.');
  }

  return { project, sequence };
}

async function resolveTimelineExportDestinationPath({
  electron,
  sequenceName,
  outputPath,
}: {
  electron: TimelineExportElectronApi;
  sequenceName: string;
  outputPath?: string;
}) {
  if (outputPath) {
    return ensureMp4Extension(normalizePath(outputPath));
  }

  const settings = await electron.settings.get();
  const downloadsPath = await electron.app.getPath('downloads');
  const baseDirectory = normalizePath((settings.defaultOutputPath || downloadsPath).trim());
  const defaultPath = joinPath(baseDirectory, `${sanitizeFilename(sequenceName)}.mp4`);
  const selectedPath = await electron.dialog.saveFile({
    defaultPath,
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
  });

  return selectedPath ? ensureMp4Extension(normalizePath(selectedPath)) : null;
}

function formatBlockingIssueMessage(
  issue: TimelineCompositionIssue,
  timeMs: number,
  fps: number,
) {
  return `${issue.message} (${formatFullTimecode(timeMs, fps)})`;
}

function ensureMp4Extension(path: string) {
  return /\.mp4$/i.test(path) ? path : `${path}.mp4`;
}

function joinPath(directory: string, fileName: string) {
  return `${directory.replace(/[\\/]+$/, '')}/${fileName}`;
}

function normalizePath(path: string) {
  return path.replace(/\\/g, '/');
}

function sanitizeFilename(name: string) {
  const sanitized = Array.from(name)
    .map((character) => {
      const code = character.charCodeAt(0);
      if (code >= 0 && code <= 31) {
        return '-';
      }

      return /[<>:"/\\|?*]/.test(character) ? '-' : character;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');

  return sanitized || 'timeline-export';
}

function buildTimelineExportAudioLayers({
  tracks,
  clips,
  mediaAssets,
  playRangeStartMs,
  playRangeEndMs,
}: {
  tracks: TimelineTrack[];
  clips: AppState['timelineClips'];
  mediaAssets: AppState['mediaAssets'];
  playRangeStartMs: number;
  playRangeEndMs: number;
}): TimelineExportAudioLayerParams[] {
  const audioSoloTrackIds = new Set(
    tracks.filter((track) => track.kind === 'audio' && track.solo && !track.muted).map((track) => track.id),
  );
  const mediaAssetById = new Map(mediaAssets.map((asset) => [asset.id, asset]));

  return tracks
    .filter((track) => track.kind === 'audio')
    .flatMap((track) => {
      if (track.muted) {
        return [];
      }

      if (audioSoloTrackIds.size > 0 && !audioSoloTrackIds.has(track.id)) {
        return [];
      }

      return clips
        .filter((clip) => clip.trackId === track.id)
        .map((clip) => {
          const mediaAsset = mediaAssetById.get(clip.mediaAssetId);
          if (mediaAsset?.type !== 'audio') {
            return null;
          }

          const clipStartMs = clip.startMs;
          const clipEndMs = clip.startMs + clip.durationMs;
          const audibleStartMs = Math.max(clipStartMs, playRangeStartMs);
          const audibleEndMs = Math.min(clipEndMs, playRangeEndMs);
          if (audibleEndMs <= audibleStartMs) {
            return null;
          }

          const clipOffsetMs = Math.max(0, audibleStartMs - clipStartMs);
          return {
            source_path: mediaAsset.path,
            source_time_ms: Math.max(0, Math.round(clip.sourceInMs + clipOffsetMs)),
            timeline_offset_ms: Math.max(0, Math.round(audibleStartMs - playRangeStartMs)),
            duration_ms: Math.max(1, Math.round(audibleEndMs - audibleStartMs)),
            clip_offset_ms: Math.round(clipOffsetMs),
            clip_duration_ms: Math.max(1, Math.round(clip.durationMs)),
            gain: clip.gain,
            fade_in_ms: clip.fadeInMs,
            fade_out_ms: clip.fadeOutMs,
          } satisfies TimelineExportAudioLayerParams;
        })
        .filter((layer): layer is TimelineExportAudioLayerParams => Boolean(layer));
    });
}
