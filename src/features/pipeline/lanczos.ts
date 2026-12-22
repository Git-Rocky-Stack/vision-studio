/**
 * Lanczos-3 resampling of RGBA pixels: the Upscale step's non-AI choice.
 *
 * The kernel is the windowed sinc L(x) = sinc(x) sinc(x / 3) for |x| < 3, and 0
 * outside. Resampling is separable (a horizontal pass, then a vertical one)
 * and follows Pillow's Image.resize(..., LANCZOS), the backend's own Lanczos:
 * pixel centres map as (x + 0.5) * in / out, the kernel stretches by the
 * downscale factor when shrinking, taps past the image edge are dropped and
 * the rest renormalised, and colour is resampled premultiplied by alpha so a
 * transparent pixel never tints its neighbours. Between the passes values are
 * clamped to 0..255 (as Pillow does) and held at 1/256 of a level.
 *
 * Pure: no DOM, so it runs in the pixel step worker and in tests alike.
 */

const SUPPORT = 3;

/** The Lanczos-3 kernel. */
export function lanczos3(x: number): number {
  if (x === 0) return 1;
  if (x <= -SUPPORT || x >= SUPPORT) return 0;
  const px = Math.PI * x;
  return (SUPPORT * Math.sin(px) * Math.sin(px / SUPPORT)) / (px * px);
}

interface Taps {
  /** First input index each output index reads. */
  start: Int32Array;
  /** How many input indices it reads. */
  count: Int32Array;
  /** Normalised weights, `stride` per output index. */
  weights: Float64Array;
  stride: number;
}

function computeTaps(inSize: number, outSize: number): Taps {
  const scale = inSize / outSize;
  const filterScale = Math.max(1, scale);
  const support = SUPPORT * filterScale;
  const stride = Math.ceil(support) * 2 + 1;
  const start = new Int32Array(outSize);
  const count = new Int32Array(outSize);
  const weights = new Float64Array(outSize * stride);
  for (let out = 0; out < outSize; out += 1) {
    const center = (out + 0.5) * scale;
    const first = Math.max(0, Math.floor(center - support + 0.5));
    const end = Math.min(inSize, Math.floor(center + support + 0.5));
    const n = Math.min(stride, end - first);
    const base = out * stride;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const w = lanczos3((first + i - center + 0.5) / filterScale);
      weights[base + i] = w;
      sum += w;
    }
    if (sum !== 0) {
      for (let i = 0; i < n; i += 1) weights[base + i] /= sum;
    }
    start[out] = first;
    count[out] = n;
  }
  return { start, count, weights, stride };
}

/** A premultiplied value clamped to 0..255, as 8.8 fixed point. */
function toFixed(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 65280;
  return Math.round(value * 256);
}

/**
 * Resample `src` (RGBA, srcWidth x srcHeight) to outWidth x outHeight with a
 * Lanczos-3 filter. Returns new RGBA pixels; `src` is not changed.
 */
export function resampleLanczos3(
  src: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  outWidth: number,
  outHeight: number,
): Uint8ClampedArray {
  for (const size of [srcWidth, srcHeight, outWidth, outHeight]) {
    if (!Number.isInteger(size) || size < 1) throw new Error('Lanczos sizes must be whole numbers of at least 1.');
  }
  if (src.length !== srcWidth * srcHeight * 4) throw new Error('Lanczos source pixels do not match its size.');

  const xTaps = computeTaps(srcWidth, outWidth);
  const yTaps = computeTaps(srcHeight, outHeight);

  // Horizontal pass: each source row, premultiplied, to outWidth columns.
  const mid = new Uint16Array(outWidth * srcHeight * 4);
  const row = new Float32Array(srcWidth * 4);
  for (let y = 0; y < srcHeight; y += 1) {
    const srcRow = y * srcWidth * 4;
    for (let x = 0; x < srcWidth * 4; x += 4) {
      const alpha = src[srcRow + x + 3];
      const k = alpha / 255;
      row[x] = src[srcRow + x] * k;
      row[x + 1] = src[srcRow + x + 1] * k;
      row[x + 2] = src[srcRow + x + 2] * k;
      row[x + 3] = alpha;
    }
    const midRow = y * outWidth * 4;
    for (let ox = 0; ox < outWidth; ox += 1) {
      const first = xTaps.start[ox];
      const n = xTaps.count[ox];
      const base = ox * xTaps.stride;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let t = 0; t < n; t += 1) {
        const w = xTaps.weights[base + t];
        const j = (first + t) * 4;
        r += w * row[j];
        g += w * row[j + 1];
        b += w * row[j + 2];
        a += w * row[j + 3];
      }
      const o = midRow + ox * 4;
      mid[o] = toFixed(r);
      mid[o + 1] = toFixed(g);
      mid[o + 2] = toFixed(b);
      mid[o + 3] = toFixed(a);
    }
  }

  // Vertical pass: weighted sums of whole intermediate rows, then back to
  // straight (unpremultiplied) colour.
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const rowLength = outWidth * 4;
  const acc = new Float64Array(rowLength);
  for (let oy = 0; oy < outHeight; oy += 1) {
    acc.fill(0);
    const first = yTaps.start[oy];
    const n = yTaps.count[oy];
    const base = oy * yTaps.stride;
    for (let t = 0; t < n; t += 1) {
      const w = yTaps.weights[base + t] / 256;
      const midRow = (first + t) * rowLength;
      for (let k = 0; k < rowLength; k += 1) acc[k] += w * mid[midRow + k];
    }
    const outRow = oy * rowLength;
    for (let k = 0; k < rowLength; k += 4) {
      const alpha = Math.min(255, Math.max(0, acc[k + 3]));
      const o = outRow + k;
      if (Math.round(alpha) === 0) {
        // Uint8ClampedArray is zero-filled: a transparent pixel stays 0, 0, 0, 0.
        continue;
      }
      const unpremultiply = 255 / alpha;
      out[o] = Math.min(255, Math.max(0, acc[k])) * unpremultiply;
      out[o + 1] = Math.min(255, Math.max(0, acc[k + 1])) * unpremultiply;
      out[o + 2] = Math.min(255, Math.max(0, acc[k + 2])) * unpremultiply;
      out[o + 3] = alpha;
    }
  }
  return out;
}
