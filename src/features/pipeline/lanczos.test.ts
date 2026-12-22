import { describe, expect, it } from 'vitest';

import { lanczos3, resampleLanczos3 } from './lanczos';

/** RGBA pixels from per-pixel [r, g, b, a]. */
function rgba(values: [number, number, number, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(values.flat());
}

function channel(data: Uint8ClampedArray, c: number): number[] {
  return Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + c]);
}

function maxDifference(a: number[], b: number[]): number {
  expect(a).toHaveLength(b.length);
  return Math.max(...a.map((value, i) => Math.abs(value - b[i])));
}

describe('lanczos3', () => {
  it('is the windowed sinc: sinc(x) sinc(x / 3) inside three lobes, zero outside', () => {
    expect(lanczos3(0)).toBe(1);
    for (const n of [1, 2, -1, -2]) expect(Math.abs(lanczos3(n))).toBeLessThan(1e-12);
    for (const x of [3, -3, 3.5, 10]) expect(lanczos3(x)).toBe(0);
    // sinc(0.5) sinc(1/6) = (2 / pi) (3 / pi) = 6 / pi^2
    expect(lanczos3(0.5)).toBeCloseTo(6 / Math.PI ** 2, 12);
    // sinc(1.5) sinc(0.5) = (-2 / (3 pi)) (2 / pi): the first negative lobe
    expect(lanczos3(1.5)).toBeCloseTo(-4 / (3 * Math.PI ** 2), 12);
    for (const x of [0.25, 1.1, 2.7]) expect(lanczos3(-x)).toBe(lanczos3(x));
  });
});

