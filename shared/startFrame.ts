/**
 * A Start Frame has no path on disk: the drop zone sends the image itself, as
 * a base64 data URL. The backend decodes these formats up to this size
 * (resolve_video_input_image in backend/main.py); tests/ipc-backend-limits.test.ts
 * keeps the two in step.
 */
export const START_FRAME_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const START_FRAME_MAX_MEGABYTES = 24;
export const START_FRAME_MAX_BYTES = START_FRAME_MAX_MEGABYTES * 1024 * 1024;

const PREFIXES = START_FRAME_MIME_TYPES.map((mime) => `data:${mime};base64,`);
const MAX_BASE64_CHARS = Math.ceil(START_FRAME_MAX_BYTES / 3) * 4;

/** Whether the backend would try to decode this. Only the bytes can prove it is an image. */
export function isStartFrameDataUrl(value: string): boolean {
  const prefix = PREFIXES.find((candidate) => value.startsWith(candidate));
  return prefix !== undefined && value.length - prefix.length <= MAX_BASE64_CHARS;
}
