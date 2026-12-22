/**
 * Timeline timecode, hours:minutes:seconds:frames.
 *
 * Times are whole milliseconds: frame snapping rounds each frame's start to
 * the nearest millisecond (frame 5 at 24 fps starts at 208 ms, not 208.33),
 * so a frame is found with half a millisecond of tolerance. Without it, a
 * plain floor of 208 ms at 24 fps reads frame 4.
 */

interface TimecodeParts {
  hours: number;
  minutes: number;
  seconds: number;
  frames: number;
}

const pad = (value: number) => value.toString().padStart(2, '0');

function splitTimecode(timeMs: number, fps: number): TimecodeParts {
  const framesPerSecond = Math.max(1, Math.round(fps));
  const frameIndex = Math.floor(((Math.max(0, timeMs) + 0.5) * framesPerSecond) / 1000);
  const totalSeconds = Math.floor(frameIndex / framesPerSecond);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    frames: frameIndex % framesPerSecond,
  };
}

/** Compact, for the timeline and its preview: mm:ss:ff, with h: in front past an hour. */
export function formatTimecode(timeMs: number, fps = 24): string {
  const { hours, minutes, seconds, frames } = splitTimecode(timeMs, fps);
  const rest = `${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

/** Fixed width, for export ranges and reports: hh:mm:ss:ff. */
export function formatFullTimecode(timeMs: number, fps = 24): string {
  const { hours, minutes, seconds, frames } = splitTimecode(timeMs, fps);
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}
