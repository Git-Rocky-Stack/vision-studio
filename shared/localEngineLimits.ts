/**
 * What the local engine's request models refuse (backend/main.py). A request
 * over one of these comes back as a bare 422, so the app checks first and says
 * which limit it is. Hosted providers have limits of their own.
 * tests/ipc-backend-limits.test.ts keeps the numbers in step.
 */
export const LOCAL_MAX_PROMPT_CHARS = 4000;

/** What one batch takes, on any route (the generation:batch contract). */
export const BATCH_MAX_PROMPTS = 500;

/** A clip is at most Full HD, in either direction. */
export const VIDEO_MAX_EDGE = 1920;
export const VIDEO_MAX_PIXELS = 1920 * 1080;

export const VIDEO_SIZE_MESSAGE = 'A clip can be at most 1920 x 1080 pixels, in either direction. Choose a smaller size.';

export function isVideoSizeTooLarge(width: number, height: number): boolean {
  return Math.max(width, height) > VIDEO_MAX_EDGE || width * height > VIDEO_MAX_PIXELS;
}

const count = (value: number) => value.toLocaleString('en-US');

function promptProblem(name: string, text: string | undefined): string | null {
  if (!text || text.length <= LOCAL_MAX_PROMPT_CHARS) return null;
  return `${name} can be at most ${count(LOCAL_MAX_PROMPT_CHARS)} characters; this one has ${count(text.length)}.`;
}

interface LocalRequest {
  prompt?: string;
  prompts?: string[];
  negative_prompt?: string;
  width: number;
  height: number;
}

/** Why the local engine would refuse this request, or null when it will not. */
export function localRequestProblem(request: LocalRequest, kind: 'image' | 'video'): string | null {
  if (kind === 'video' && isVideoSizeTooLarge(request.width, request.height)) return VIDEO_SIZE_MESSAGE;
  const tooLong = (request.prompts ?? []).findIndex((prompt) => prompt.length > LOCAL_MAX_PROMPT_CHARS);
  return (
    promptProblem('A prompt', request.prompt) ??
    (tooLong >= 0 ? promptProblem(`Prompt ${tooLong + 1} is too long. A prompt`, request.prompts?.[tooLong]) : null) ??
    promptProblem('A negative prompt', request.negative_prompt)
  );
}
