import { create } from 'zustand';
import { persist, type StateStorage } from 'zustand/middleware';
import { createDebouncedJSONStorage } from './debouncedPersistStorage';
import {
  createIndexedDbBackend,
  createMigratingStateStorage,
  resolveIndexedDbFactory,
} from './indexedDbStorage';
import type { AppState } from './appStore.types';
import { pushNotice } from '@/features/notices/notices';
import { toIterationThumbnailUrl } from '@/features/jobs/jobOutput';
import type { ProjectTemplate } from '@/types/template';
import type { AssetRecord } from '@/types/assets';
import type { MediaAsset } from '@/types/media';
import type { IterationNode } from '@/types/iteration';
import {
  restoreAssetPlaceholders,
  restoreMediaAssetPlaceholders,
  stripAssetPlaceholders,
  stripMediaAssetPlaceholders,
} from '@/features/assets/assetRecords';
import {
  DEFAULT_CANVAS_CONTROL_LAYER_MASK,
  DEFAULT_REGION_MASK,
  type CanvasControlLayer,
  type Element,
  type ImportDraft,
  type ImportDraftElementCandidate,
  type ImportDraftIssue,
  type ImportDraftScene,
  type Project,
  type RegionMask,
  type SceneShotBeat,
  type Scene,
} from '@/types/project';
import type {
  ClipGenerationBinding,
  ClipRetakeTake,
  TimelineBeatMarker,
  TimelineClip,
  TimelineClipRetakeRange,
  TimelineClipRetakeRangeStatus,
  ClipRetakeTakeStatus,
  TimelineTrack,
} from '@/types/timeline';
import {
  LEFT_DOCK_MAX_WIDTH,
  LEFT_DOCK_MIN_WIDTH,
  RIGHT_DOCK_MAX_WIDTH,
  RIGHT_DOCK_MIN_WIDTH,
  clampDockWidth,
  createDefaultLayoutPreferences,
  normalizeCollapsedGenerateSections,
  normalizeReviewDensity,
} from './layoutPreferences';

// Slice imports
import { uiInitialState, createUIActions } from './slices/uiSlice';
import { editInitialState, createEditActions } from './slices/editSlice';
import { generationInitialState, createGenerationActions } from './slices/generationSlice';
import { modelsInitialState, createModelsActions } from './slices/modelsSlice';
import { provisioningInitialState, createProvisioningActions } from './slices/provisioningSlice';
import { projectInitialState, createProjectActions } from './slices/projectSlice';
import { workflowInitialState, createWorkflowActions } from './slices/workflowSlice';
import {
  promptStudioInitialState,
  createPromptStudioActions,
  refreshBuiltInPromptTemplates,
} from './slices/promptStudioSlice';
import type { PromptTemplate } from '@/types/promptStudio';
import { generationPreviewInitialState, createGenerationPreviewActions } from './slices/generationPreviewSlice';
import {
  iterationInitialState,
  createIterationActions,
  capIterationGraphForPersist,
} from './slices/iterationSlice';
import { collectionsInitialState, createCollectionsActions } from './slices/collectionsSlice';
import { mediaTimelineInitialState, createMediaTimelineActions } from './slices/mediaTimelineSlice';
import { timelineInitialState, createTimelineActions } from './slices/timelineSlice';
import { pipelineInitialState, createPipelineActions } from './slices/pipelineSlice';
import type { PipelineDefinition } from '@/types/pipeline';
import { accelerationInitialState, createAccelerationActions } from './slices/accelerationSlice';
import { batchQueueInitialState, createBatchQueueActions } from './slices/batchQueueSlice';

// Re-exports: local types
export type {
  RecentProject,
  GenerationJobParams,
  GenerationJobResult,
  GenerationJob,
  BatchJob,
} from './appStore.types';

// Re-exports: external types (backward compat for consumers importing from this module)
export type {
  WorkflowStepState,
  WorkflowStepRecord,
  WorkflowRunRecord,
  WorkflowRunInput,
  WorkflowGraph,
  WorkflowGraphNode,
  WorkflowGraphInput,
  WorkflowGraphEdge,
  WorkflowRecord,
} from '@/types/workflow';

export type { ProjectTemplate } from '@/types/template';
export type { ModelInfo, ModelStatus } from '@/types/model';
export type { AppState } from './appStore.types';

// Re-exports: constants now owned by slices
export { DEFAULT_WORKFLOWS } from './slices/workflowSlice';

const MIN_TIMELINE_RETAKE_RANGE_DURATION_MS = 120;

function createMemoryStorage(): StateStorage {
  const storage = new Map<string, string>();

  return {
    getItem: (name) => storage.get(name) ?? null,
    setItem: (name, value) => {
      storage.set(name, value);
    },
    removeItem: (name) => {
      storage.delete(name);
    },
  };
}

const nodeTestStorage = createMemoryStorage();

function normalizeRegionMask(mask: Partial<RegionMask> | undefined): RegionMask {
  const source = mask ?? DEFAULT_REGION_MASK;

  return {
    type: source.type ?? DEFAULT_REGION_MASK.type,
    brushSize: typeof source.brushSize === 'number' ? source.brushSize : undefined,
    points: Array.isArray(source.points)
      ? source.points.map((point) => ({
          x: typeof point?.x === 'number' ? point.x : 0,
          y: typeof point?.y === 'number' ? point.y : 0,
        }))
      : [],
    bounds: {
      x: typeof source.bounds?.x === 'number' ? source.bounds.x : DEFAULT_REGION_MASK.bounds.x,
      y: typeof source.bounds?.y === 'number' ? source.bounds.y : DEFAULT_REGION_MASK.bounds.y,
      width:
        typeof source.bounds?.width === 'number'
          ? source.bounds.width
          : DEFAULT_REGION_MASK.bounds.width,
      height:
        typeof source.bounds?.height === 'number'
          ? source.bounds.height
          : DEFAULT_REGION_MASK.bounds.height,
    },
    featherRadius:
      typeof source.featherRadius === 'number'
        ? source.featherRadius
        : DEFAULT_REGION_MASK.featherRadius,
    blendEdges:
      typeof source.blendEdges === 'boolean'
        ? source.blendEdges
        : DEFAULT_REGION_MASK.blendEdges,
  };
}

function normalizeCanvasControlLayer(
  layer: Partial<CanvasControlLayer> | undefined,
  sceneId: string,
): CanvasControlLayer | null {
  if (!layer || typeof layer.id !== 'string' || layer.id.length === 0) {
    return null;
  }

  return {
    id: layer.id,
    sceneId,
    name: typeof layer.name === 'string' && layer.name.length > 0 ? layer.name : 'Control Layer',
    type:
      layer.type === 'reference-image' || layer.type === 'inpaint-mask' || layer.type === 'controlnet'
        ? layer.type
        : 'controlnet',
    mask: normalizeRegionMask(layer.mask ?? DEFAULT_CANVAS_CONTROL_LAYER_MASK),
    visible: typeof layer.visible === 'boolean' ? layer.visible : true,
    opacity: typeof layer.opacity === 'number' ? layer.opacity : 1,
    previewTint:
      typeof layer.previewTint === 'string' && layer.previewTint.length > 0
        ? layer.previewTint
        : '#d1d5db',
    sourceMediaAssetId:
      typeof layer.sourceMediaAssetId === 'string' ? layer.sourceMediaAssetId : undefined,
    sourcePath: typeof layer.sourcePath === 'string' ? layer.sourcePath : undefined,
    referenceSetId: typeof layer.referenceSetId === 'string' ? layer.referenceSetId : undefined,
    preprocessor: typeof layer.preprocessor === 'string' ? layer.preprocessor : undefined,
    weight: typeof layer.weight === 'number' ? layer.weight : undefined,
    startStep: typeof layer.startStep === 'number' ? layer.startStep : undefined,
    endStep: typeof layer.endStep === 'number' ? layer.endStep : undefined,
    controlMode: typeof layer.controlMode === 'string' ? layer.controlMode : undefined,
    prompt: typeof layer.prompt === 'string' ? layer.prompt : undefined,
    negativePrompt:
      typeof layer.negativePrompt === 'string' ? layer.negativePrompt : undefined,
    metadata:
      layer.metadata && typeof layer.metadata === 'object'
        ? { ...(layer.metadata as Record<string, unknown>) }
        : {},
  };
}

