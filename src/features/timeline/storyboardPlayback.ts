import type { Scene } from '@/types/project';
import type { TimelineResolvedPlayRange } from '@/types/timeline';

/**
 * The storyboard strip's time base: scenes play back to back from 0 in story
 * order, each for its recorded duration. Storyboard playback (the strip, the
 * playback clock and the store's seek bounds) reads its range from here, so a
 * Play in Story mode ends at the last scene's end whatever the timeline
 * sequence holds, and plays even when the project has no sequence.
 */

/** A scene with no recorded duration holds for two seconds on the strip. */
export const DEFAULT_STORYBOARD_SCENE_DURATION_MS = 2000;

type StoryboardScene = Pick<Scene, 'orderIndex'> & { metadata?: Partial<Pick<Scene['metadata'], 'duration'>> };

/** The scenes in story order, as a new array: the stored one is never reordered. */
export function orderStoryboardScenes<T extends Pick<Scene, 'orderIndex'>>(scenes: readonly T[]): T[] {
  return [...scenes].sort((left, right) => left.orderIndex - right.orderIndex);
}

export function storyboardSceneDurationMs(scene: StoryboardScene): number {
  const duration = scene.metadata?.duration;
  return typeof duration === 'number' && Number.isFinite(duration) && duration > 0
    ? duration
    : DEFAULT_STORYBOARD_SCENE_DURATION_MS;
}

/** From the first scene's start to the last scene's end; empty with no scenes. */
export function resolveStoryboardPlayRange(scenes: readonly StoryboardScene[]): TimelineResolvedPlayRange {
  const endMs = scenes.reduce((total, scene) => total + storyboardSceneDurationMs(scene), 0);
  return { startMs: 0, endMs, durationMs: endMs };
}
