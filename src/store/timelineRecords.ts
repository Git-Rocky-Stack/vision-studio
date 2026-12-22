import type {
  ClipRetakeTake,
  ClipRetakeTakeStatus,
  TimelineBeatMarker,
  TimelineClipRetakeRange,
  TimelineClipRetakeRangeStatus,
} from '@/types/timeline';

/**
 * Normalizers for the timeline's clip-level records (beat markers, retake
 * ranges and takes), shared by the store's hydration (appStore) and its
 * actions (mediaTimelineSlice) so a record reads the same either way.
 */

const MIN_TIMELINE_RETAKE_RANGE_DURATION_MS = 120;

export function normalizeTimelineBeatMarker(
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

export function normalizeTimelineBeatMarkers(
  markers: TimelineBeatMarker[] | Partial<TimelineBeatMarker>[] | undefined,
): TimelineBeatMarker[] {
  if (!Array.isArray(markers)) {
    return [];
  }

  return markers
    .map((marker) => normalizeTimelineBeatMarker(marker))
    .filter((marker): marker is TimelineBeatMarker => Boolean(marker));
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

export function normalizeTimelineClipRetakeRangeBounds(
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

export function normalizeTimelineClipRetakeRange(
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

export function normalizeTimelineClipRetakeRanges(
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

export function normalizeClipRetakeTake(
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

export function resolveRetakeRangeStatus(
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