function normalizeElement(
  element: Partial<Element> | undefined,
  projectId: string,
): Element | null {
  if (!element || typeof element.id !== 'string' || element.id.length === 0) {
    return null;
  }

  return {
    id: element.id,
    projectId,
    type:
      element.type === 'character' ||
      element.type === 'object' ||
      element.type === 'location' ||
      element.type === 'style'
        ? element.type
        : 'character',
    name: typeof element.name === 'string' && element.name.length > 0 ? element.name : 'Untitled Element',
    aliases: Array.isArray(element.aliases)
      ? element.aliases.filter((value): value is string => typeof value === 'string')
      : [],
    description: typeof element.description === 'string' ? element.description : '',
    tags: Array.isArray(element.tags)
      ? element.tags.filter((value): value is string => typeof value === 'string')
      : [],
    continuityNotes: typeof element.continuityNotes === 'string' ? element.continuityNotes : '',
    referenceSetIds: Array.isArray(element.referenceSetIds)
      ? element.referenceSetIds.filter((value): value is string => typeof value === 'string')
      : [],
    heroMediaAssetId:
      typeof element.heroMediaAssetId === 'string' ? element.heroMediaAssetId : null,
    status:
      element.status === 'approved' || element.status === 'archived' || element.status === 'draft'
        ? element.status
        : 'draft',
    color: typeof element.color === 'string' && element.color.length > 0 ? element.color : '#9ca3af',
    metadata:
      element.metadata && typeof element.metadata === 'object'
        ? { ...(element.metadata as Record<string, unknown>) }
        : {},
  };
}

function normalizeSceneShotBeat(shotBeat: Partial<SceneShotBeat> | undefined): SceneShotBeat | null {
  if (!shotBeat || typeof shotBeat.id !== 'string' || shotBeat.id.length === 0) {
    return null;
  }

  return {
    id: shotBeat.id,
    summary: typeof shotBeat.summary === 'string' ? shotBeat.summary : '',
    promptSeed: typeof shotBeat.promptSeed === 'string' ? shotBeat.promptSeed : '',
    notes: typeof shotBeat.notes === 'string' ? shotBeat.notes : '',
    orderIndex: typeof shotBeat.orderIndex === 'number' ? shotBeat.orderIndex : 0,
    durationMs: typeof shotBeat.durationMs === 'number' ? shotBeat.durationMs : null,
    elementIds: Array.isArray(shotBeat.elementIds)
      ? shotBeat.elementIds.filter((value): value is string => typeof value === 'string')
      : [],
    metadata:
      shotBeat.metadata && typeof shotBeat.metadata === 'object'
        ? { ...(shotBeat.metadata as Record<string, unknown>) }
        : {},
  };
}

function normalizeTimelineBeatMarker(
  marker: Partial<TimelineBeatMarker> | undefined,
): TimelineBeatMarker | null {
  if (!marker || typeof marker.id !== 'string' || marker.id.length === 0) {
    return null;
  }

  return {
    id: marker.id,
    sourceBeatId:
      typeof marker.sourceBeatId === 'string' && marker.sourceBeatId.length > 0
        ? marker.sourceBeatId
        : marker.id,
    label: typeof marker.label === 'string' ? marker.label : '',
    promptSeed: typeof marker.promptSeed === 'string' ? marker.promptSeed : '',
    notes: typeof marker.notes === 'string' ? marker.notes : '',
    relativeStartMs:
      typeof marker.relativeStartMs === 'number' && Number.isFinite(marker.relativeStartMs)
        ? Math.max(0, Math.round(marker.relativeStartMs))
        : 0,
    durationMs:
      typeof marker.durationMs === 'number' && Number.isFinite(marker.durationMs)
        ? Math.max(0, Math.round(marker.durationMs))
        : null,
    elementIds: Array.isArray(marker.elementIds)
      ? marker.elementIds.filter((value): value is string => typeof value === 'string')
      : [],
  };
}

function normalizeTimelineClipRetakeRangeStatus(
  status: unknown,
): TimelineClipRetakeRangeStatus {
  switch (status) {
    case 'queued':
    case 'rendering':
    case 'candidate':
    case 'accepted':
      return status;
    default:
      return 'draft';
  }
}

function normalizeClipRetakeTakeStatus(status: unknown): ClipRetakeTakeStatus {
  switch (status) {
    case 'queued':
    case 'rendering':
    case 'candidate':
    case 'accepted':
    case 'rejected':
    case 'failed':
      return status;
    default:
      return 'draft';
  }
}

function normalizeTimelineClipRetakeBounds(
  startMs: number,
  endMs: number,
  clipDurationMs: number,
) {
  const maxDuration = Math.max(0, Math.round(clipDurationMs));
  if (maxDuration <= MIN_TIMELINE_RETAKE_RANGE_DURATION_MS) {
    return {
      startMs: 0,
      endMs: maxDuration,
    };
  }

  const clampedStart = Math.max(
    0,
    Math.min(Math.round(startMs), maxDuration - MIN_TIMELINE_RETAKE_RANGE_DURATION_MS),
  );
  const clampedEnd = Math.max(
    clampedStart + MIN_TIMELINE_RETAKE_RANGE_DURATION_MS,
    Math.min(Math.round(endMs), maxDuration),
  );

  return {
    startMs: clampedStart,
    endMs: Math.min(maxDuration, clampedEnd),
  };
}

function normalizeTimelineClipRetakeRange(
  range: Partial<TimelineClipRetakeRange> | undefined,
  clipId: string,
  clipDurationMs: number,
): TimelineClipRetakeRange | null {
  if (!range || typeof range.id !== 'string' || range.id.length === 0) {
    return null;
  }

  const requestedStartMs =
    typeof range.startMs === 'number' && Number.isFinite(range.startMs)
      ? range.startMs
      : 0;
  const requestedEndMs =
    typeof range.endMs === 'number' && Number.isFinite(range.endMs)
      ? range.endMs
      : requestedStartMs + MIN_TIMELINE_RETAKE_RANGE_DURATION_MS;
  const bounds = normalizeTimelineClipRetakeBounds(
    requestedStartMs,
    requestedEndMs,
    clipDurationMs,
  );

  return {
    id: range.id,
    clipId,
    startMs: bounds.startMs,
    endMs: bounds.endMs,
    status: normalizeTimelineClipRetakeRangeStatus(range.status),
    acceptedTakeId:
      typeof range.acceptedTakeId === 'string' && range.acceptedTakeId.length > 0
        ? range.acceptedTakeId
        : null,
    candidateTakeIds: Array.isArray(range.candidateTakeIds)
      ? Array.from(
          new Set(
            range.candidateTakeIds.filter((value): value is string => typeof value === 'string'),
          ),
        )
      : [],
    createdAt: typeof range.createdAt === 'string' ? range.createdAt : '',
    updatedAt: typeof range.updatedAt === 'string' ? range.updatedAt : '',
  };
}