describe('resampleLanczos3', () => {
  // 4 x 3 test image; the expected values below are Pillow 13's
  // Image.resize(..., Resampling.LANCZOS) of the same pixels (the backend's
  // own Lanczos), which rounds between its two passes: agree within 1.
  const R = [10, 200, 30, 120, 255, 0, 90, 60, 180, 40, 220, 5];
  const G = R.map((v) => (v * 7 + 13) % 256);
  const B = R.map((v) => 255 - v);
  const source = rgba(R.map((r, i) => [r, G[i], B[i], 255]));

  it('matches Pillow at 2x', () => {
    const out = resampleLanczos3(source, 4, 3, 8, 6);
    expect(out).toHaveLength(8 * 6 * 4);
    expect(maxDifference(channel(out, 0), [
      0, 35, 186, 211, 74, 26, 94, 147, 50, 87, 150, 145, 56, 38, 89, 126, 194, 170, 87, 39, 41, 69, 79, 82,
      255, 204, 40, 0, 94, 130, 65, 28, 230, 162, 46, 49, 175, 175, 59, 5, 189, 129, 56, 91, 221, 196, 56, 0,
    ])).toBeLessThanOrEqual(1);
    expect(maxDifference(channel(out, 1), [
      98, 106, 126, 185, 240, 196, 103, 44, 52, 58, 82, 147, 210, 195, 135, 93, 0, 0, 17, 76, 146, 181, 177, 165,
      65, 45, 12, 10, 58, 116, 148, 161, 205, 166, 70, 0, 12, 50, 70, 83, 255, 241, 110, 1, 0, 14, 22, 32,
    ])).toBeLessThanOrEqual(1);
    expect(new Set(channel(out, 3))).toEqual(new Set([255]));
  });

  it('matches Pillow at 4x', () => {
    const out = resampleLanczos3(source, 4, 3, 16, 12);
    expect(maxDifference(channel(out, 0), [
      0, 0, 0, 67, 152, 221, 236, 194, 115, 45, 18, 37, 75, 113, 141, 159,
      0, 0, 15, 77, 147, 202, 213, 174, 105, 45, 23, 41, 75, 109, 134, 150,
      23, 23, 50, 93, 140, 175, 180, 143, 88, 43, 29, 46, 75, 104, 125, 137,
      81, 83, 98, 114, 130, 138, 133, 101, 65, 40, 37, 53, 76, 98, 113, 120,
      155, 158, 157, 140, 117, 91, 75, 52, 41, 43, 52, 65, 77, 87, 95, 96,
      228, 230, 213, 162, 100, 42, 19, 10, 31, 60, 79, 84, 79, 73, 70, 65,
      255, 255, 240, 169, 85, 12, 0, 0, 47, 96, 116, 107, 81, 57, 43, 36,
      255, 255, 231, 159, 76, 8, 0, 21, 84, 139, 153, 128, 84, 44, 22, 16,
      251, 237, 203, 142, 72, 20, 17, 58, 127, 178, 182, 143, 87, 36, 10, 6,
      225, 207, 175, 126, 71, 35, 41, 91, 161, 207, 202, 153, 88, 31, 3, 2,
      205, 184, 154, 114, 71, 46, 59, 116, 186, 227, 215, 160, 90, 27, 0, 0,
      195, 171, 141, 106, 70, 52, 69, 131, 203, 242, 226, 166, 90, 24, 0, 0,
    ])).toBeLessThanOrEqual(1);
  });

  it('is the direct two-dimensional Lanczos-3 sum wherever nothing clips', () => {
    // A smooth image inside 60..190 never overshoots 0..255, so the separable
    // passes must equal the textbook non-separable sum.
    const w = 5;
    const h = 4;
    const scale = 3;
    const values = Array.from({ length: w * h }, (_, i) => 60 + ((i * 37) % 131));
    const src = rgba(values.map((v) => [v, v, v, 255]));
    const out = resampleLanczos3(src, w, h, w * scale, h * scale);

    const direct: number[] = [];
    for (let oy = 0; oy < h * scale; oy += 1) {
      for (let ox = 0; ox < w * scale; ox += 1) {
        const cx = (ox + 0.5) / scale;
        const cy = (oy + 0.5) / scale;
        let sum = 0;
        let weight = 0;
        let wxSum = 0;
        const wx: number[] = [];
        for (let x = 0; x < w; x += 1) wxSum += (wx[x] = lanczos3(x + 0.5 - cx));
        let wySum = 0;
        const wy: number[] = [];
        for (let y = 0; y < h; y += 1) wySum += (wy[y] = lanczos3(y + 0.5 - cy));
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const k = (wx[x] / wxSum) * (wy[y] / wySum);
            sum += k * values[y * w + x];
            weight += k;
          }
        }
        direct.push(sum / weight);
      }
    }
    expect(Math.min(...direct)).toBeGreaterThan(0);
    expect(Math.max(...direct)).toBeLessThan(255);
    expect(maxDifference(channel(out, 0), direct.map((v) => Math.round(v)))).toBeLessThanOrEqual(1);
  });

  it('keeps a flat colour flat, up and down', () => {
    const flat = rgba(Array.from({ length: 6 * 4 }, () => [40, 120, 200, 255] as [number, number, number, number]));
    for (const [ow, oh] of [[24, 16], [3, 2], [7, 5]]) {
      const out = resampleLanczos3(flat, 6, 4, ow, oh);
      expect(new Set(channel(out, 0))).toEqual(new Set([40]));
      expect(new Set(channel(out, 1))).toEqual(new Set([120]));
      expect(new Set(channel(out, 2))).toEqual(new Set([200]));
      expect(new Set(channel(out, 3))).toEqual(new Set([255]));
    }
  });

  it('weights colour by alpha, so a transparent neighbour never tints an edge', () => {
    // Opaque red beside fully transparent green: every pixel that shows any
    // colour must be pure red.
    const src = rgba([
      [255, 0, 0, 255],
      [0, 255, 0, 0],
    ]);
    const out = resampleLanczos3(src, 2, 1, 8, 4);
    let visible = 0;
    for (let i = 0; i < out.length; i += 4) {
      if (out[i + 3] === 0) continue;
      visible += 1;
      expect([out[i], out[i + 1], out[i + 2]]).toEqual([255, 0, 0]);
    }
    expect(visible).toBeGreaterThan(0);
    // ...and the alpha edge itself is resampled, not copied.
    expect(new Set(channel(out, 3)).size).toBeGreaterThan(2);
  });
});
