/**
 * Bounds the backend puts on a generation request (ImageGenerationRequest and
 * VideoGenerationRequest in backend/main.py). A control that offers a value
 * outside them gets its run refused; tests/ipc-backend-limits.test.ts keeps
 * the two in step.
 */
export const DENOISING_STRENGTH_MIN = 0.05;
export const DENOISING_STRENGTH_MAX = 1;

/** Video length, in whole seconds. */
export const VIDEO_DURATION_MIN_SECONDS = 1;
export const VIDEO_DURATION_MAX_SECONDS = 10;