function normalizeClipRetakeTake(
  take: Partial<ClipRetakeTake> | undefined,
): ClipRetakeTake | null {
  if (
    !take ||
    typeof take.id !== 'string' ||
    take.id.length === 0 ||
    typeof take.clipId !== 'string' ||
    take.clipId.length === 0 ||
    typeof take.retakeRangeId !== 'string' ||
    take.retakeRangeId.length === 0
  ) {
    return null;
  }

  return {
    id: take.id,
    clipId: take.clipId,
    retakeRangeId: take.retakeRangeId,
    mediaAssetId:
      typeof take.mediaAssetId === 'string' && take.mediaAssetId.length > 0
        ? take.mediaAssetId
        : null,
    prompt: typeof take.prompt === 'string' ? take.prompt : '',
    negativePrompt: typeof take.negativePrompt === 'string' ? take.negativePrompt : '',
    model: typeof take.model === 'string' ? take.model : '',
    settings:
      take.settings && typeof take.settings === 'object'
        ? { ...(take.settings as Record<string, unknown>) }
        : {},
    referenceSetIds: Array.isArray(take.referenceSetIds)
      ? Array.from(
          new Set(
            take.referenceSetIds.filter((value): value is string => typeof value === 'string'),
          ),
        )
      : [],
    status: normalizeClipRetakeTakeStatus(take.status),
    createdAt: typeof take.createdAt === 'string' ? take.createdAt : '',
    updatedAt: typeof take.updatedAt === 'string' ? take.updatedAt : '',
  };
}

/** The message a generation carries when a restart cut it off mid-run. */
export const INTERRUPTED_GENERATION_MESSAGE = 'Stopped when the app closed. Generate again to retry.';

/**
 * A job's progress is watched in memory only, so a clip binding or retake
 * take saved as queued or running can never finish after a restart. Loading
 * marks it failed, which frees the clip for a new run.
 */
export function settleInterruptedClipGenerations(
  bindings: ClipGenerationBinding[],
  takes: ClipRetakeTake[],
): { bindings: ClipGenerationBinding[]; takes: ClipRetakeTake[] } {
  return {
    bindings: bindings.map((binding) => {
      const status = binding?.lastRunSummary?.status;
      return status === 'queued' || status === 'running'
        ? {
            ...binding,
            lastRunSummary: {
              ...binding.lastRunSummary!,
              status: 'failed',
              completedAt: null,
              errorMessage: INTERRUPTED_GENERATION_MESSAGE,
            },
          }
        : binding;
    }),
    takes: takes.map((take) =>
      take.status === 'queued' || take.status === 'rendering' ? { ...take, status: 'failed' } : take,
    ),
  };
}

function normalizeClipRetakeTakes(
  clipRetakeTakes: ClipRetakeTake[] | undefined,
): ClipRetakeTake[] {
  if (!Array.isArray(clipRetakeTakes)) {
    return [];
  }

  return clipRetakeTakes
    .map((take) => normalizeClipRetakeTake(take))
    .filter((take): take is ClipRetakeTake => Boolean(take));
}

function resolveTimelineClipRetakeRangeStatus(
  takes: ClipRetakeTake[],
  acceptedTakeId: string | null,
): TimelineClipRetakeRangeStatus {
  if (acceptedTakeId) {
    return 'accepted';
  }

  if (takes.some((take) => take.status === 'rendering')) {
    return 'rendering';
  }

  if (takes.some((take) => take.status === 'queued')) {
    return 'queued';
  }

  if (takes.some((take) => take.status === 'candidate')) {
    return 'candidate';
  }

  return 'draft';
}

function reconcileTimelineClipRetakes(
  timelineClips: TimelineClip[],
  clipRetakeTakes: ClipRetakeTake[],
): {
  timelineClips: TimelineClip[];
  clipRetakeTakes: ClipRetakeTake[];
} {
  const rangeLookup = new Map<string, { clipId: string }>();
  for (const clip of timelineClips) {
    for (const range of clip.retakeRanges) {
      rangeLookup.set(range.id, { clipId: clip.id });
    }
  }

  const validTakes = clipRetakeTakes.filter((take) => {
    const range = rangeLookup.get(take.retakeRangeId);
    return range?.clipId === take.clipId;
  });
  const takesByRangeId = new Map<string, ClipRetakeTake[]>();

  for (const take of validTakes) {
    const current = takesByRangeId.get(take.retakeRangeId) ?? [];
    current.push(take);
    takesByRangeId.set(take.retakeRangeId, current);
  }

  const acceptedTakeIds = new Set<string>();
  const nextTimelineClips = timelineClips.map((clip) => ({
    ...clip,
    retakeRanges: clip.retakeRanges.map((range) => {
      const rangeTakes = takesByRangeId.get(range.id) ?? [];
      const candidateTakeIds = Array.from(new Set(rangeTakes.map((take) => take.id)));
      let acceptedTakeId =
        range.acceptedTakeId && candidateTakeIds.includes(range.acceptedTakeId)
          ? range.acceptedTakeId
          : null;

      if (!acceptedTakeId) {
        acceptedTakeId =
          rangeTakes.find((take) => take.status === 'accepted')?.id ?? null;
      }

      if (acceptedTakeId) {
        acceptedTakeIds.add(acceptedTakeId);
      }

      return {
        ...range,
        acceptedTakeId,
        candidateTakeIds,
        status: resolveTimelineClipRetakeRangeStatus(rangeTakes, acceptedTakeId),
      };
    }),
  }));

  const nextClipRetakeTakes = validTakes.map((take) =>
    acceptedTakeIds.has(take.id)
      ? { ...take, status: 'accepted' as const }
      : take.status === 'accepted'
        ? { ...take, status: 'candidate' as const }
        : take,
  );

  return {
    timelineClips: nextTimelineClips,
    clipRetakeTakes: nextClipRetakeTakes,
  };
}

