import { describe, expect, it } from 'vitest';

import type { ClipRetakeTake } from '@/types/timeline';
import {
  normalizeClipRetakeTake,
  normalizeTimelineBeatMarker,
  normalizeTimelineClipRetakeRange,
  normalizeTimelineClipRetakeRangeBounds,
  resolveRetakeRangeStatus,
} from './timelineRecords';

function take(status: ClipRetakeTake['status']): ClipRetakeTake {
  return {
    id: `take-${status}`,
    clipId: 'clip-1',
    retakeRangeId: 'range-1',
    mediaAssetId: null,
    prompt: '',
    negativePrompt: '',
    model: '',
    settings: {},
    referenceSetIds: [],
    status,
    createdAt: '',
    updatedAt: '',
  };
}

describe('timelineRecords', () => {
  it('reads a beat marker, refusing one without an id', () => {
    expect(normalizeTimelineBeatMarker({ label: 'no id' })).toBeNull();
    expect(normalizeTimelineBeatMarker({ id: 'beat-1', relativeStartMs: -40.6, durationMs: 250.4 })).toEqual({
      id: 'beat-1',
      sourceBeatId: 'beat-1',
      label: '',
      promptSeed: '',
      notes: '',
      relativeStartMs: 0,
      durationMs: 250,
      elementIds: [],
    });
  });

  it('keeps a retake range inside its clip and at least the minimum length', () => {
    expect(normalizeTimelineClipRetakeRangeBounds(900, 950, 1000)).toEqual({ startMs: 880, endMs: 1000 });
    expect(normalizeTimelineClipRetakeRangeBounds(-50, 400, 1000)).toEqual({ startMs: 0, endMs: 400 });
    expect(normalizeTimelineClipRetakeRangeBounds(10, 20, 100)).toEqual({ startMs: 0, endMs: 100 });
  });

  it('reads a retake range onto the clip it is given, with an unknown status as draft', () => {
    const range = normalizeTimelineClipRetakeRange(
      { id: 'range-1', clipId: 'elsewhere', startMs: 100, endMs: 600, status: 'bogus' as never, candidateTakeIds: ['a', 'a', 'b'] },
      'clip-1',
      2000,
    );
    expect(range).toMatchObject({ clipId: 'clip-1', startMs: 100, endMs: 600, status: 'draft', candidateTakeIds: ['a', 'b'] });
  });

  it('refuses a take missing its clip or range, and reads an unknown status as draft', () => {
    expect(normalizeClipRetakeTake({ id: 'take-1', clipId: 'clip-1' })).toBeNull();
    expect(
      normalizeClipRetakeTake({ id: 'take-1', clipId: 'clip-1', retakeRangeId: 'range-1', status: 'bogus' as never })?.status,
    ).toBe('draft');
  });

  it('derives a range status from its takes: accepted, then rendering, queued, candidate', () => {
    expect(resolveRetakeRangeStatus([take('candidate')], 'take-candidate')).toBe('accepted');
    expect(resolveRetakeRangeStatus([take('candidate'), take('queued'), take('rendering')], null)).toBe('rendering');
    expect(resolveRetakeRangeStatus([take('candidate'), take('queued')], null)).toBe('queued');
    expect(resolveRetakeRangeStatus([take('failed'), take('candidate')], null)).toBe('candidate');
    expect(resolveRetakeRangeStatus([take('failed')], null)).toBe('draft');
  });
});
