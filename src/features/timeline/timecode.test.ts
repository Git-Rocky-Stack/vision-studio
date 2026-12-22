import { describe, expect, it } from 'vitest';

import { formatFullTimecode, formatTimecode } from './timecode';

describe('timecode', () => {
  it('reads a frame-snapped time as its own frame, not the one before', () => {
    // Frame 5 at 24 fps is snapped to 208 ms; frame 1 at 30 fps to 33 ms.
    expect(formatTimecode(208, 24)).toBe('00:00:05');
    expect(formatTimecode(33, 30)).toBe('00:00:01');
    expect(formatTimecode(983, 60)).toBe('00:00:59');
  });

  it('shows the frame on screen while playing between frame starts', () => {
    expect(formatTimecode(1030, 24)).toBe('00:01:00');
    expect(formatTimecode(1040, 24)).toBe('00:01:00');
    expect(formatTimecode(1042, 24)).toBe('00:01:01');
  });

  it('adds hours only past an hour in the compact form', () => {
    expect(formatTimecode(59 * 60_000 + 59_000, 24)).toBe('59:59:00');
    expect(formatTimecode(3_600_000 + 61_000, 24)).toBe('1:01:01:00');
  });

  it('always pads hours in the full form, and clamps a negative time to zero', () => {
    expect(formatFullTimecode(3_600_000 + 208, 24)).toBe('01:00:00:05');
    expect(formatFullTimecode(-500, 24)).toBe('00:00:00:00');
  });
});