function normalizeTimelineClip(clip: Partial<TimelineClip> | undefined): TimelineClip | null {
  if (
    !clip ||
    typeof clip.id !== 'string' ||
    clip.id.length === 0 ||
    typeof clip.trackId !== 'string' ||
    clip.trackId.length === 0 ||
    typeof clip.mediaAssetId !== 'string' ||
    clip.mediaAssetId.length === 0
  ) {
    return null;
  }

  // Capture the narrowed id so it stays `string` inside the closures below;
  // property narrowing is otherwise lost across nested callbacks.
  const clipId = clip.id;

  const storyboardBeatMarkers = Array.isArray(clip.storyboardBeatMarkers)
    ? clip.storyboardBeatMarkers
        .map((marker) => normalizeTimelineBeatMarker(marker))
        .filter((marker): marker is TimelineBeatMarker => Boolean(marker))
    : [];
  const durationMs =
    typeof clip.durationMs === 'number' && Number.isFinite(clip.durationMs)
      ? Math.max(0, Math.round(clip.durationMs))
      : 0;
  const storyboardDerived =
    typeof clip.storyboardDerived === 'boolean'
      ? (clip.storyboardDerived || storyboardBeatMarkers.length > 0)
      : storyboardBeatMarkers.length > 0;

  return {
    id: clip.id,
    trackId: clip.trackId,
    mediaAssetId: clip.mediaAssetId,
    sceneId: typeof clip.sceneId === 'string' ? clip.sceneId : null,
    startMs:
      typeof clip.startMs === 'number' && Number.isFinite(clip.startMs)
        ? Math.max(0, Math.round(clip.startMs))
        : 0,
    durationMs,
    sourceInMs:
      typeof clip.sourceInMs === 'number' && Number.isFinite(clip.sourceInMs)
        ? Math.max(0, Math.round(clip.sourceInMs))
        : 0,
    sourceOutMs:
      typeof clip.sourceOutMs === 'number' && Number.isFinite(clip.sourceOutMs)
        ? Math.max(0, Math.round(clip.sourceOutMs))
        : 0,
    transitionIn: clip.transitionIn ?? null,
    transitionOut: clip.transitionOut ?? null,
    gain:
      typeof clip.gain === 'number' && Number.isFinite(clip.gain)
        ? Math.max(0, Math.min(2, clip.gain))
        : 1,
    fadeInMs:
      typeof clip.fadeInMs === 'number' && Number.isFinite(clip.fadeInMs)
        ? Math.max(0, Math.round(clip.fadeInMs))
        : 0,
    fadeOutMs:
      typeof clip.fadeOutMs === 'number' && Number.isFinite(clip.fadeOutMs)
        ? Math.max(0, Math.round(clip.fadeOutMs))
        : 0,
    label: typeof clip.label === 'string' ? clip.label : 'Timeline Clip',
    posterUrl: typeof clip.posterUrl === 'string' ? clip.posterUrl : null,
    referenceSetIds: Array.isArray(clip.referenceSetIds)
      ? clip.referenceSetIds.filter((value): value is string => typeof value === 'string')
      : [],
    generationBindingId:
      typeof clip.generationBindingId === 'string' ? clip.generationBindingId : null,
    retakeRanges: Array.isArray(clip.retakeRanges)
      ? clip.retakeRanges
          .map((range) => normalizeTimelineClipRetakeRange(range, clipId, durationMs))
          .filter((range): range is TimelineClipRetakeRange => Boolean(range))
      : [],
    storyboardDerived,
    storyboardBeatMarkers,
    storyboardDerivedAt:
      storyboardDerived
        ? (
            typeof clip.storyboardDerivedAt === 'string'
              ? clip.storyboardDerivedAt
              : (typeof clip.updatedAt === 'string' ? clip.updatedAt : null)
          )
        : null,
    createdAt: typeof clip.createdAt === 'string' ? clip.createdAt : '',
    updatedAt: typeof clip.updatedAt === 'string' ? clip.updatedAt : '',
  };
}

function normalizeTimelineTrack(track: Partial<TimelineTrack> | undefined): TimelineTrack | null {
  if (
    !track ||
    typeof track.id !== 'string' ||
    track.id.length === 0 ||
    typeof track.sequenceId !== 'string' ||
    track.sequenceId.length === 0
  ) {
    return null;
  }

  return {
    id: track.id,
    sequenceId: track.sequenceId,
    kind:
      track.kind === 'video' || track.kind === 'image' || track.kind === 'audio' || track.kind === 'overlay'
        ? track.kind
        : 'video',
    name: typeof track.name === 'string' && track.name.length > 0 ? track.name : 'Timeline Track',
    clipIds: Array.isArray(track.clipIds)
      ? track.clipIds.filter((value): value is string => typeof value === 'string')
      : [],
    orderIndex:
      typeof track.orderIndex === 'number' && Number.isFinite(track.orderIndex)
        ? Math.max(0, Math.round(track.orderIndex))
        : 0,
    locked: track.locked === true,
    muted: track.muted === true,
    solo: track.solo === true,
    hidden: track.hidden === true,
  };
}

function normalizeTimelineTracks(timelineTracks: TimelineTrack[] | undefined): TimelineTrack[] {
  if (!Array.isArray(timelineTracks)) {
    return [];
  }

  return timelineTracks
    .map((track) => normalizeTimelineTrack(track))
    .filter((track): track is TimelineTrack => Boolean(track));
}

function normalizeTimelineClips(timelineClips: TimelineClip[] | undefined): TimelineClip[] {
  if (!Array.isArray(timelineClips)) {
    return [];
  }

  return timelineClips
    .map((clip) => normalizeTimelineClip(clip))
    .filter((clip): clip is TimelineClip => Boolean(clip));
}

function normalizeImportDraftIssue(
  issue: Partial<ImportDraftIssue> | undefined,
): ImportDraftIssue | null {
  if (!issue || typeof issue.id !== 'string' || issue.id.length === 0) {
    return null;
  }

  return {
    id: issue.id,
    severity:
      issue.severity === 'info' || issue.severity === 'warning' || issue.severity === 'error'
        ? issue.severity
        : 'warning',
    code: typeof issue.code === 'string' ? issue.code : 'import-issue',
    message: typeof issue.message === 'string' ? issue.message : '',
    targetId: typeof issue.targetId === 'string' ? issue.targetId : undefined,
  };
}

function normalizeImportDraftElementCandidate(
  candidate: Partial<ImportDraftElementCandidate> | undefined,
): ImportDraftElementCandidate | null {
  if (!candidate || typeof candidate.id !== 'string' || candidate.id.length === 0) {
    return null;
  }

  return {
    id: candidate.id,
    type:
      candidate.type === 'character' ||
      candidate.type === 'object' ||
      candidate.type === 'location' ||
      candidate.type === 'style'
        ? candidate.type
        : 'character',
    name:
      typeof candidate.name === 'string' && candidate.name.length > 0
        ? candidate.name
        : 'Untitled Element',
    aliases: Array.isArray(candidate.aliases)
      ? candidate.aliases.filter((value): value is string => typeof value === 'string')
      : [],
    description: typeof candidate.description === 'string' ? candidate.description : '',
    tags: Array.isArray(candidate.tags)
      ? candidate.tags.filter((value): value is string => typeof value === 'string')
      : [],
    continuityNotes:
      typeof candidate.continuityNotes === 'string' ? candidate.continuityNotes : '',
    referenceSetIds: Array.isArray(candidate.referenceSetIds)
      ? candidate.referenceSetIds.filter((value): value is string => typeof value === 'string')
      : [],
    heroMediaAssetId:
      typeof candidate.heroMediaAssetId === 'string' ? candidate.heroMediaAssetId : null,
    color:
      typeof candidate.color === 'string' && candidate.color.length > 0
        ? candidate.color
        : '#9ca3af',
    mergeTargetElementId:
      typeof candidate.mergeTargetElementId === 'string' ? candidate.mergeTargetElementId : null,
    accepted: typeof candidate.accepted === 'boolean' ? candidate.accepted : true,
    metadata:
      candidate.metadata && typeof candidate.metadata === 'object'
        ? { ...(candidate.metadata as Record<string, unknown>) }
        : {},
  };
}

