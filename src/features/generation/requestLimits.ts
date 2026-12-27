/**
 * Bounds the backend puts on a generation request (ImageGenerationRequest and
 * VideoGenerationRequest in backend/main.py). A control that offers a value
 * outside them gets its run refused; tests/ipc-backend-limits.test.ts keeps
 * the two in step.
 */
export const DENOISING_STRENGTH_MIN = 0.05;
export const DENOISING_STRENGTH_MAX = 1;

/** The request field for CLIP Skip; 1 is what every model does anyway. */
export function toClipSkipPayload(clipSkip: number | undefined): { clip_skip?: number } {
  return clipSkip !== undefined && clipSkip > 1 ? { clip_skip: clipSkip } : {};
}

/** Video length, in whole seconds. */
export const VIDEO_DURATION_MIN_SECONDS = 1;
export const VIDEO_DURATION_MAX_SECONDS = 10;

/** The most frames the local engine makes in one clip, by model family. */
export const VIDEO_FRAME_LIMITS: Readonly<Record<string, number>> = {
  animatediff: 32,
  svd: 25,
  ltx: 257,
};
