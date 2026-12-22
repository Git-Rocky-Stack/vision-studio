import type {
  AppGet,
  AppSet,
  AppState,
} from '../appStore.types';
import type {
  MediaAsset,
  ReferenceSet,
  ReferenceSetItem,
  ReferenceSlotType,
} from '@/types/media';
import type { ReferenceImage } from '@/types/project';
import { planStoryboardTimelineDerivation } from '@/features/timeline/deriveStoryboardTimeline';
import {
  planStoryboardTransitionSync,
  toTimelineTransition,
} from '@/features/timeline/storyboardTransitions';
import type {
  ClipRetakeTake,
  ClipGenerationBinding,
  TimelineBeatMarker,
  TimelineClip,
  TimelineClipRetakeRange,
  TimelineClipMoveOptions,
  TimelineClipTrimOptions,
  TimelineSequence,
  TimelineSplitResult,
  TimelineTrack,
  TimelineTransitionEdge,
  TimelinePlayRange,
  TimelineTransition,
} from '@/types/timeline';

export const mediaTimelineInitialState = {
  mediaAssets: [] as MediaAsset[],
  referenceSets: [] as ReferenceSet[],
  timelineSequences: [] as TimelineSequence[],
  timelineTracks: [] as TimelineTrack[],
  timelineClips: [] as TimelineClip[],
  clipRetakeTakes: [] as ClipRetakeTake[],
  clipGenerationBindings: [] as ClipGenerationBinding[],
  activeTimelineSequenceId: null as string | null,
  activeTimelineClipId: null as string | null,
  activeTimelineRetakeRangeId: null as string | null,
  activeTimelineRetakeTakeId: null as string | null,
};

interface CreateReferenceSetParams {
  name: string;
  scope: ReferenceSet['scope'];
  projectId?: string | null;
  sceneId?: string | null;
  clipId?: string | null;
  items?: ReferenceSetItem[];
  notes?: string;
  tags?: string[];
}

function resolveReferenceItemPath(
  item: ReferenceSetItem,
  mediaAssets: MediaAsset[],
): string | null {
  if (item.path) {
    return item.path;
  }

  if (!item.mediaAssetId) {
    return null;
  }

  return mediaAssets.find((asset) => asset.id === item.mediaAssetId)?.path ?? null;
}

function mapReferenceSlotToLegacyType(slot: ReferenceSlotType): ReferenceImage['type'] {
  switch (slot) {
    case 'character':
      return 'character';
    case 'motion':
      return 'motion';
    default:
      return slot;
  }
}

function buildSceneReferenceImages(
  scene: AppState['projects'][number]['scenes'][number],
  referenceSets: ReferenceSet[],
  mediaAssets: MediaAsset[],
): ReferenceImage[] {
  const attachedReferenceSets = (scene.referenceSetIds ?? [])
    .map((referenceSetId) => referenceSets.find((referenceSet) => referenceSet.id === referenceSetId))
    .filter((referenceSet): referenceSet is ReferenceSet => Boolean(referenceSet));

  return attachedReferenceSets.flatMap((referenceSet) =>
    [...referenceSet.items]
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((item): ReferenceImage | null => {
        const path = resolveReferenceItemPath(item, mediaAssets);
        if (!path) {
          return null;
        }

        return {
          id: item.id,
          path,
          type: mapReferenceSlotToLegacyType(item.slot),
          label: item.label,
          mediaAssetId: item.mediaAssetId ?? undefined,
          referenceSetId: referenceSet.id,
        };
      })
      .filter((image): image is ReferenceImage => Boolean(image)),
  );
}

function syncProjectsWithReferenceAdapters(
  projects: AppState['projects'],
  referenceSets: ReferenceSet[],
  mediaAssets: MediaAsset[],
): AppState['projects'] {
  const validReferenceSetIds = new Set(referenceSets.map((referenceSet) => referenceSet.id));

  return projects.map((project) => ({
    ...project,
    referenceSetIds: (project.referenceSetIds ?? []).filter((referenceSetId) =>
      validReferenceSetIds.has(referenceSetId),
    ),
    elements: (project.elements ?? []).map((element) => ({
      ...element,
      referenceSetIds: element.referenceSetIds.filter((referenceSetId) =>
        validReferenceSetIds.has(referenceSetId),
      ),
    })),
    scenes: project.scenes.map((scene) => {
      const nextReferenceSetIds = (scene.referenceSetIds ?? []).filter((referenceSetId) =>
        validReferenceSetIds.has(referenceSetId),
      );
      const preservedReferenceImages = scene.referenceImages.filter((image) => !image.referenceSetId);
      const adapterReferenceImages = buildSceneReferenceImages(
        { ...scene, referenceSetIds: nextReferenceSetIds },
        referenceSets,
        mediaAssets,
      );

      return {
        ...scene,
        referenceSetIds: nextReferenceSetIds,
        referenceImages: [...preservedReferenceImages, ...adapterReferenceImages],
      };
    }),
  }));
}

function attachReferenceSetToProjects(
  projects: AppState['projects'],
  referenceSet: ReferenceSet,
): AppState['projects'] {
  return projects.map((project) => {
    const nextProjectReferenceSetIds =
      referenceSet.scope === 'project' && project.id === referenceSet.projectId
        ? Array.from(new Set([...(project.referenceSetIds ?? []), referenceSet.id]))
        : (project.referenceSetIds ?? []);

    return {
      ...project,
      referenceSetIds: nextProjectReferenceSetIds,
      scenes: project.scenes.map((scene) =>
        referenceSet.scope === 'scene' && scene.id === referenceSet.sceneId
          ? {
              ...scene,
              referenceSetIds: Array.from(new Set([...(scene.referenceSetIds ?? []), referenceSet.id])),
            }
          : scene,
      ),
    };
  });
}

function attachReferenceSetToClips(
  clips: TimelineClip[],
  referenceSet: ReferenceSet,
): TimelineClip[] {
  if (referenceSet.scope !== 'clip' || !referenceSet.clipId) {
    return clips;
  }

  return clips.map((clip) =>
    clip.id === referenceSet.clipId
      ? {
          ...clip,
          referenceSetIds: Array.from(new Set([...clip.referenceSetIds, referenceSet.id])),
        }
      : clip,
  );
}

interface EnsureTimelineSequenceParams {
  name?: string;
  fps?: number;
}

interface CreateTimelineTrackParams {
  kind?: TimelineTrack['kind'];
  name?: string;
  locked?: boolean;
  muted?: boolean;
  solo?: boolean;
  hidden?: boolean;
}

interface CreateTimelineClipParams {
  trackId: string;
  mediaAssetId: string;
  sceneId?: string | null;
  startMs: number;
  durationMs: number;
  sourceInMs?: number;
  sourceOutMs?: number;
  transitionIn?: TimelineTransition | null;
  transitionOut?: TimelineTransition | null;
  gain?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  label?: string;
  posterUrl?: string | null;
  referenceSetIds?: string[];
  generationBindingId?: string | null;
  storyboardDerived?: boolean;
  storyboardBeatMarkers?: TimelineBeatMarker[];
  storyboardDerivedAt?: string | null;
  retakeRanges?: TimelineClipRetakeRange[];
}

const DEFAULT_IMAGE_CLIP_DURATION_MS = 2000;
const DEFAULT_VIDEO_CLIP_DURATION_MS = 5000;
const DEFAULT_AUDIO_CLIP_DURATION_MS = 5000;
const MIN_TIMELINE_CLIP_DURATION_MS = 120;
const MIN_TIMELINE_RETAKE_RANGE_DURATION_MS = 120;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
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

function normalizeTimelineBeatMarkers(
  markers: TimelineBeatMarker[] | Partial<TimelineBeatMarker>[] | undefined,
): TimelineBeatMarker[] {
  if (!Array.isArray(markers)) {
    return [];
  }

  return markers
    .map((marker) => normalizeTimelineBeatMarker(marker))
    .filter((marker): marker is TimelineBeatMarker => Boolean(marker));
}