function normalizeImportDraftScene(
  sceneDraft: Partial<ImportDraftScene> | undefined,
): ImportDraftScene | null {
  if (!sceneDraft || typeof sceneDraft.id !== 'string' || sceneDraft.id.length === 0) {
    return null;
  }

  return {
    id: sceneDraft.id,
    name: typeof sceneDraft.name === 'string' && sceneDraft.name.length > 0 ? sceneDraft.name : 'Untitled Scene',
    summary: typeof sceneDraft.summary === 'string' ? sceneDraft.summary : '',
    promptSeed: typeof sceneDraft.promptSeed === 'string' ? sceneDraft.promptSeed : '',
    notes: typeof sceneDraft.notes === 'string' ? sceneDraft.notes : '',
    orderIndex: typeof sceneDraft.orderIndex === 'number' ? sceneDraft.orderIndex : 0,
    elementCandidateIds: Array.isArray(sceneDraft.elementCandidateIds)
      ? sceneDraft.elementCandidateIds.filter((value): value is string => typeof value === 'string')
      : [],
    shotBeats: Array.isArray(sceneDraft.shotBeats)
      ? sceneDraft.shotBeats
          .map((shotBeat) => normalizeSceneShotBeat(shotBeat))
          .filter((shotBeat): shotBeat is SceneShotBeat => Boolean(shotBeat))
      : [],
    accepted: typeof sceneDraft.accepted === 'boolean' ? sceneDraft.accepted : true,
    metadata:
      sceneDraft.metadata && typeof sceneDraft.metadata === 'object'
        ? { ...(sceneDraft.metadata as Record<string, unknown>) }
        : {},
  };
}

function normalizeStoryboardImportDraft(
  draft: Partial<ImportDraft> | undefined,
): ImportDraft | null {
  if (
    !draft ||
    typeof draft.id !== 'string' ||
    draft.id.length === 0 ||
    typeof draft.projectId !== 'string' ||
    draft.projectId.length === 0
  ) {
    return null;
  }

  return {
    id: draft.id,
    projectId: draft.projectId,
    title: typeof draft.title === 'string' ? draft.title : '',
    sourceText: typeof draft.sourceText === 'string' ? draft.sourceText : '',
    sceneDrafts: Array.isArray(draft.sceneDrafts)
      ? draft.sceneDrafts
          .map((sceneDraft) => normalizeImportDraftScene(sceneDraft))
          .filter((sceneDraft): sceneDraft is ImportDraftScene => Boolean(sceneDraft))
      : [],
    elementDrafts: Array.isArray(draft.elementDrafts)
      ? draft.elementDrafts
          .map((candidate) => normalizeImportDraftElementCandidate(candidate))
          .filter((candidate): candidate is ImportDraftElementCandidate => Boolean(candidate))
      : [],
    issues: Array.isArray(draft.issues)
      ? draft.issues
          .map((issue) => normalizeImportDraftIssue(issue))
          .filter((issue): issue is ImportDraftIssue => Boolean(issue))
      : [],
    status:
      draft.status === 'reviewing' || draft.status === 'approved' || draft.status === 'draft'
        ? draft.status
        : 'draft',
    createdAt: typeof draft.createdAt === 'string' ? draft.createdAt : '',
    updatedAt: typeof draft.updatedAt === 'string' ? draft.updatedAt : '',
    metadata:
      draft.metadata && typeof draft.metadata === 'object'
        ? { ...(draft.metadata as Record<string, unknown>) }
        : {},
  };
}

function normalizeStoryboardImportDrafts(importDrafts: ImportDraft[] | undefined): ImportDraft[] {
  if (!Array.isArray(importDrafts)) {
    return [];
  }

  return importDrafts
    .map((draft) => normalizeStoryboardImportDraft(draft))
    .filter((draft): draft is ImportDraft => Boolean(draft));
}

function normalizeScene(scene: Scene): Scene {
  const canvasControlLayers = Array.isArray(scene.canvasControlLayers)
    ? scene.canvasControlLayers
        .map((layer) => normalizeCanvasControlLayer(layer, scene.id))
        .filter((layer): layer is CanvasControlLayer => Boolean(layer))
    : [];

  const activeCanvasControlLayerId =
    typeof scene.activeCanvasControlLayerId === 'string' &&
    canvasControlLayers.some((layer) => layer.id === scene.activeCanvasControlLayerId)
      ? scene.activeCanvasControlLayerId
      : (canvasControlLayers[0]?.id ?? null);

  return {
    ...scene,
    referenceSetIds: Array.isArray(scene.referenceSetIds) ? scene.referenceSetIds : [],
    elementIds: Array.isArray(scene.elementIds) ? scene.elementIds : [],
    shotBeats: Array.isArray(scene.shotBeats)
      ? scene.shotBeats
          .map((shotBeat) => normalizeSceneShotBeat(shotBeat))
          .filter((shotBeat): shotBeat is SceneShotBeat => Boolean(shotBeat))
      : [],
    timelineClipIds: Array.isArray(scene.timelineClipIds) ? scene.timelineClipIds : [],
    canvasControlLayers,
    activeCanvasControlLayerId,
  };
}

function normalizeProjects(projects: Project[] | undefined): Project[] {
  if (!Array.isArray(projects)) {
    return [];
  }

  return projects.map((project) => ({
    ...project,
    elements: Array.isArray(project.elements)
      ? project.elements
          .map((element) => normalizeElement(element, project.id))
          .filter((element): element is Element => Boolean(element))
      : [],
    referenceSetIds: Array.isArray(project.referenceSetIds) ? project.referenceSetIds : [],
    scenes: Array.isArray(project.scenes) ? project.scenes.map((scene) => normalizeScene(scene)) : [],
  }));
}

function getLegacyLocalStorage(): StateStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }

    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
  } catch {
    // Some browser contexts expose localStorage but deny access.
  }

  return null;
}

let resolvedPersistStorage: StateStorage | null = null;

/**
 * IndexedDB wherever it exists (the Electron renderer), migrating the legacy
 * localStorage copy on first read. localStorage, then memory, remain the
 * synchronous fallbacks for environments without IndexedDB (node and jsdom
 * test runs), which keeps hydration synchronous there.
 */
function getPersistStorage(): StateStorage {
  if (resolvedPersistStorage) return resolvedPersistStorage;
  const factory = resolveIndexedDbFactory();
  const legacy = getLegacyLocalStorage();
  resolvedPersistStorage = factory
    ? createMigratingStateStorage({ backend: createIndexedDbBackend(factory), legacy })
    : (legacy ?? nodeTestStorage);
  return resolvedPersistStorage;
}

