import {
  fullFrame,
  pixelStepFrame,
  runPixelStep,
  type PixelFrame,
  type PixelImage,
  type PixelStepSpec,
} from './pixelMath';

/**
 * What the pixel step worker (pixelStep.worker.ts) does with one job, kept out
 * of the worker entry so tests can run it: draw the posted bitmap through the
 * step's frame, run the step's pixel math, encode a PNG. Every failure comes
 * back as a reply naming the stage, never as an uncaught worker error.
 */

/** The parts of an ImageBitmap the job uses. */
export interface BitmapLike {
  readonly width: number;
  readonly height: number;
  close(): void;
}

export interface PixelJobMessage {
  step: PixelStepSpec;
  /** Transferred to the worker; closed once drawn. */
  bitmap: BitmapLike;
}

export type PixelStepStage = 'read' | 'process' | 'encode';

export type PixelJobReply =
  | { ok: true; dataUrl: string; width: number; height: number }
  | { ok: false; stage: PixelStepStage; error: string };

export interface WorkerCanvasIo {
  /** RGBA pixels of the bitmap drawn through `frame`. */
  decode: (bitmap: BitmapLike, frame: PixelFrame) => PixelImage;
  /** RGBA pixels to a PNG data URL. */
  encode: (image: PixelImage) => Promise<string>;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function handlePixelJob({ step, bitmap }: PixelJobMessage, io: WorkerCanvasIo): Promise<PixelJobReply> {
  let image: PixelImage;
  try {
    image = io.decode(bitmap, pixelStepFrame(step, bitmap.width, bitmap.height) ?? fullFrame(bitmap.width, bitmap.height));
  } catch (error) {
    return { ok: false, stage: 'read', error: messageOf(error, 'the image could not be decoded') };
  } finally {
    bitmap.close();
  }

  try {
    image = runPixelStep(step, image);
  } catch (error) {
    return { ok: false, stage: 'process', error: messageOf(error, 'the step failed') };
  }

  try {
    const dataUrl = await io.encode(image);
    return { ok: true, dataUrl, width: image.width, height: image.height };
  } catch (error) {
    return { ok: false, stage: 'encode', error: messageOf(error, 'the PNG could not be encoded') };
  }
}

function context2d(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (!context) throw new Error('a 2D canvas is not available');
  return context;
}

type FileReaderSyncCtor = new () => { readAsDataURL: (blob: Blob) => string };

async function blobToDataUrl(blob: Blob): Promise<string> {
  // FileReaderSync exists only in workers, which is where this runs.
  const Sync = (globalThis as { FileReaderSync?: FileReaderSyncCtor }).FileReaderSync;
  if (Sync) return new Sync().readAsDataURL(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}

/**
 * The worker's canvas: an OffscreenCanvas, drawn with the same high-quality
 * smoothing the main-thread canvas uses (pixelStepEngine.ts canvasPixelStepIo),
 * so both paths read and write the same pixels.
 */
export const offscreenCanvasIo: WorkerCanvasIo = {
  decode(bitmap, frame) {
    const context = context2d(frame.width, frame.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap as ImageBitmap, frame.sx, frame.sy, frame.sw, frame.sh, 0, 0, frame.width, frame.height);
    return {
      pixels: context.getImageData(0, 0, frame.width, frame.height).data,
      width: frame.width,
      height: frame.height,
    };
  },
  async encode(image) {
    const context = context2d(image.width, image.height);
    context.putImageData(new ImageData(image.pixels as Uint8ClampedArray<ArrayBuffer>, image.width, image.height), 0, 0);
    return blobToDataUrl(await context.canvas.convertToBlob({ type: 'image/png' }));
  },
};