function normalizeTimelineClipRetakeRangeBounds(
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
  const bounds = normalizeTimelineClipRetakeRangeBounds(
    requestedStartMs,
    requestedEndMs,
    clipDurationMs,
  );

  return {
    id: range.id,
    clipId,
    startMs: bounds.startMs,
    endMs: bounds.endMs,
    status:
      range.status === 'queued' ||
      range.status === 'rendering' ||
      range.status === 'candidate' ||
      range.status === 'accepted'
        ? range.status
        : 'draft',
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

function normalizeTimelineClipRetakeRanges(
  ranges: TimelineClipRetakeRange[] | Partial<TimelineClipRetakeRange>[] | undefined,
  clipId: string,
  clipDurationMs: number,
): TimelineClipRetakeRange[] {
  if (!Array.isArray(ranges)) {
    return [];
  }

  return ranges
    .map((range) => normalizeTimelineClipRetakeRange(range, clipId, clipDurationMs))
    .filter((range): range is TimelineClipRetakeRange => Boolean(range));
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
    status:
      take.status === 'queued' ||
      take.status === 'rendering' ||
      take.status === 'candidate' ||
      take.status === 'accepted' ||
      take.status === 'rejected' ||
      take.status === 'failed'
        ? take.status
        : 'draft',
    createdAt: typeof take.createdAt === 'string' ? take.createdAt : '',
    updatedAt: typeof take.updatedAt === 'string' ? take.updatedAt : '',
  };
}

function resolveRetakeRangeStatus(
  takes: ClipRetakeTake[],
  acceptedTakeId: string | null,
): TimelineClipRetakeRange['status'] {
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

function syncClipRetakeRanges(
  clip: TimelineClip,
  clipRetakeTakes: ClipRetakeTake[],
): TimelineClipRetakeRange[] {
  const normalizedRanges = normalizeTimelineClipRetakeRanges(
    clip.retakeRanges,
    clip.id,
    clip.durationMs,
  );
  const takeIdsForClip = new Set(normalizedRanges.map((range) => range.id));

  return normalizedRanges.map((range) => {
    const rangeTakes = clipRetakeTakes.filter(
      (take) => take.clipId === clip.id && take.retakeRangeId === range.id && takeIdsForClip.has(range.id),
    );
    const candidateTakeIds = Array.from(new Set(rangeTakes.map((take) => take.id)));
    const acceptedTakeId =
      range.acceptedTakeId && candidateTakeIds.includes(range.acceptedTakeId)
        ? range.acceptedTakeId
        : (rangeTakes.find((take) => take.status === 'accepted')?.id ?? null);

    return {
      ...range,
      acceptedTakeId,
      candidateTakeIds,
      status: resolveRetakeRangeStatus(rangeTakes, acceptedTakeId),
    };
  });
}

function syncTimelineClipsRetakeRanges(
  clips: TimelineClip[],
  clipRetakeTakes: ClipRetakeTake[],
): TimelineClip[] {
  return clips.map((clip) => ({
    ...clip,
    retakeRanges: syncClipRetakeRanges(clip, clipRetakeTakes),
  }));
}

function getTrackKindForMediaAsset(asset: MediaAsset): Extract<TimelineTrack['kind'], 'image' | 'video' | 'audio'> {
  if (asset.type === 'video') {
    return 'video';
  }

  if (asset.type === 'audio') {
    return 'audio';
  }

  return 'image';
}

function isEqualStringSet(left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false;
  }

  const leftSorted = [...new Set(left)].sort();
  const rightSorted = [...new Set(right)].sort();

  return leftSorted.every((value, index) => value === rightSorted[index]);
}

function sortClipsByStart(clips: TimelineClip[]) {
  return [...clips].sort((left, right) => {
    if (left.startMs === right.startMs) {
      return left.createdAt.localeCompare(right.createdAt);
    }

    return left.startMs - right.startMs;
  });
}

/**
 * The longest source window a clip can show, or null when the media has no
 * length. A still image can hold for any duration, so it has none; capping it
 * at the clip's own end meant a still could be shortened but never lengthened.
 */
function resolveMediaAssetDuration(mediaAsset: MediaAsset | undefined): number | null {
  if (!mediaAsset || mediaAsset.type === 'image') {
    return null;
  }
  return typeof mediaAsset.durationMs === 'number' && Number.isFinite(mediaAsset.durationMs)
    ? mediaAsset.durationMs
    : null;
}

function sortTrackClipIds(track: TimelineTrack, clips: TimelineClip[]) {
  const clipLookup = new Map(clips.map((clip) => [clip.id, clip]));

  return [...track.clipIds].sort((leftId, rightId) => {
    const left = clipLookup.get(leftId);
    const right = clipLookup.get(rightId);

    if (!left && !right) {
      return 0;
    }

    if (!left) {
      return 1;
    }

    if (!right) {
      return -1;
    }

    if (left.startMs === right.startMs) {
      return left.createdAt.localeCompare(right.createdAt);
    }

    return left.startMs - right.startMs;
  });
}

function syncTrackClipIds(tracks: TimelineTrack[], clips: TimelineClip[]) {
  return tracks.map((track) => ({
    ...track,
    clipIds: sortTrackClipIds(track, clips).filter((clipId) => clips.some((clip) => clip.id === clipId)),
  }));
}

/**
 * Round a timeline position to the nearest frame (or to the millisecond when
 * frame snapping is off). Every caller passes a deliberate value: a typed
 * time, a one-frame nudge or the playhead. Pulling it to a nearby clip edge
 * used to undo one-frame nudges (a clip at 0 could not move right).
 */
function snapTimelineValue(value: number, fps: number, snapToFrames: boolean | undefined) {
  if (snapToFrames === false) {
    return Math.max(0, Math.round(value));
  }

  const frameMs = 1000 / Math.max(1, fps);
  return Math.max(0, Math.round(Math.round(value / frameMs) * frameMs));
}

function buildClipMap(clips: TimelineClip[]) {
  return new Map(clips.map((clip) => [clip.id, clip]));
}

function reflowTrackClips(
  trackId: string,
  clips: TimelineClip[],
  pinnedClipId: string,
  preferredStartMs: number,
) {
  const byId = buildClipMap(clips);
  const ordered = sortClipsByStart(clips.filter((clip) => clip.trackId === trackId)).map((clip) =>
    clip.id === pinnedClipId ? { ...clip, startMs: preferredStartMs } : clip,
  );

  let cursor = 0;
  const nextById = new Map<string, TimelineClip>();

  for (const clip of ordered) {
    const nextStartMs = Math.max(cursor, clip.startMs);
    const nextClip =
      nextStartMs === clip.startMs
        ? clip
        : {
            ...clip,
            startMs: nextStartMs,
            updatedAt: new Date().toISOString(),
          };
    cursor = nextClip.startMs + nextClip.durationMs;
    nextById.set(nextClip.id, nextClip);
  }

  return clips.map((clip) => nextById.get(clip.id) ?? byId.get(clip.id) ?? clip);
}

function pruneBindingVariantIds(
  bindings: ClipGenerationBinding[],
  removedClipIds: Set<string>,
  removedBindingIds?: Set<string>,
) {
  return bindings
    .filter((binding) => !(removedBindingIds?.has(binding.id) ?? false))
    .map((binding) => ({
      ...binding,
      variantIds: Array.from(
        new Set(binding.variantIds.filter((variantId) => !removedClipIds.has(variantId))),
      ),
    }));
}

function computeSequenceDuration(
  sequenceId: string,
  tracks: TimelineTrack[],
  clips: TimelineClip[],
): number {
  const clipIds = tracks
    .filter((track) => track.sequenceId === sequenceId)
    .flatMap((track) => track.clipIds);

  return clipIds.reduce((duration, clipId) => {
    const clip = clips.find((item) => item.id === clipId);
    if (!clip) {
      return duration;
    }

    return Math.max(duration, clip.startMs + clip.durationMs);
  }, 0);
}

function updateSceneClipIds(
  projects: AppState['projects'],
  sceneId: string,
  nextClipIds: string[],
): AppState['projects'] {
  return projects.map((project) => ({
    ...project,
    scenes: project.scenes.map((scene) =>
      scene.id === sceneId ? { ...scene, timelineClipIds: nextClipIds } : scene,
    ),
  }));
}

function appendSceneClipId(
  projects: AppState['projects'],
  sceneId: string,
  clipId: string,
): AppState['projects'] {
  const scene = projects.flatMap((project) => project.scenes).find((item) => item.id === sceneId);
  if (!scene) {
    return projects;
  }

  return updateSceneClipIds(
    projects,
    sceneId,
    scene.timelineClipIds.includes(clipId)
      ? scene.timelineClipIds
      : [...scene.timelineClipIds, clipId],
  );
}

function removeSceneClipId(
  projects: AppState['projects'],
  sceneId: string,
  clipId: string,
): AppState['projects'] {
  const scene = projects.flatMap((project) => project.scenes).find((item) => item.id === sceneId);
  if (!scene) {
    return projects;
  }

  return updateSceneClipIds(
    projects,
    sceneId,
    scene.timelineClipIds.filter((item) => item !== clipId),
  );
}

export function createMediaTimelineActions(set: AppSet, get: AppGet) {
  return {
    setActiveTimelineSequence: (id: string | null) => set({ activeTimelineSequenceId: id }),

    setActiveTimelineClip: (id: string | null) =>
      set((state) => {
        const nextClip = id
          ? state.timelineClips.find((clip) => clip.id === id) ?? null
          : null;

        return {
          activeTimelineClipId: nextClip?.id ?? null,
          activeTimelineRetakeRangeId:
            nextClip && state.activeTimelineRetakeRangeId
              ? (
                  nextClip.retakeRanges.some((range) => range.id === state.activeTimelineRetakeRangeId)
                    ? state.activeTimelineRetakeRangeId
                    : null
                )
              : null,
          activeTimelineRetakeTakeId:
            nextClip && state.activeTimelineRetakeTakeId
              ? (
                  state.clipRetakeTakes.some(
                    (take) =>
                      take.id === state.activeTimelineRetakeTakeId && take.clipId === nextClip.id,
                  )
                    ? state.activeTimelineRetakeTakeId
                    : null
                )
              : null,
        };
      }),

    setActiveTimelineRetakeRange: (id: string | null) =>
      set((state) => {
        const clip =
          state.activeTimelineClipId === null
            ? null
            : state.timelineClips.find((item) => item.id === state.activeTimelineClipId) ?? null;
        const range =
          id && clip
            ? clip.retakeRanges.find((item) => item.id === id) ?? null
            : null;

        return {
          activeTimelineRetakeRangeId: range?.id ?? null,
          activeTimelineRetakeTakeId:
            range && state.activeTimelineRetakeTakeId
              ? (
                  state.clipRetakeTakes.some(
                    (take) =>
                      take.id === state.activeTimelineRetakeTakeId &&
                      take.retakeRangeId === range.id,
                  )
                    ? state.activeTimelineRetakeTakeId
                    : null
                )
              : null,
        };
      }),

    setActiveTimelineRetakeTake: (id: string | null) =>
      set((state) => {
        const take =
          id === null ? null : state.clipRetakeTakes.find((item) => item.id === id) ?? null;
        const clip =
          take === null
            ? null
            : state.timelineClips.find((item) => item.id === take.clipId) ?? null;
        const range =
          clip === null
            ? null
            : clip.retakeRanges.find((item) => item.id === take?.retakeRangeId) ?? null;

        return {
          activeTimelineClipId: clip?.id ?? state.activeTimelineClipId,
          activeTimelineRetakeRangeId: range?.id ?? null,
          activeTimelineRetakeTakeId: take?.id ?? null,
        };
      }),

    upsertMediaAsset: (asset: MediaAsset) =>
      set((state) => {
        const existingIndex = state.mediaAssets.findIndex((item) => item.id === asset.id);
        const nextAssets =
          existingIndex === -1
            ? [...state.mediaAssets, asset]
            : state.mediaAssets.map((item) => (item.id === asset.id ? asset : item));

        return {
          mediaAssets: nextAssets,
          projects: syncProjectsWithReferenceAdapters(
            state.projects,
            state.referenceSets,
            nextAssets,
          ),
        };
      }),

    createReferenceSet: (params: CreateReferenceSetParams) => {
      const now = new Date().toISOString();
      const referenceSet: ReferenceSet = {
        id: crypto.randomUUID(),
        name: params.name,
        scope: params.scope,
        projectId: params.projectId ?? null,
        sceneId: params.sceneId ?? null,
        clipId: params.clipId ?? null,
        items: (params.items ?? []).map((item, index) => ({
          ...item,
          orderIndex: item.orderIndex ?? index,
        })),
        notes: params.notes ?? '',
        tags: params.tags ?? [],
        createdAt: now,
        updatedAt: now,
      };

      set((state) => {
        const nextReferenceSets = [...state.referenceSets, referenceSet];

        return {
          referenceSets: nextReferenceSets,
          projects: syncProjectsWithReferenceAdapters(
            attachReferenceSetToProjects(state.projects, referenceSet),
            nextReferenceSets,
            state.mediaAssets,
          ),
          timelineClips: attachReferenceSetToClips(state.timelineClips, referenceSet),
        };
      });

      return referenceSet;
    },

    updateReferenceSet: (id: string, updates: Partial<Omit<ReferenceSet, 'id' | 'createdAt'>>) =>
      set((state) => {
        const nextReferenceSets = state.referenceSets.map((referenceSet) =>
          referenceSet.id === id
            ? {
                ...referenceSet,
                ...updates,
                updatedAt: new Date().toISOString(),
              }
            : referenceSet,
        );

        return {
          referenceSets: nextReferenceSets,
          projects: syncProjectsWithReferenceAdapters(
            state.projects,
            nextReferenceSets,
            state.mediaAssets,
          ),
        };
      }),

    deleteReferenceSet: (id: string) =>
      set((state) => {
        const nextReferenceSets = state.referenceSets.filter((referenceSet) => referenceSet.id !== id);
        const nextProjects = state.projects.map((project) => ({
          ...project,
          referenceSetIds: (project.referenceSetIds ?? []).filter((referenceSetId) => referenceSetId !== id),
          scenes: project.scenes.map((scene) => ({
            ...scene,
            referenceSetIds: (scene.referenceSetIds ?? []).filter((referenceSetId) => referenceSetId !== id),
          })),
        }));

        return {
          referenceSets: nextReferenceSets,
          projects: syncProjectsWithReferenceAdapters(
            nextProjects,
            nextReferenceSets,
            state.mediaAssets,
          ),
          timelineClips: state.timelineClips.map((clip) => ({
            ...clip,
            referenceSetIds: clip.referenceSetIds.filter((referenceSetId) => referenceSetId !== id),
          })),
          clipGenerationBindings: state.clipGenerationBindings.map((binding) => ({
            ...binding,
            referenceSetIds: binding.referenceSetIds.filter((referenceSetId) => referenceSetId !== id),
          })),
        };
      }),

    setElementReferenceSetLink: (
      projectId: string,
      elementId: string,
      referenceSetId: string,
      linked: boolean,
    ) =>
      set((state) => {
        const referenceSet = state.referenceSets.find((item) => item.id === referenceSetId);
        if (
          !referenceSet ||
          !projectId ||
          referenceSet.projectId !== projectId ||
          !['project', 'scene'].includes(referenceSet.scope)
        ) {
          return {};
        }

        return {
          projects: state.projects.map((project) =>
            project.id !== projectId
              ? project
              : {
                  ...project,
                  elements: (project.elements ?? []).map((element) =>
                    element.id !== elementId
                      ? element
                      : {
                          ...element,
                          referenceSetIds: linked
                            ? Array.from(new Set([...element.referenceSetIds, referenceSetId]))
                            : element.referenceSetIds.filter((item) => item !== referenceSetId),
                        },
                  ),
                },
          ),
        };
      }),

    ensureTimelineSequenceForProject: (
      projectId: string,
      params?: EnsureTimelineSequenceParams,
    ) => {
      const state = get();
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) {
        return null;
      }

      if (project.timelineSequenceId) {
        const existingSequence = state.timelineSequences.find(
          (sequence) => sequence.id === project.timelineSequenceId,
        );
        if (existingSequence) {
          return existingSequence;
        }
      }

      const now = new Date().toISOString();
      const sequenceId = crypto.randomUUID();
      const trackId = crypto.randomUUID();
      const sequence: TimelineSequence = {
        id: sequenceId,
        projectId,
        name: params?.name ?? `${project.name} Timeline`,
        trackIds: [trackId],
        durationMs: 0,
        fps: params?.fps ?? project.fps,
        playRange: null,
        createdAt: now,
        updatedAt: now,
      };
      const track: TimelineTrack = {
        id: trackId,
        sequenceId,
        kind: 'video',
        name: 'Primary Video',
        clipIds: [],
        orderIndex: 0,
        locked: false,
        muted: false,
        solo: false,
        hidden: false,
      };

      set((currentState) => ({
        timelineSequences: [...currentState.timelineSequences, sequence],
        timelineTracks: [...currentState.timelineTracks, track],
        activeTimelineSequenceId: sequenceId,
        projects: currentState.projects.map((item) =>
          item.id === projectId
            ? { ...item, timelineSequenceId: sequenceId, modified: now }
            : item,
        ),
      }));

      return sequence;
    },

    createTimelineTrack: (sequenceId: string, params?: CreateTimelineTrackParams) => {
      const state = get();
      const sequence = state.timelineSequences.find((item) => item.id === sequenceId);
      if (!sequence) {
        return null;
      }

      const track: TimelineTrack = {
        id: crypto.randomUUID(),
        sequenceId,
        kind: params?.kind ?? 'video',
        name: params?.name ?? `Track ${sequence.trackIds.length + 1}`,
        clipIds: [],
        orderIndex: state.timelineTracks.filter((item) => item.sequenceId === sequenceId).length,
        locked: params?.locked ?? false,
        muted: params?.muted ?? false,
        solo: params?.solo ?? false,
        hidden: params?.hidden ?? false,
      };

      set((currentState) => ({
        timelineTracks: [...currentState.timelineTracks, track],
        timelineSequences: currentState.timelineSequences.map((item) =>
          item.id === sequenceId
            ? {
                ...item,
                trackIds: [...item.trackIds, track.id],
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      }));

      return track;
    },

    updateTimelineTrack: (trackId: string, updates: Partial<Omit<TimelineTrack, 'id' | 'sequenceId'>>) =>
      set((state) => ({
        timelineTracks: state.timelineTracks.map((track) =>
          track.id === trackId ? { ...track, ...updates } : track,
        ),
      })),

    deleteTimelineTrack: (trackId: string) =>
      set((state) => {
        const track = state.timelineTracks.find((item) => item.id === trackId);
        if (!track) {
          return {};
        }

        const removedClipIds = new Set(track.clipIds);
        let nextProjects = state.projects;
        const removedClips = state.timelineClips.filter((item) => removedClipIds.has(item.id));
        // Each removal reads the scene from nextProjects, so two clips from
        // one scene both leave it (reading state.projects put the first back).
        for (const clip of removedClips) {
          if (clip.sceneId) {
            nextProjects = removeSceneClipId(nextProjects, clip.sceneId, clip.id);
          }
        }

        const nextTracks = state.timelineTracks
          .filter((item) => item.id !== trackId)
          .map((item) =>
            item.sequenceId === track.sequenceId && item.orderIndex > track.orderIndex
              ? { ...item, orderIndex: item.orderIndex - 1 }
              : item,
          );
        const nextClips = state.timelineClips.filter((clip) => !removedClipIds.has(clip.id));
        const nextClipRetakeTakes = state.clipRetakeTakes.filter(
          (take) => !removedClipIds.has(take.clipId),
        );
        const removedBindingIds = new Set(
          removedClips
            .map((clip) => clip.generationBindingId)
            .filter((bindingId): bindingId is string => Boolean(bindingId)),
        );
        const nextBindings = pruneBindingVariantIds(
          state.clipGenerationBindings,
          removedClipIds,
          removedBindingIds,
        );

        return {
          projects: nextProjects,
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          clipRetakeTakes: nextClipRetakeTakes,
          clipGenerationBindings: nextBindings,
          timelineSequences: state.timelineSequences.map((sequence) =>
            sequence.id === track.sequenceId
              ? {
                  ...sequence,
                  trackIds: sequence.trackIds.filter((id) => id !== trackId),
                  durationMs: computeSequenceDuration(sequence.id, nextTracks, nextClips),
                  updatedAt: new Date().toISOString(),
                }
              : sequence,
          ),
          activeTimelineClipId:
            state.activeTimelineClipId && removedClipIds.has(state.activeTimelineClipId)
              ? null
              : state.activeTimelineClipId,
          activeTimelineRetakeRangeId:
            state.activeTimelineRetakeRangeId &&
            removedClips.some((clip) =>
              clip.retakeRanges.some((range) => range.id === state.activeTimelineRetakeRangeId),
            )
              ? null
              : state.activeTimelineRetakeRangeId,
          activeTimelineRetakeTakeId:
            state.activeTimelineRetakeTakeId &&
            state.clipRetakeTakes.some(
              (take) =>
                take.id === state.activeTimelineRetakeTakeId && removedClipIds.has(take.clipId),
            )
              ? null
              : state.activeTimelineRetakeTakeId,
        };
      }),

    createTimelineClip: (params: CreateTimelineClipParams) => {
      const state = get();
      const track = state.timelineTracks.find((item) => item.id === params.trackId);
      if (!track || track.locked) {
        return null;
      }

      const now = new Date().toISOString();
      const mediaAsset = state.mediaAssets.find((item) => item.id === params.mediaAssetId);
      const storyboardBeatMarkers = normalizeTimelineBeatMarkers(params.storyboardBeatMarkers);
      const storyboardDerived =
        typeof params.storyboardDerived === 'boolean'
          ? (params.storyboardDerived || storyboardBeatMarkers.length > 0)
          : storyboardBeatMarkers.length > 0;
      const storyboardDerivedAt =
        storyboardDerived
          ? (params.storyboardDerivedAt ?? now)
          : null;
      const fallbackDuration =
        mediaAsset?.type === 'video'
          ? DEFAULT_VIDEO_CLIP_DURATION_MS
          : mediaAsset?.type === 'audio'
            ? DEFAULT_AUDIO_CLIP_DURATION_MS
            : DEFAULT_IMAGE_CLIP_DURATION_MS;
      const sourceInMs = Math.max(0, params.sourceInMs ?? 0);
      const requestedDurationMs = Math.max(
        MIN_TIMELINE_CLIP_DURATION_MS,
        params.durationMs || mediaAsset?.durationMs || fallbackDuration,
      );
      const resolvedMediaDuration = resolveMediaAssetDuration(mediaAsset);
      const requestedSourceOutMs = params.sourceOutMs ?? sourceInMs + requestedDurationMs;
      const maxSourceOutMs = resolvedMediaDuration ?? requestedSourceOutMs;
      const sourceOutMs = clamp(
        requestedSourceOutMs,
        sourceInMs + MIN_TIMELINE_CLIP_DURATION_MS,
        Math.max(sourceInMs + MIN_TIMELINE_CLIP_DURATION_MS, maxSourceOutMs),
      );
      const clip: TimelineClip = {
        id: crypto.randomUUID(),
        trackId: params.trackId,
        mediaAssetId: params.mediaAssetId,
        sceneId: params.sceneId ?? null,
        startMs: Math.max(0, params.startMs),
        durationMs: sourceOutMs - sourceInMs,
        sourceInMs,
        sourceOutMs,
        transitionIn: params.transitionIn ?? null,
        transitionOut: params.transitionOut ?? null,
        gain:
          typeof params.gain === 'number' && Number.isFinite(params.gain)
            ? clamp(params.gain, 0, 2)
            : 1,
        fadeInMs:
          typeof params.fadeInMs === 'number' && Number.isFinite(params.fadeInMs)
            ? Math.max(0, Math.round(params.fadeInMs))
            : 0,
        fadeOutMs:
          typeof params.fadeOutMs === 'number' && Number.isFinite(params.fadeOutMs)
            ? Math.max(0, Math.round(params.fadeOutMs))
            : 0,
        label: params.label ?? 'Timeline Clip',
        posterUrl: params.posterUrl ?? mediaAsset?.posterUrl ?? null,
        referenceSetIds: params.referenceSetIds ?? [],
        generationBindingId: params.generationBindingId ?? null,
        retakeRanges: normalizeTimelineClipRetakeRanges(
          params.retakeRanges,
          'preview',
          sourceOutMs - sourceInMs,
        ),
        storyboardDerived,
        storyboardBeatMarkers,
        storyboardDerivedAt,
        createdAt: now,
        updatedAt: now,
      };
      clip.retakeRanges = clip.retakeRanges.map((range) => ({
        ...range,
        clipId: clip.id,
      }));

      set((currentState) => {
        let nextClips = [...currentState.timelineClips, clip];
        nextClips = syncTimelineClipsRetakeRanges(nextClips, currentState.clipRetakeTakes);
        nextClips = reflowTrackClips(track.id, nextClips, clip.id, clip.startMs);
        const nextTracks = syncTrackClipIds(
          currentState.timelineTracks.map((item) =>
            item.id === params.trackId
              ? { ...item, clipIds: [...item.clipIds, clip.id] }
              : item,
          ),
          nextClips,
        );
        const nextProjects =
          clip.sceneId === null
            ? currentState.projects
            : appendSceneClipId(currentState.projects, clip.sceneId, clip.id);

        return {
          projects: nextProjects,
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          activeTimelineRetakeRangeId: null,
          activeTimelineRetakeTakeId: null,
          activeTimelineClipId: clip.id,
          timelineSequences: currentState.timelineSequences.map((sequence) =>
            sequence.id === track.sequenceId
              ? {
                  ...sequence,
                  durationMs: computeSequenceDuration(sequence.id, nextTracks, nextClips),
                  updatedAt: now,
                }
              : sequence,
          ),
        };
      });

      return clip;
    },

    updateTimelineClip: (clipId: string, updates: Partial<Omit<TimelineClip, 'id' | 'trackId' | 'createdAt'>>) =>
      set((state) => {
        const currentClip = state.timelineClips.find((item) => item.id === clipId);
        if (!currentClip) {
          return {};
        }
        const nextDurationMs =
          typeof updates.durationMs === 'number' && Number.isFinite(updates.durationMs)
            ? Math.max(0, Math.round(updates.durationMs))
            : currentClip.durationMs;

        const nextClip = {
          ...currentClip,
          ...updates,
          durationMs: nextDurationMs,
          gain:
            typeof updates.gain === 'number' && Number.isFinite(updates.gain)
              ? clamp(updates.gain, 0, 2)
              : currentClip.gain,
          fadeInMs:
            typeof updates.fadeInMs === 'number' && Number.isFinite(updates.fadeInMs)
              ? Math.max(0, Math.round(updates.fadeInMs))
              : currentClip.fadeInMs,
          fadeOutMs:
            typeof updates.fadeOutMs === 'number' && Number.isFinite(updates.fadeOutMs)
              ? Math.max(0, Math.round(updates.fadeOutMs))
              : currentClip.fadeOutMs,
          retakeRanges:
            Array.isArray(updates.retakeRanges)
              ? normalizeTimelineClipRetakeRanges(updates.retakeRanges, currentClip.id, nextDurationMs)
              : normalizeTimelineClipRetakeRanges(
                  currentClip.retakeRanges,
                  currentClip.id,
                  nextDurationMs,
                ),
          storyboardBeatMarkers:
            Array.isArray(updates.storyboardBeatMarkers)
              ? normalizeTimelineBeatMarkers(updates.storyboardBeatMarkers)
              : currentClip.storyboardBeatMarkers,
          storyboardDerived:
            typeof updates.storyboardDerived === 'boolean'
              ? (
                  updates.storyboardDerived ||
                  (Array.isArray(updates.storyboardBeatMarkers)
                    ? normalizeTimelineBeatMarkers(updates.storyboardBeatMarkers).length > 0
                    : currentClip.storyboardBeatMarkers.length > 0)
                )
              : (
                  currentClip.storyboardDerived ||
                  (Array.isArray(updates.storyboardBeatMarkers)
                    ? normalizeTimelineBeatMarkers(updates.storyboardBeatMarkers).length > 0
                    : currentClip.storyboardBeatMarkers.length > 0)
                ),
          storyboardDerivedAt: null as string | null,
          updatedAt: new Date().toISOString(),
        };
        nextClip.storyboardDerivedAt = nextClip.storyboardDerived
          ? (
              typeof updates.storyboardDerivedAt === 'string'
                ? updates.storyboardDerivedAt
                : (currentClip.storyboardDerivedAt ?? nextClip.updatedAt)
            )
          : null;
        let nextClips = syncTimelineClipsRetakeRanges(state.timelineClips.map((clip) =>
          clip.id === clipId ? nextClip : clip,
        ), state.clipRetakeTakes);
        // A new length or start (a regenerated clip comes back at its own
        // duration) pushes later clips on the track along instead of
        // overlapping them, the same as a move or a trim.
        if (nextClip.durationMs !== currentClip.durationMs || nextClip.startMs !== currentClip.startMs) {
          nextClips = reflowTrackClips(currentClip.trackId, nextClips, clipId, nextClip.startMs);
        }
        const track = state.timelineTracks.find((item) => item.id === currentClip.trackId);

        let nextProjects = state.projects;
        if (currentClip.sceneId !== nextClip.sceneId) {
          if (currentClip.sceneId) {
            const currentScene = state.projects
              .flatMap((project) => project.scenes)
              .find((scene) => scene.id === currentClip.sceneId);
            if (currentScene) {
              nextProjects = updateSceneClipIds(
                nextProjects,
                currentClip.sceneId,
                currentScene.timelineClipIds.filter((item) => item !== clipId),
              );
            }
          }

          if (nextClip.sceneId) {
            const nextScene = state.projects
              .flatMap((project) => project.scenes)
              .find((scene) => scene.id === nextClip.sceneId);
            if (nextScene && !nextScene.timelineClipIds.includes(clipId)) {
              nextProjects = updateSceneClipIds(
                nextProjects,
                nextClip.sceneId,
                [...nextScene.timelineClipIds, clipId],
              );
            }
          }
        }

        const nextTracks = syncTrackClipIds(state.timelineTracks, nextClips);

        return {
          projects: nextProjects,
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          activeTimelineRetakeRangeId:
            state.activeTimelineRetakeRangeId &&
            nextClips
              .find((clip) => clip.id === clipId)
              ?.retakeRanges.some((range) => range.id === state.activeTimelineRetakeRangeId)
              ? state.activeTimelineRetakeRangeId
              : null,
          activeTimelineRetakeTakeId:
            state.activeTimelineRetakeTakeId &&
            state.clipRetakeTakes.some((take) => take.id === state.activeTimelineRetakeTakeId)
              ? state.activeTimelineRetakeTakeId
              : null,
          timelineSequences:
            track === undefined
              ? state.timelineSequences
              : state.timelineSequences.map((sequence) =>
                  sequence.id === track.sequenceId
                    ? {
                        ...sequence,
                        durationMs: computeSequenceDuration(
                          sequence.id,
                          nextTracks,
                          nextClips,
                        ),
                        updatedAt: new Date().toISOString(),
                      }
                    : sequence,
                ),
        };
      }),

    moveTimelineClip: (clipId: string, updates: TimelineClipMoveOptions) =>
      set((state) => {
        const currentClip = state.timelineClips.find((item) => item.id === clipId);
        if (!currentClip) {
          return {};
        }

        const sourceTrack = state.timelineTracks.find((item) => item.id === currentClip.trackId);
        const targetTrack = state.timelineTracks.find(
          (item) => item.id === (updates.trackId ?? currentClip.trackId),
        );
        if (!sourceTrack || !targetTrack || sourceTrack.locked || targetTrack.locked) {
          return {};
        }

        const sourceSequence = state.timelineSequences.find((item) => item.id === sourceTrack.sequenceId);
        const targetSequence = state.timelineSequences.find((item) => item.id === targetTrack.sequenceId);
        if (!sourceSequence || !targetSequence || sourceSequence.id !== targetSequence.id) {
          return {};
        }

        const now = new Date().toISOString();
        const desiredStartMs = snapTimelineValue(
          updates.startMs ?? currentClip.startMs,
          targetSequence.fps,
          updates.snapToFrames,
        );

        let nextClips = state.timelineClips.map((clip) =>
          clip.id === clipId
            ? {
                ...clip,
                trackId: targetTrack.id,
                startMs: desiredStartMs,
                updatedAt: now,
              }
            : clip,
        );

        nextClips = reflowTrackClips(targetTrack.id, nextClips, clipId, desiredStartMs);
        const nextTracks = syncTrackClipIds(
          state.timelineTracks.map((track) => {
            if (track.id === sourceTrack.id && sourceTrack.id !== targetTrack.id) {
              return {
                ...track,
                clipIds: track.clipIds.filter((id) => id !== clipId),
              };
            }

            if (track.id === targetTrack.id && !track.clipIds.includes(clipId)) {
              return {
                ...track,
                clipIds: [...track.clipIds, clipId],
              };
            }

            return track;
          }),
          nextClips,
        );

        return {
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          timelineSequences: state.timelineSequences.map((sequence) =>
            sequence.id === targetSequence.id || sequence.id === sourceSequence.id
              ? {
                  ...sequence,
                  durationMs: computeSequenceDuration(sequence.id, nextTracks, nextClips),
                  updatedAt: now,
                }
              : sequence,
          ),
        };
      }),

    trimTimelineClip: (clipId: string, updates: TimelineClipTrimOptions) =>
      set((state) => {
        const currentClip = state.timelineClips.find((item) => item.id === clipId);
        if (!currentClip) {
          return {};
        }

        const track = state.timelineTracks.find((item) => item.id === currentClip.trackId);
        const sequence = track
          ? state.timelineSequences.find((item) => item.id === track.sequenceId) ?? null
          : null;
        if (!track || !sequence || track.locked) {
          return {};
        }

        const mediaAsset = state.mediaAssets.find((item) => item.id === currentClip.mediaAssetId);
        const mediaDuration = resolveMediaAssetDuration(mediaAsset);
        const now = new Date().toISOString();

        let nextStartMs = currentClip.startMs;
        let sourceInMs = currentClip.sourceInMs;
        let sourceOutMs = currentClip.sourceOutMs;

        if (typeof updates.startMs === 'number') {
          const requestedStartMs = snapTimelineValue(updates.startMs, sequence.fps, updates.snapToFrames);
          const requestedSourceInMs = currentClip.sourceInMs + (requestedStartMs - currentClip.startMs);
          sourceInMs = clamp(
            requestedSourceInMs,
            0,
            Math.max(0, sourceOutMs - MIN_TIMELINE_CLIP_DURATION_MS),
          );
          nextStartMs = currentClip.startMs + (sourceInMs - currentClip.sourceInMs);
        }

        if (typeof updates.endMs === 'number') {
          const requestedEndMs = snapTimelineValue(updates.endMs, sequence.fps, updates.snapToFrames);
          sourceOutMs = sourceInMs + Math.max(
            MIN_TIMELINE_CLIP_DURATION_MS,
            requestedEndMs - nextStartMs,
          );
        }

        if (mediaDuration !== null) {
          sourceOutMs = Math.min(sourceOutMs, mediaDuration);
        }

        if (sourceOutMs - sourceInMs < MIN_TIMELINE_CLIP_DURATION_MS) {
          sourceOutMs = sourceInMs + MIN_TIMELINE_CLIP_DURATION_MS;
        }

        const trimmedClip: TimelineClip = {
          ...currentClip,
          startMs: nextStartMs,
          durationMs: sourceOutMs - sourceInMs,
          sourceInMs,
          sourceOutMs,
          retakeRanges: normalizeTimelineClipRetakeRanges(
            currentClip.retakeRanges,
            currentClip.id,
            sourceOutMs - sourceInMs,
          ),
          updatedAt: now,
        };

        let nextClips = state.timelineClips.map((clip) => (clip.id === clipId ? trimmedClip : clip));
        nextClips = syncTimelineClipsRetakeRanges(nextClips, state.clipRetakeTakes);
        nextClips = reflowTrackClips(track.id, nextClips, clipId, trimmedClip.startMs);
        const nextTracks = syncTrackClipIds(state.timelineTracks, nextClips);

        return {
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          timelineSequences: state.timelineSequences.map((item) =>
            item.id === sequence.id
              ? {
                  ...item,
                  durationMs: computeSequenceDuration(item.id, nextTracks, nextClips),
                  updatedAt: now,
                }
              : item,
          ),
        };
      }),

    splitTimelineClip: (clipId: string, splitMs: number): TimelineSplitResult | null => {
      const state = get();
      const currentClip = state.timelineClips.find((item) => item.id === clipId);
      if (!currentClip) {
        return null;
      }

      const track = state.timelineTracks.find((item) => item.id === currentClip.trackId);
      const sequence = track
        ? state.timelineSequences.find((item) => item.id === track.sequenceId) ?? null
        : null;
      if (!track || !sequence || track.locked) {
        return null;
      }

      const splitAtMs = snapTimelineValue(splitMs, sequence.fps, true);
      const relativeSplitMs = splitAtMs - currentClip.startMs;
      if (
        relativeSplitMs <= MIN_TIMELINE_CLIP_DURATION_MS ||
        currentClip.durationMs - relativeSplitMs <= MIN_TIMELINE_CLIP_DURATION_MS
      ) {
        return null;
      }

      const now = new Date().toISOString();
      const trailingClipId = crypto.randomUUID();

      // Beat markers and retake ranges sit relative to the clip's start. Each
      // goes to the half it starts in, shifted to the trailing half's start
      // there. A retake range that straddles the cut fits neither half and is
      // dropped with its takes; every other take follows its range.
      const leadingMarkers = currentClip.storyboardBeatMarkers.filter(
        (marker) => marker.relativeStartMs < relativeSplitMs,
      );
      const trailingMarkers = currentClip.storyboardBeatMarkers
        .filter((marker) => marker.relativeStartMs >= relativeSplitMs)
        .map((marker) => ({ ...marker, relativeStartMs: marker.relativeStartMs - relativeSplitMs }));
      const leadingRanges = currentClip.retakeRanges.filter((range) => range.endMs <= relativeSplitMs);
      const trailingRanges = currentClip.retakeRanges
        .filter((range) => range.startMs >= relativeSplitMs)
        .map((range) => ({
          ...range,
          clipId: trailingClipId,
          startMs: range.startMs - relativeSplitMs,
          endMs: range.endMs - relativeSplitMs,
          updatedAt: now,
        }));
      const leadingRangeIds = new Set(leadingRanges.map((range) => range.id));
      const trailingRangeIds = new Set(trailingRanges.map((range) => range.id));

      set((currentState) => {
        const nextClipRetakeTakes = currentState.clipRetakeTakes.flatMap((take) => {
          if (take.clipId !== currentClip.id || leadingRangeIds.has(take.retakeRangeId)) return [take];
          if (trailingRangeIds.has(take.retakeRangeId)) return [{ ...take, clipId: trailingClipId }];
          return [];
        });
        const updatedLeadingClip: TimelineClip = {
          ...currentClip,
          durationMs: relativeSplitMs,
          sourceOutMs: currentClip.sourceInMs + relativeSplitMs,
          transitionOut: null,
          storyboardBeatMarkers: leadingMarkers,
          retakeRanges: leadingRanges,
          updatedAt: now,
        };
        const trailingClip: TimelineClip = {
          ...currentClip,
          id: trailingClipId,
          startMs: splitAtMs,
          durationMs: currentClip.durationMs - relativeSplitMs,
          sourceInMs: currentClip.sourceInMs + relativeSplitMs,
          sourceOutMs: currentClip.sourceOutMs,
          transitionIn: null,
          generationBindingId: null,
          storyboardBeatMarkers: trailingMarkers,
          retakeRanges: trailingRanges,
          createdAt: now,
          updatedAt: now,
        };

        const nextClips = syncTimelineClipsRetakeRanges(sortClipsByStart(
          currentState.timelineClips
            .map((clip) => (clip.id === clipId ? updatedLeadingClip : clip))
            .concat(trailingClip),
        ), nextClipRetakeTakes);
        const nextTracks = syncTrackClipIds(
          currentState.timelineTracks.map((item) =>
            item.id === currentClip.trackId && !item.clipIds.includes(trailingClipId)
              ? { ...item, clipIds: [...item.clipIds, trailingClipId] }
              : item,
          ),
          nextClips,
        );
        const nextProjects =
          currentClip.sceneId === null
            ? currentState.projects
            : appendSceneClipId(currentState.projects, currentClip.sceneId, trailingClipId);

        return {
          projects: nextProjects,
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          clipRetakeTakes: nextClipRetakeTakes,
          activeTimelineClipId: trailingClipId,
          activeTimelineRetakeRangeId: null,
          activeTimelineRetakeTakeId: null,
          timelineSequences: currentState.timelineSequences.map((item) =>
            item.id === sequence.id
              ? {
                  ...item,
                  durationMs: computeSequenceDuration(item.id, nextTracks, nextClips),
                  updatedAt: now,
                }
              : item,
          ),
        };
      });

      return {
        leftClipId: clipId,
        rightClipId: trailingClipId,
      };
    },

    duplicateTimelineClip: (clipId: string) => {
      const state = get();
      const currentClip = state.timelineClips.find((item) => item.id === clipId);
      if (!currentClip) {
        return null;
      }

      const track = state.timelineTracks.find((item) => item.id === currentClip.trackId);
      const sequence = track
        ? state.timelineSequences.find((item) => item.id === track.sequenceId) ?? null
        : null;
      if (!track || !sequence || track.locked) {
        return null;
      }

      const now = new Date().toISOString();
      const duplicate: TimelineClip = {
        ...currentClip,
        id: crypto.randomUUID(),
        startMs: currentClip.startMs + currentClip.durationMs,
        label: `${currentClip.label} Copy`,
        transitionIn: null,
        transitionOut: null,
        generationBindingId: null,
        retakeRanges: [],
        createdAt: now,
        updatedAt: now,
      };

      set((currentState) => {
        let nextClips = [...currentState.timelineClips, duplicate];
        nextClips = syncTimelineClipsRetakeRanges(nextClips, currentState.clipRetakeTakes);
        nextClips = reflowTrackClips(track.id, nextClips, duplicate.id, duplicate.startMs);
        const nextTracks = syncTrackClipIds(
          currentState.timelineTracks.map((item) =>
            item.id === track.id ? { ...item, clipIds: [...item.clipIds, duplicate.id] } : item,
          ),
          nextClips,
        );
        const nextProjects =
          duplicate.sceneId === null
            ? currentState.projects
            : appendSceneClipId(currentState.projects, duplicate.sceneId, duplicate.id);

        return {
          projects: nextProjects,
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          activeTimelineClipId: duplicate.id,
          activeTimelineRetakeRangeId: null,
          activeTimelineRetakeTakeId: null,
          timelineSequences: currentState.timelineSequences.map((item) =>
            item.id === sequence.id
              ? {
                  ...item,
                  durationMs: computeSequenceDuration(item.id, nextTracks, nextClips),
                  updatedAt: now,
                }
              : item,
          ),
        };
      });

      return duplicate;
    },

    setTimelineClipTransition: (
      clipId: string,
      edge: TimelineTransitionEdge,
      transition: TimelineTransition | null,
    ) =>
      set((state) => ({
        timelineClips: state.timelineClips.map((clip) =>
          clip.id === clipId
            ? {
                ...clip,
                transitionIn: edge === 'in' ? transition : clip.transitionIn,
                transitionOut: edge === 'out' ? transition : clip.transitionOut,
                updatedAt: new Date().toISOString(),
              }
            : clip,
        ),
      })),

    deleteTimelineClip: (clipId: string) =>
      set((state) => {
        const clip = state.timelineClips.find((item) => item.id === clipId);
        // A locked track's clips are frozen: no move, trim, split or delete.
        if (!clip || state.timelineTracks.find((item) => item.id === clip.trackId)?.locked) {
          return {};
        }

        const nextTracks = syncTrackClipIds(state.timelineTracks.map((track) =>
          track.id === clip.trackId
            ? { ...track, clipIds: track.clipIds.filter((id) => id !== clipId) }
            : track,
        ), state.timelineClips.filter((item) => item.id !== clipId));
        const nextClips = state.timelineClips.filter((item) => item.id !== clipId);
        const nextClipRetakeTakes = state.clipRetakeTakes.filter((take) => take.clipId !== clipId);
        const nextBindings = pruneBindingVariantIds(
          state.clipGenerationBindings,
          new Set([clipId]),
          clip.generationBindingId ? new Set([clip.generationBindingId]) : undefined,
        );
        const nextProjects =
          clip.sceneId === null
            ? state.projects
            : removeSceneClipId(state.projects, clip.sceneId, clipId);
        const track = state.timelineTracks.find((item) => item.id === clip.trackId);

        return {
          projects: nextProjects,
          timelineTracks: nextTracks,
          timelineClips: nextClips,
          clipRetakeTakes: nextClipRetakeTakes,
          clipGenerationBindings: nextBindings,
          activeTimelineClipId:
            state.activeTimelineClipId === clipId ? null : state.activeTimelineClipId,
          activeTimelineRetakeRangeId:
            state.activeTimelineRetakeRangeId &&
            clip.retakeRanges.some((range) => range.id === state.activeTimelineRetakeRangeId)
              ? null
              : state.activeTimelineRetakeRangeId,
          activeTimelineRetakeTakeId:
            state.activeTimelineRetakeTakeId &&
            state.clipRetakeTakes.some(
              (take) => take.id === state.activeTimelineRetakeTakeId && take.clipId === clipId,
            )
              ? null
              : state.activeTimelineRetakeTakeId,
          timelineSequences:
            track === undefined
              ? state.timelineSequences
              : state.timelineSequences.map((sequence) =>
                  sequence.id === track.sequenceId
                    ? {
                        ...sequence,
                        durationMs: computeSequenceDuration(
                          sequence.id,
                          nextTracks,
                          nextClips,
                        ),
                        updatedAt: new Date().toISOString(),
                      }
                    : sequence,
                ),
        };
      }),

    createTimelineClipRetakeRange: (clipId: string, params: { startMs: number; endMs: number }) => {
      const state = get();
      const clip = state.timelineClips.find((item) => item.id === clipId);
      const track = clip
        ? state.timelineTracks.find((item) => item.id === clip.trackId) ?? null
        : null;
      if (!clip || !track || track.kind !== 'video') {
        return null;
      }

      const now = new Date().toISOString();
      const range = normalizeTimelineClipRetakeRange(
        {
          id: crypto.randomUUID(),
          clipId,
          startMs: params.startMs,
          endMs: params.endMs,
          status: 'draft',
          acceptedTakeId: null,
          candidateTakeIds: [],
          createdAt: now,
          updatedAt: now,
        },
        clipId,
        clip.durationMs,
      );
      if (!range) {
        return null;
      }

      set((currentState) => {
        const nextClips = syncTimelineClipsRetakeRanges(
          currentState.timelineClips.map((item) =>
            item.id === clipId
              ? {
                  ...item,
                  retakeRanges: [...item.retakeRanges, range],
                  updatedAt: now,
                }
              : item,
          ),
          currentState.clipRetakeTakes,
        );

        return {
          timelineClips: nextClips,
          activeTimelineClipId: clipId,
          activeTimelineRetakeRangeId: range.id,
          activeTimelineRetakeTakeId: null,
        };
      });

      return range;
    },

    updateTimelineClipRetakeRange: (
      clipId: string,
      rangeId: string,
      updates: Partial<Omit<TimelineClipRetakeRange, 'id' | 'clipId' | 'createdAt'>>,
    ) =>
      set((state) => {
        const clip = state.timelineClips.find((item) => item.id === clipId);
        const existingRange = clip?.retakeRanges.find((item) => item.id === rangeId) ?? null;
        if (!clip || !existingRange) {
          return {};
        }

        const nextRange = normalizeTimelineClipRetakeRange(
          {
            ...existingRange,
            ...updates,
            updatedAt: new Date().toISOString(),
          },
          clipId,
          clip.durationMs,
        );
        if (!nextRange) {
          return {};
        }

        return {
          timelineClips: syncTimelineClipsRetakeRanges(
            state.timelineClips.map((item) =>
              item.id === clipId
                ? {
                    ...item,
                    retakeRanges: item.retakeRanges.map((range) =>
                      range.id === rangeId ? nextRange : range,
                    ),
                    updatedAt: nextRange.updatedAt,
                  }
                : item,
            ),
            state.clipRetakeTakes,
          ),
        };
      }),

    deleteTimelineClipRetakeRange: (clipId: string, rangeId: string) =>
      set((state) => {
        const clip = state.timelineClips.find((item) => item.id === clipId);
        if (!clip || !clip.retakeRanges.some((range) => range.id === rangeId)) {
          return {};
        }

        const nextClipRetakeTakes = state.clipRetakeTakes.filter(
          (take) => !(take.clipId === clipId && take.retakeRangeId === rangeId),
        );
        const nextClips = syncTimelineClipsRetakeRanges(
          state.timelineClips.map((item) =>
            item.id === clipId
              ? {
                  ...item,
                  retakeRanges: item.retakeRanges.filter((range) => range.id !== rangeId),
                  updatedAt: new Date().toISOString(),
                }
              : item,
          ),
          nextClipRetakeTakes,
        );

        return {
          timelineClips: nextClips,
          clipRetakeTakes: nextClipRetakeTakes,
          activeTimelineRetakeRangeId:
            state.activeTimelineRetakeRangeId === rangeId ? null : state.activeTimelineRetakeRangeId,
          activeTimelineRetakeTakeId:
            state.activeTimelineRetakeTakeId &&
            state.clipRetakeTakes.some(
              (take) =>
                take.id === state.activeTimelineRetakeTakeId &&
                take.clipId === clipId &&
                take.retakeRangeId === rangeId,
            )
              ? null
              : state.activeTimelineRetakeTakeId,
        };
      }),

    createClipRetakeTake: (params: {
      clipId: string;
      retakeRangeId: string;
      mediaAssetId?: string | null;
      prompt?: string;
      negativePrompt?: string;
      model?: string;
      settings?: Record<string, unknown>;
      referenceSetIds?: string[];
    }) => {
      const state = get();
      const clip = state.timelineClips.find((item) => item.id === params.clipId);
      const range = clip?.retakeRanges.find((item) => item.id === params.retakeRangeId) ?? null;
      if (!clip || !range) {
        return null;
      }

      const now = new Date().toISOString();
      const take = normalizeClipRetakeTake({
        id: crypto.randomUUID(),
        clipId: params.clipId,
        retakeRangeId: params.retakeRangeId,
        mediaAssetId: params.mediaAssetId ?? null,
        prompt: params.prompt ?? '',
        negativePrompt: params.negativePrompt ?? '',
        model: params.model ?? '',
        settings: params.settings ?? {},
        referenceSetIds: params.referenceSetIds ?? [],
        status: 'candidate',
        createdAt: now,
        updatedAt: now,
      });
      if (!take) {
        return null;
      }

      set((currentState) => {
        const nextClipRetakeTakes = [...currentState.clipRetakeTakes, take];
        const nextClips = syncTimelineClipsRetakeRanges(currentState.timelineClips, nextClipRetakeTakes);

        return {
          timelineClips: nextClips,
          clipRetakeTakes: nextClipRetakeTakes,
          activeTimelineClipId: take.clipId,
          activeTimelineRetakeRangeId: take.retakeRangeId,
          activeTimelineRetakeTakeId: take.id,
        };
      });

      return take;
    },

    updateClipRetakeTake: (
      takeId: string,
      updates: Partial<Omit<ClipRetakeTake, 'id' | 'clipId' | 'retakeRangeId' | 'createdAt'>>,
    ) =>
      set((state) => {
        const currentTake = state.clipRetakeTakes.find((item) => item.id === takeId);
        if (!currentTake) {
          return {};
        }

        const nextTake = normalizeClipRetakeTake({
          ...currentTake,
          ...updates,
          status: updates.status === 'accepted' ? 'candidate' : updates.status,
          updatedAt: new Date().toISOString(),
        });
        if (!nextTake) {
          return {};
        }

        const nextClipRetakeTakes = state.clipRetakeTakes.map((item) =>
          item.id === takeId ? nextTake : item,
        );

        return {
          clipRetakeTakes: nextClipRetakeTakes,
          timelineClips: syncTimelineClipsRetakeRanges(state.timelineClips, nextClipRetakeTakes),
        };
      }),

    deleteClipRetakeTake: (takeId: string) =>
      set((state) => {
        const take = state.clipRetakeTakes.find((item) => item.id === takeId);
        if (!take) {
          return {};
        }

        const nextClipRetakeTakes = state.clipRetakeTakes.filter((item) => item.id !== takeId);
        const nextClips = syncTimelineClipsRetakeRanges(state.timelineClips, nextClipRetakeTakes);

        return {
          clipRetakeTakes: nextClipRetakeTakes,
          timelineClips: nextClips,
          activeTimelineRetakeTakeId:
            state.activeTimelineRetakeTakeId === takeId ? null : state.activeTimelineRetakeTakeId,
        };
      }),

    acceptClipRetakeTake: (takeId: string) =>
      set((state) => {
        const take = state.clipRetakeTakes.find((item) => item.id === takeId);
        if (!take) {
          return {};
        }

        const nextClipRetakeTakes = state.clipRetakeTakes.map((item) => {
          if (item.retakeRangeId !== take.retakeRangeId) {
            return item;
          }

          if (item.id === takeId) {
            return {
              ...item,
              status: 'accepted' as const,
              updatedAt: new Date().toISOString(),
            };
          }

          return item.status === 'accepted'
            ? {
                ...item,
                status: 'candidate' as const,
                updatedAt: new Date().toISOString(),
              }
            : item;
        });
        const nextClips = syncTimelineClipsRetakeRanges(
          state.timelineClips.map((clip) =>
            clip.id !== take.clipId
              ? clip
              : {
                  ...clip,
                  retakeRanges: clip.retakeRanges.map((range) =>
                    range.id === take.retakeRangeId
                      ? {
                          ...range,
                          acceptedTakeId: take.id,
                          updatedAt: new Date().toISOString(),
                        }
                      : range,
                  ),
                },
          ),
          nextClipRetakeTakes,
        );

        return {
          clipRetakeTakes: nextClipRetakeTakes,
          timelineClips: nextClips,
          activeTimelineClipId: take.clipId,
          activeTimelineRetakeRangeId: take.retakeRangeId,
          activeTimelineRetakeTakeId: take.id,
        };
      }),

    rejectClipRetakeTake: (takeId: string) =>
      set((state) => {
        const take = state.clipRetakeTakes.find((item) => item.id === takeId);
        if (!take) {
          return {};
        }

        const now = new Date().toISOString();
        const nextClipRetakeTakes = state.clipRetakeTakes.map((item) =>
          item.id === takeId
            ? {
                ...item,
                status: 'rejected' as const,
                updatedAt: now,
              }
            : item,
        );
        const nextClips = syncTimelineClipsRetakeRanges(
          state.timelineClips.map((clip) =>
            clip.id !== take.clipId
              ? clip
              : {
                  ...clip,
                  retakeRanges: clip.retakeRanges.map((range) =>
                    range.id === take.retakeRangeId && range.acceptedTakeId === take.id
                      ? {
                          ...range,
                          acceptedTakeId: null,
                          updatedAt: now,
                        }
                      : range,
                  ),
                },
          ),
          nextClipRetakeTakes,
        );

        return {
          clipRetakeTakes: nextClipRetakeTakes,
          timelineClips: nextClips,
          activeTimelineRetakeTakeId:
            state.activeTimelineRetakeTakeId === takeId ? null : state.activeTimelineRetakeTakeId,
        };
      }),

    revertClipRetakeRange: (clipId: string, rangeId: string) =>
      set((state) => {
        const clip = state.timelineClips.find((item) => item.id === clipId);
        const range = clip?.retakeRanges.find((item) => item.id === rangeId) ?? null;
        if (!clip || !range) {
          return {};
        }

        const now = new Date().toISOString();
        const nextClipRetakeTakes = state.clipRetakeTakes.map((take) =>
          take.clipId === clipId && take.retakeRangeId === rangeId && take.status === 'accepted'
            ? {
                ...take,
                status: 'candidate' as const,
                updatedAt: now,
              }
            : take,
        );
        const nextClips = syncTimelineClipsRetakeRanges(
          state.timelineClips.map((item) =>
            item.id === clipId
              ? {
                  ...item,
                  retakeRanges: item.retakeRanges.map((retakeRange) =>
                    retakeRange.id === rangeId
                      ? {
                          ...retakeRange,
                          acceptedTakeId: null,
                          updatedAt: now,
                        }
                      : retakeRange,
                  ),
                }
              : item,
          ),
          nextClipRetakeTakes,
        );

        return {
          clipRetakeTakes: nextClipRetakeTakes,
          timelineClips: nextClips,
          activeTimelineClipId: clipId,
          activeTimelineRetakeRangeId: rangeId,
        };
      }),

    setTimelineSequencePlayRange: (sequenceId: string, range: TimelinePlayRange | null) =>
      set((state) => ({
        timelineSequences: state.timelineSequences.map((sequence) => {
          if (sequence.id !== sequenceId) {
            return sequence;
          }

          if (!range) {
            return {
              ...sequence,
              playRange: null,
              updatedAt: new Date().toISOString(),
            };
          }

          const startMs = Math.max(0, Math.round(range.startMs));
          const endMs = Math.max(
            startMs + MIN_TIMELINE_CLIP_DURATION_MS,
            Math.round(range.endMs),
          );

          return {
            ...sequence,
            durationMs: Math.max(sequence.durationMs, endMs),
            playRange: {
              startMs,
              endMs,
            },
            updatedAt: new Date().toISOString(),
          };
        }),
      })),

    deriveStoryboardTimeline: (projectId: string, options?: { sceneIds?: string[] }) => {
      const ensuredSequence = get().ensureTimelineSequenceForProject(projectId);
      if (!ensuredSequence) {
        return null;
      }

      const initialState = get();
      const plan = planStoryboardTimelineDerivation({
        state: initialState,
        projectId,
        sequenceId: ensuredSequence.id,
        sceneIds: options?.sceneIds,
      });
      if (!plan || plan.scenePlans.length === 0) {
        return null;
      }

      for (const mediaAsset of plan.mediaAssetsToUpsert) {
        get().upsertMediaAsset(mediaAsset);
      }

      const ensuredSceneClipIds = new Map<string, Set<string>>();
      const rememberSceneClipId = (sceneId: string, clipId: string) => {
        if (!ensuredSceneClipIds.has(sceneId)) {
          ensuredSceneClipIds.set(sceneId, new Set());
        }
        ensuredSceneClipIds.get(sceneId)?.add(clipId);
      };

      const getCompatibleTrack = (sequenceId: string, mediaAsset: MediaAsset) => {
        const liveState = get();
        const sequenceTracks = liveState.timelineTracks
          .filter((track) => track.sequenceId === sequenceId)
          .sort((left, right) => left.orderIndex - right.orderIndex);
        const targetKind = getTrackKindForMediaAsset(mediaAsset);
        const existing =
          sequenceTracks.find((track) => !track.locked && track.kind === targetKind) ??
          (targetKind === 'image'
            ? sequenceTracks.find((track) => !track.locked && track.kind === 'overlay')
            : null);

        if (existing) {
          return existing;
        }

        return get().createTimelineTrack(sequenceId, {
          kind: targetKind,
          name: targetKind === 'video' ? `Video ${sequenceTracks.length + 1}` : `Image ${sequenceTracks.length + 1}`,
        });
      };

      // A storyboard transition sits on scene N and leads into scene N+1, so a
      // new clip takes its scene's transition as its outgoing edge; the last
      // scene has none to offer (storyboardTransitions.ts).
      const orderedScenes = [
        ...(initialState.projects.find((item) => item.id === projectId)?.scenes ?? []),
      ].sort((left, right) => left.orderIndex - right.orderIndex);
      const lastSceneId = orderedScenes[orderedScenes.length - 1]?.id ?? null;
      const sceneTransitionOut = (sceneId: string, durationMs: number) =>
        sceneId === lastSceneId
          ? null
          : (toTimelineTransition(orderedScenes.find((scene) => scene.id === sceneId)?.transitions, durationMs) ??
            null);

      const result = {
        projectId,
        sequenceId: ensuredSequence.id,
        sceneIds: plan.scenePlans.map((scenePlan) => scenePlan.sceneId),
        clipIds: [] as string[],
        added: 0,
        updated: 0,
        skipped: 0,
        placeholders: 0,
      };

      for (const scenePlan of plan.scenePlans) {
        if (scenePlan.placeholder) {
          result.placeholders += 1;
        }

        if (scenePlan.action === 'skip') {
          result.skipped += 1;
          if (scenePlan.existingClipId) {
            result.clipIds.push(scenePlan.existingClipId);
            rememberSceneClipId(scenePlan.sceneId, scenePlan.existingClipId);
          }
          continue;
        }

        if (scenePlan.action === 'update' && scenePlan.existingClipId && scenePlan.updates) {
          get().updateTimelineClip(scenePlan.existingClipId, scenePlan.updates);
          result.updated += 1;
          result.clipIds.push(scenePlan.existingClipId);
          rememberSceneClipId(scenePlan.sceneId, scenePlan.existingClipId);
          continue;
        }

        const liveState = get();
        const sequence =
          liveState.timelineSequences.find((item) => item.id === ensuredSequence.id) ?? ensuredSequence;
        const mediaAsset =
          liveState.mediaAssets.find((asset) => asset.id === scenePlan.mediaAsset.id) ?? scenePlan.mediaAsset;
        const targetTrack = getCompatibleTrack(ensuredSequence.id, mediaAsset);
        if (!targetTrack) {
          result.skipped += 1;
          continue;
        }

        const createdClip = get().createTimelineClip({
          trackId: targetTrack.id,
          mediaAssetId: mediaAsset.id,
          sceneId: scenePlan.sceneId,
          startMs: sequence.durationMs,
          durationMs: scenePlan.durationMs,
          transitionOut: sceneTransitionOut(scenePlan.sceneId, scenePlan.durationMs),
          label: scenePlan.label,
          posterUrl: scenePlan.posterUrl,
          referenceSetIds: scenePlan.referenceSetIds,
          storyboardDerived: true,
          storyboardBeatMarkers: scenePlan.storyboardBeatMarkers,
          storyboardDerivedAt: new Date().toISOString(),
        });

        if (!createdClip) {
          result.skipped += 1;
          continue;
        }

        result.added += 1;
        result.clipIds.push(createdClip.id);
        rememberSceneClipId(scenePlan.sceneId, createdClip.id);
      }

      if (ensuredSceneClipIds.size > 0) {
        set((state) => {
          let nextProjects = state.projects;

          for (const [sceneId, clipIds] of ensuredSceneClipIds.entries()) {
            const scene = nextProjects.flatMap((project) => project.scenes).find((item) => item.id === sceneId);
            if (!scene) {
              continue;
            }

            const nextClipIds = Array.from(new Set([...(scene.timelineClipIds ?? []), ...clipIds]));
            if (!isEqualStringSet(nextClipIds, scene.timelineClipIds ?? [])) {
              nextProjects = updateSceneClipIds(nextProjects, sceneId, nextClipIds);
            }
          }

          return {
            projects: nextProjects,
          };
        });
      }

      // Clips already on the timeline follow too: every scene in the sequence,
      // not only the ones just sent, since adding scene N+1 gives scene N's
      // existing clip a neighbour to blend into.
      get().syncStoryboardTransitions(projectId, { sequenceId: ensuredSequence.id });

      return result;
    },

    syncStoryboardTransitions: (
      projectId: string,
      scope: { sequenceId?: string | null; sceneIds?: readonly string[] } = {},
    ) => {
      const state = get();
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) return 0;
      const updates = planStoryboardTransitionSync({
        project,
        timelineTracks: state.timelineTracks,
        timelineClips: state.timelineClips,
        sequenceId: scope.sequenceId,
        sceneIds: scope.sceneIds,
      });
      for (const update of updates) {
        state.setTimelineClipTransition(update.clipId, 'out', update.transitionOut);
      }
      return updates.length;
    },

    upsertClipGenerationBinding: (binding: ClipGenerationBinding) =>
      set((state) => {
        const normalizedBinding = {
          ...binding,
          variantIds: Array.from(new Set(binding.variantIds.filter((variantId) => variantId !== binding.clipId))),
        };
        const existingIndex = state.clipGenerationBindings.findIndex(
          (item) => item.id === normalizedBinding.id,
        );
        const nextBindings =
          existingIndex === -1
            ? [...state.clipGenerationBindings, normalizedBinding]
            : state.clipGenerationBindings.map((item) =>
                item.id === normalizedBinding.id ? normalizedBinding : item,
              );

        return {
          clipGenerationBindings: nextBindings,
          timelineClips: state.timelineClips.map((clip) =>
            clip.id === normalizedBinding.clipId
              ? { ...clip, generationBindingId: normalizedBinding.id, updatedAt: new Date().toISOString() }
              : clip,
          ),
        };
      }),
  };
}