// Predefined project templates
export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'youtube-thumbnail',
    name: 'YouTube Thumbnail',
    description: 'High-impact 1280x720 thumbnail for YouTube videos',
    category: 'youtube',
    thumbnail: 'YT',
    settings: {
      width: 1280, height: 720, model: 'flux-dev', steps: 25, cfgScale: 7.5,
      prompt: 'cinematic YouTube thumbnail, dramatic lighting, bold text overlay area, professional, high contrast, vibrant colors',
      negativePrompt: 'blurry, low quality, distorted, ugly'
    }
  },
  {
    id: 'tiktok-vertical',
    name: 'TikTok/Reels',
    description: '9:16 vertical format for short-form video',
    category: 'social',
    thumbnail: '9:16',
    settings: {
      width: 720, height: 1280, model: 'flux-dev', steps: 25, cfgScale: 7.5,
      prompt: 'vertical mobile content, vibrant colors, eye-catching, social media style, modern aesthetic',
      negativePrompt: 'horizontal, landscape, blurry'
    }
  },
  {
    id: 'instagram-square',
    name: 'Instagram Post',
    description: '1:1 square format for Instagram feed',
    category: 'social',
    thumbnail: '1:1',
    settings: {
      width: 1080, height: 1080, model: 'flux-dev', steps: 25, cfgScale: 7.5,
      prompt: 'Instagram aesthetic, cohesive color palette, lifestyle photography style, polished, engaging',
      negativePrompt: 'low resolution, blurry, distorted'
    }
  },
  {
    id: 'story-vertical',
    name: 'Stories',
    description: '9:16 format for Instagram/Facebook Stories',
    category: 'social',
    thumbnail: 'ST',
    settings: {
      width: 1080, height: 1920, model: 'flux-dev', steps: 20, cfgScale: 7.0,
      prompt: 'story format, immersive, full screen, engaging, social media story aesthetic',
      negativePrompt: 'text, watermark, logo'
    }
  },
  {
    id: 'cinematic-wide',
    name: 'Cinematic Wide',
    description: '16:9 widescreen for cinematic content',
    category: 'art',
    thumbnail: 'CIN',
    settings: {
      width: 1920, height: 1080, model: 'flux-dev', steps: 30, cfgScale: 7.5,
      prompt: 'cinematic composition, film grain, anamorphic lens, dramatic lighting, movie still, high production value',
      negativePrompt: 'amateur, low quality, distorted, fisheye'
    }
  },
  {
    id: 'product-showcase',
    name: 'Product Showcase',
    description: 'Clean professional product photography',
    category: 'marketing',
    thumbnail: 'PRD',
    settings: {
      width: 1024, height: 1024, model: 'flux-dev', steps: 30, cfgScale: 8.0,
      prompt: 'professional product photography, clean background, studio lighting, commercial quality, sharp focus',
      negativePrompt: 'cluttered background, harsh shadows, blurry, amateur'
    }
  },
  {
    id: 'portrait-mode',
    name: 'AI Portrait',
    description: 'Optimized for AI portrait generation',
    category: 'art',
    thumbnail: 'POR',
    settings: {
      width: 896, height: 1152, model: 'flux-dev', steps: 25, cfgScale: 7.5,
      prompt: 'portrait, professional headshot, studio lighting, sharp focus, detailed skin texture, flattering angle',
      negativePrompt: 'deformed, ugly, duplicate, blurry, bad anatomy, disfigured, poorly drawn face'
    }
  },
  {
    id: 'wallpaper-4k',
    name: '4K Wallpaper',
    description: 'High-res desktop wallpaper',
    category: 'art',
    thumbnail: '4K',
    settings: {
      width: 1920, height: 1080, model: 'flux-dev', steps: 35, cfgScale: 7.5,
      prompt: 'desktop wallpaper, detailed, high resolution, crisp, clean composition, visually stunning',
      negativePrompt: 'busy, cluttered, low resolution, blurry'
    }
  }
];

/**
 * Every state field buildPersistedAppState reads. The memoized partialize
 * below rebuilds the persisted slice only when one of these changed by
 * reference, so a 60fps playhead tick or a job progress update - neither of
 * which is persisted - costs one array scan instead of a full rebuild, and
 * schedules no storage write at all. appStore.persist.test.ts asserts this
 * list matches what buildPersistedAppState actually reads.
 */
export const PERSISTED_SOURCE_KEYS = [
  'activeTab',
  'activeSubMode',
  'centerView',
  'firstRunProvisionDismissed',
  'layoutPreferences',
  'aspectRatio',
  'resolutionTier',
  'customWidth',
  'customHeight',
  'projects',
  'activeProjectId',
  'activeSceneId',
  'storyboardImportDrafts',
  'activeStoryboardImportDraftId',
  'promptHistory',
  'favoritePrompts',
  'customStylePresets',
  'userTemplates',
  'batchResults',
  'assetLibrary',
  'promptTemplates',
  'compositionLayers',
  'iterationNodes',
  'iterationBranches',
  'activeIterationId',
  'iterationView',
  'iterationComparisonMode',
  'collections',
  'pipelines',
  'availableTags',
  'taggingMode',
  'assetMetadata',
  'mediaAssets',
  'referenceSets',
  'timelineSequences',
  'timelineTracks',
  'timelineClips',
  'clipRetakeTakes',
  'clipGenerationBindings',
  'activeTimelineSequenceId',
  'activeTimelineClipId',
  'activeTimelineRetakeRangeId',
  'activeTimelineRetakeTakeId',
] as const satisfies readonly (keyof AppState)[];

/**
 * Persisted-shape version. 0 was every build before #J3 (localStorage, with
 * the dead darkMode / recentProjects / generationMode / migrationStatus keys);
 * 1 drops those keys and stores video/audio assets without placeholder SVGs;
 * 2 drops the composition layers the preview never drew (controlNet,
 * regionMasks - #J17).
 */
export const PERSIST_VERSION = 2;

const DEAD_COMPOSITION_LAYERS = ['controlNet', 'regionMasks'] as const;

const DEAD_PERSISTED_KEYS = ['darkMode', 'recentProjects', 'generationMode', 'migrationStatus'] as const;

/** Upgrades a persisted payload written by an older build to PERSIST_VERSION. */
export function migratePersistedAppState(persistedState: unknown, fromVersion: number): unknown {
  if (!persistedState || typeof persistedState !== 'object') return persistedState;
  const next: Record<string, unknown> = { ...(persistedState as Record<string, unknown>) };
  if (fromVersion < 1) {
    for (const key of DEAD_PERSISTED_KEYS) delete next[key];
    if (Array.isArray(next.assetLibrary)) {
      next.assetLibrary = (next.assetLibrary as AssetRecord[]).map((asset) =>
        asset && typeof asset === 'object' ? stripAssetPlaceholders(asset) : asset,
      );
    }
    if (Array.isArray(next.mediaAssets)) {
      next.mediaAssets = (next.mediaAssets as MediaAsset[]).map((asset) =>
        asset && typeof asset === 'object' ? stripMediaAssetPlaceholders(asset) : asset,
      );
    }
  }
  if (fromVersion < 2 && next.compositionLayers && typeof next.compositionLayers === 'object') {
    const layers: Record<string, unknown> = { ...(next.compositionLayers as Record<string, unknown>) };
    for (const key of DEAD_COMPOSITION_LAYERS) delete layers[key];
    next.compositionLayers = layers;
  }
  return next;
}

export function buildPersistedAppState(state: AppState) {
  const iterationGraph = capIterationGraphForPersist(state.iterationNodes, state.iterationBranches, {
    keepIds: [state.activeIterationId],
  });
  return {
    activeTab: state.activeTab,
    activeSubMode: state.activeSubMode,
    centerView: state.centerView,
    // #34 installer PR3: first-run overlay dismissal survives restarts.
    firstRunProvisionDismissed: state.firstRunProvisionDismissed,
    layoutPreferences: state.layoutPreferences,
    aspectRatio: state.aspectRatio,
    resolutionTier: state.resolutionTier,
    customWidth: state.customWidth,
    customHeight: state.customHeight,
    projects: state.projects,
    activeProjectId: state.activeProjectId,
    activeSceneId: state.activeSceneId,
    storyboardImportDrafts: state.storyboardImportDrafts,
    activeStoryboardImportDraftId: state.activeStoryboardImportDraftId,
    promptHistory: state.promptHistory.slice(0, 50),
    favoritePrompts: state.favoritePrompts,
    customStylePresets: state.customStylePresets,
    userTemplates: state.userTemplates,
    batchResults: state.batchResults.slice(0, 200),
    // Video/audio placeholders are rebuilt from `type` on load (#J3).
    assetLibrary: state.assetLibrary.slice(0, 500).map(stripAssetPlaceholders),
    promptTemplates: state.promptTemplates,
    compositionLayers: state.compositionLayers,
    iterationBranches: iterationGraph.branches,
    iterationNodes: Array.from(iterationGraph.nodes.entries()),
    activeIterationId: state.activeIterationId,
    iterationView: state.iterationView,
    iterationComparisonMode: state.iterationComparisonMode,
    collections: state.collections,
    pipelines: state.pipelines,
    availableTags: state.availableTags,
    taggingMode: state.taggingMode,
    assetMetadata: Array.from(state.assetMetadata.entries()),
    mediaAssets: state.mediaAssets.map(stripMediaAssetPlaceholders),
    referenceSets: state.referenceSets,
    timelineSequences: state.timelineSequences,
    timelineTracks: state.timelineTracks,
    timelineClips: state.timelineClips,
    clipRetakeTakes: state.clipRetakeTakes,
    clipGenerationBindings: state.clipGenerationBindings,
    activeTimelineSequenceId: state.activeTimelineSequenceId,
    activeTimelineClipId: state.activeTimelineClipId,
    activeTimelineRetakeRangeId: state.activeTimelineRetakeRangeId,
    activeTimelineRetakeTakeId: state.activeTimelineRetakeTakeId,
  };
}

type PersistedAppState = ReturnType<typeof buildPersistedAppState>;

/**
 * partialize for the persist middleware, memoized on PERSISTED_SOURCE_KEYS:
 * when no persisted source changed by reference it returns the previous
 * object, which the debounced storage recognises and skips (#J4).
 */
export function createMemoizedPartialize(
  build: (state: AppState) => PersistedAppState = buildPersistedAppState,
) {
  let lastSources: unknown[] | null = null;
  let lastResult: PersistedAppState | null = null;
  return (state: AppState): PersistedAppState => {
    const sources = PERSISTED_SOURCE_KEYS.map((key) => state[key]);
    if (
      lastResult !== null &&
      lastSources !== null &&
      sources.every((value, index) => Object.is(value, lastSources![index]))
    ) {
      return lastResult;
    }
    lastSources = sources;
    lastResult = build(state);
    return lastResult;
  };
}

/** Consecutive failed writes are reported once; the next success re-arms the notice. */
let persistFailureNoticeShown = false;

function reportPersistWriteFailure(_name: string, error: unknown) {
  if (persistFailureNoticeShown) return;
  persistFailureNoticeShown = true;
  const quota =
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
  const message = quota
    ? 'Vision Studio could not save your workspace: local storage is full. Free disk space or remove unused assets; your latest changes are kept only until you quit.'
    : `Vision Studio could not save your workspace (${error instanceof Error ? error.message : 'storage error'}). Your latest changes are kept only until you quit.`;
  // The notice store only: its host is UI that main.tsx registers.
  pushNotice('error', message);
}

const appPersistStorage = createDebouncedJSONStorage<PersistedAppState>(getPersistStorage, {
  onWriteError: reportPersistWriteFailure,
  onWriteRecovered: () => {
    persistFailureNoticeShown = false;
  },
});

/**
 * Settles once the persisted state has been loaded into the store (or the
 * load failed). With IndexedDB the load is asynchronous, so main.tsx waits on
 * this before the first render: rendering defaults first would flash the
 * default workspace and let Dockview build its layout from the wrong tab.
 */
let settleHydration: () => void = () => undefined;
const hydrationSettled = new Promise<void>((resolve) => {
  settleHydration = resolve;
});

export function whenAppStoreHydrated(timeoutMs = 4000): Promise<void> {
  return Promise.race([
    hydrationSettled,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...uiInitialState,
      ...createUIActions(set, get),
      ...editInitialState,
      ...createEditActions(set, get),
      ...generationInitialState,
      ...createGenerationActions(set, get),
      ...modelsInitialState,
      ...createModelsActions(set, get),
      ...provisioningInitialState,
      ...createProvisioningActions(set, get),
      ...projectInitialState,
      ...createProjectActions(set, get),
      ...workflowInitialState,
      ...createWorkflowActions(set, get),
      ...promptStudioInitialState,
      ...createPromptStudioActions(set, get),
      ...generationPreviewInitialState,
      ...createGenerationPreviewActions(set, get),
      ...iterationInitialState,
      ...createIterationActions(set, get),
      ...collectionsInitialState,
      ...createCollectionsActions(set, get),
      ...mediaTimelineInitialState,
      ...createMediaTimelineActions(set, get),
      ...timelineInitialState,
      ...createTimelineActions(set, get),
      ...pipelineInitialState,
      ...createPipelineActions(set),
      ...accelerationInitialState,
      ...createAccelerationActions(set, get),
      ...batchQueueInitialState,
      ...createBatchQueueActions(set, get),
    }),
    {
      name: 'vision-studio-storage',
      storage: appPersistStorage,
      version: PERSIST_VERSION,
      migrate: (persistedState, version) =>
        migratePersistedAppState(persistedState, version) as PersistedAppState,
      onRehydrateStorage: () => () => settleHydration(),
      merge: (persistedState, currentState) => {
        // First run (nothing stored) merges an empty payload over the defaults.
        const persisted = { ...((persistedState ?? {}) as Record<string, unknown>) };
        if (Array.isArray(persisted.assetLibrary)) {
          persisted.assetLibrary = (persisted.assetLibrary as AssetRecord[]).map((asset) =>
            asset && typeof asset === 'object' ? restoreAssetPlaceholders(asset) : asset,
          );
        }
        if (Array.isArray(persisted.mediaAssets)) {
          persisted.mediaAssets = (persisted.mediaAssets as MediaAsset[]).map((asset) =>
            asset && typeof asset === 'object' ? restoreMediaAssetPlaceholders(asset) : asset,
          );
        }
        if (Array.isArray(persisted.promptTemplates)) {
          // #J16: built-ins come from the shipped catalog, user templates as stored.
          persisted.promptTemplates = refreshBuiltInPromptTemplates(
            persisted.promptTemplates as PromptTemplate[],
          );
        }
        // Reconstruct Maps from serialized arrays
        if (Array.isArray(persisted.iterationNodes)) {
          // Nodes recorded by older builds hold the backend-relative output
          // path as their thumbnail, which no <img> can load.
          (persisted as Record<string, unknown>).iterationNodes = new Map(
            (persisted.iterationNodes as [string, unknown][]).map(([id, node]) => [
              id,
              node && typeof node === 'object' && typeof (node as IterationNode).thumbnail === 'string'
                ? {
                    ...(node as IterationNode),
                    thumbnail: toIterationThumbnailUrl((node as IterationNode).thumbnail),
                  }
                : node,
            ]),
          );
        }
        if (Array.isArray(persisted.assetMetadata)) {
          (persisted as Record<string, unknown>).assetMetadata = new Map(
            persisted.assetMetadata as [string, unknown][]
          );
        }
        if (persisted.layoutPreferences && typeof persisted.layoutPreferences === 'object') {
          const persistedLayout = persisted.layoutPreferences as Record<string, unknown>;
          const currentLayout = createDefaultLayoutPreferences();
          (persisted as Record<string, unknown>).layoutPreferences = {
            ...currentLayout,
            ...persistedLayout,
            leftDockWidth: clampDockWidth(
              typeof persistedLayout.leftDockWidth === 'number'
                ? persistedLayout.leftDockWidth
                : currentLayout.leftDockWidth,
              LEFT_DOCK_MIN_WIDTH,
              LEFT_DOCK_MAX_WIDTH,
            ),
            rightDockWidth: clampDockWidth(
              typeof persistedLayout.rightDockWidth === 'number'
                ? persistedLayout.rightDockWidth
                : currentLayout.rightDockWidth,
              RIGHT_DOCK_MIN_WIDTH,
              RIGHT_DOCK_MAX_WIDTH,
            ),
            reviewDensity: normalizeReviewDensity(
              typeof persistedLayout.reviewDensity === 'string'
                ? persistedLayout.reviewDensity
                : undefined,
            ),
            collapsedGenerateSections: normalizeCollapsedGenerateSections(
              Array.isArray(persistedLayout.collapsedGenerateSections)
                ? persistedLayout.collapsedGenerateSections.filter(
                    (value): value is string => typeof value === 'string',
                  )
                : undefined,
            ),
          };
        }
        if (Array.isArray(persisted.pipelines)) {
          // Saved pipelines (custom ones, and edits to built-ins) win; a
          // built-in that a newer release added is still restored.
          const saved = (persisted.pipelines as PipelineDefinition[]).filter(
            (pipeline) => pipeline && typeof pipeline.id === 'string' && Array.isArray(pipeline.steps),
          );
          const savedIds = new Set(saved.map((pipeline) => pipeline.id));
          (persisted as Record<string, unknown>).pipelines = [
            ...saved,
            ...currentState.pipelines.filter((pipeline) => pipeline.isBuiltIn && !savedIds.has(pipeline.id)),
          ];
        }
        const normalizedTimelineClips = normalizeTimelineClips(
          Array.isArray((persisted as Partial<AppState>).timelineClips)
            ? ((persisted as Partial<AppState>).timelineClips as TimelineClip[])
            : currentState.timelineClips,
        );
        const settledGenerations = settleInterruptedClipGenerations(
          Array.isArray((persisted as Partial<AppState>).clipGenerationBindings)
            ? ((persisted as Partial<AppState>).clipGenerationBindings as ClipGenerationBinding[])
            : currentState.clipGenerationBindings,
          normalizeClipRetakeTakes(
            Array.isArray((persisted as Partial<AppState>).clipRetakeTakes)
              ? ((persisted as Partial<AppState>).clipRetakeTakes as ClipRetakeTake[])
              : currentState.clipRetakeTakes,
          ),
        );
        const reconciledTimelineRetakes = reconcileTimelineClipRetakes(
          normalizedTimelineClips,
          settledGenerations.takes,
        );
        const validRetakeRangeIds = new Set(
          reconciledTimelineRetakes.timelineClips.flatMap((clip) =>
            clip.retakeRanges.map((range) => range.id),
          ),
        );
        const validRetakeTakeIds = new Set(
          reconciledTimelineRetakes.clipRetakeTakes.map((take) => take.id),
        );

        return {
          ...currentState,
          ...(persisted as Partial<AppState>),
          projects: normalizeProjects(
            Array.isArray((persisted as Partial<AppState>).projects)
              ? ((persisted as Partial<AppState>).projects as Project[])
              : currentState.projects,
          ),
          storyboardImportDrafts: normalizeStoryboardImportDrafts(
            Array.isArray((persisted as Partial<AppState>).storyboardImportDrafts)
              ? ((persisted as Partial<AppState>).storyboardImportDrafts as ImportDraft[])
              : currentState.storyboardImportDrafts,
          ),
          timelineClips: reconciledTimelineRetakes.timelineClips,
          clipGenerationBindings: settledGenerations.bindings,
          timelineTracks: normalizeTimelineTracks(
            Array.isArray((persisted as Partial<AppState>).timelineTracks)
              ? ((persisted as Partial<AppState>).timelineTracks as TimelineTrack[])
              : currentState.timelineTracks,
          ),
          clipRetakeTakes: reconciledTimelineRetakes.clipRetakeTakes,
          activeStoryboardImportDraftId:
            typeof (persisted as Partial<AppState>).activeStoryboardImportDraftId === 'string' &&
            normalizeStoryboardImportDrafts(
              Array.isArray((persisted as Partial<AppState>).storyboardImportDrafts)
                ? ((persisted as Partial<AppState>).storyboardImportDrafts as ImportDraft[])
                : currentState.storyboardImportDrafts,
            ).some(
              (draft) =>
                draft.id === (persisted as Partial<AppState>).activeStoryboardImportDraftId,
            )
              ? ((persisted as Partial<AppState>).activeStoryboardImportDraftId as string)
              : null,
          activeTimelineRetakeRangeId:
            typeof (persisted as Partial<AppState>).activeTimelineRetakeRangeId === 'string' &&
            validRetakeRangeIds.has(
              (persisted as Partial<AppState>).activeTimelineRetakeRangeId as string,
            )
              ? ((persisted as Partial<AppState>).activeTimelineRetakeRangeId as string)
              : null,
          activeTimelineRetakeTakeId:
            typeof (persisted as Partial<AppState>).activeTimelineRetakeTakeId === 'string' &&
            validRetakeTakeIds.has(
              (persisted as Partial<AppState>).activeTimelineRetakeTakeId as string,
            )
              ? ((persisted as Partial<AppState>).activeTimelineRetakeTakeId as string)
              : null,
        };
      },
      partialize: createMemoizedPartialize(),
    }
  )
);

/**
 * Whether to expose the store as `window.__VISION_STUDIO_STORE__` (E2E state
 * seeding and debugging, #J13). Never in a shipped build:
 * - dev server (`import.meta.env.DEV`);
 * - a build made for the E2E harness with `VITE_E2E_STORE=1` (the Playwright
 *   Electron fixture launches the production bundle);
 * - a renderer under browser automation (`navigator.webdriver`), which
 *   already has full control of the page through the debugging protocol, so
 *   the global grants it nothing it lacked.
 */
export function shouldExposeStoreGlobal(
  env: { DEV?: boolean; VITE_E2E_STORE?: string } = (
    import.meta as ImportMeta & { env?: { DEV?: boolean; VITE_E2E_STORE?: string } }
  ).env ?? {},
  nav: { webdriver?: boolean } | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): boolean {
  return env.DEV === true || env.VITE_E2E_STORE === '1' || nav?.webdriver === true;
}

if (typeof window !== 'undefined' && shouldExposeStoreGlobal()) {
  (window as unknown as { __VISION_STUDIO_STORE__: typeof useAppStore }).__VISION_STUDIO_STORE__ = useAppStore;
}
