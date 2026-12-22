import { loadEditableImage } from '@/features/edit/pixelAccess';
import { BLEND_PIXELS_UNREADABLE, canvasPixelIo } from '@/features/edit/regionBlendRunner';
import { cropResizeFrame, runPixelStep, type PixelFrame, type PixelStepSpec } from './pixelMath';
import type { BitmapLike, PixelJobMessage, PixelJobReply, PixelStepStage } from './pixelStepWorkerCore';

export type { BitmapLike } from './pixelStepWorkerCore';

/**
 * Where a pixel step's pixels are read, processed and encoded.
 *
 * In the app that is a module worker (pixelStep.worker.ts): the renderer loads
 * the image (with the Edit canvas's pixel-access checks), hands the worker an
 * ImageBitmap, and gets a PNG data URL back, so decoding, the pixel math and
 * PNG encoding all stay off the interface thread. Cancelling a run terminates
 * the worker. Where there is no Worker, OffscreenCanvas or createImageBitmap
 * (tests under jsdom), or the worker cannot start, the same pixel math
 * (pixelMath.ts) runs on this thread through a canvas instead.
 */

export interface PixelStepOutput {
  dataUrl: string;
  width: number;
  height: number;
}

/** A failure at one stage of a pixel step: reading the image, the step itself, or encoding the PNG. */
export class PixelStepError extends Error {
  readonly stage: PixelStepStage;

  constructor(stage: PixelStepStage, message: string) {
    super(message);
    this.name = 'PixelStepError';
    this.stage = stage;
  }
}

export interface PixelStepEngine {
  /** The step's PNG, or null when the run was cancelled. Throws PixelStepError. */
  run: (step: PixelStepSpec, src: string, signal: AbortSignal) => Promise<PixelStepOutput | null>;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

// ---------------------------------------------------------------------------
// Main thread
// ---------------------------------------------------------------------------

export interface PixelStepIo {
  /** RGBA pixels of `src`; `frame` picks the source rectangle and output size (default: all of it, unscaled). */
  readPixels: (
    src: string,
    frame?: (naturalWidth: number, naturalHeight: number) => PixelFrame,
  ) => Promise<{ pixels: Uint8ClampedArray; width: number; height: number }>;
  /** RGBA pixels to a PNG data URL. */
  encodePng: (pixels: Uint8ClampedArray, width: number, height: number) => string;
}

export const canvasPixelStepIo: PixelStepIo = {
  async readPixels(src, frame) {
    const { image, pixelAccess } = await loadEditableImage(src);
    if (!pixelAccess) throw new Error(BLEND_PIXELS_UNREADABLE);
    const naturalWidth = image.naturalWidth;
    const naturalHeight = image.naturalHeight;
    const f = frame
      ? frame(naturalWidth, naturalHeight)
      : { sx: 0, sy: 0, sw: naturalWidth, sh: naturalHeight, width: naturalWidth, height: naturalHeight };
    const canvas = document.createElement('canvas');
    canvas.width = f.width;
    canvas.height = f.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('a 2D canvas is not available');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, f.sx, f.sy, f.sw, f.sh, 0, 0, f.width, f.height);
    return { pixels: context.getImageData(0, 0, f.width, f.height).data, width: f.width, height: f.height };
  },
  encodePng: canvasPixelIo.encodePng,
};

/** Read, run and encode on this thread (the fallback, and the path tests drive). */
export function createMainThreadPixelEngine(io: PixelStepIo = canvasPixelStepIo): PixelStepEngine {
  return {
    async run(step, src, signal) {
      let read: Awaited<ReturnType<PixelStepIo['readPixels']>>;
      try {
        read = await io.readPixels(
          src,
          step.type === 'crop-resize' ? (w, h) => cropResizeFrame(w, h, step.params) : undefined,
        );
      } catch (error) {
        throw new PixelStepError('read', messageOf(error, 'the read failed'));
      }
      if (signal.aborted) return null;

      let out;
      try {
        out = runPixelStep(step, { pixels: read.pixels, width: read.width, height: read.height });
      } catch (error) {
        throw new PixelStepError('process', messageOf(error, 'the step failed'));
      }
      if (signal.aborted) return null;

      try {
        return { dataUrl: io.encodePng(out.pixels, out.width, out.height), width: out.width, height: out.height };
      } catch (error) {
        throw new PixelStepError('encode', messageOf(error, 'the PNG could not be encoded'));
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

/** The parts of a Worker the engine uses. */
export interface PixelWorkerLike {
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onmessageerror: ((event: unknown) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
  terminate: () => void;
}

function createPixelStepWorker(): PixelWorkerLike {
  // A same-origin module worker: Vite emits it as its own file, and the
  // renderer CSP's script-src 'self' (the worker-src fallback) allows it.
  return new Worker(new URL('./pixelStep.worker.ts', import.meta.url), {
    type: 'module',
    name: 'pixel-step',
  }) as unknown as PixelWorkerLike;
}

/** The image as an ImageBitmap, through the Edit canvas's pixel-access checks. */
async function loadImageBitmap(src: string): Promise<BitmapLike> {
  const { image, pixelAccess } = await loadEditableImage(src);
  if (!pixelAccess) throw new Error(BLEND_PIXELS_UNREADABLE);
  // EXIF orientation applied, as drawing the <img> on a canvas does.
  return createImageBitmap(image, { imageOrientation: 'from-image' });
}

export interface WorkerPixelEngineOptions {
  createWorker?: () => PixelWorkerLike;
  loadBitmap?: (src: string) => Promise<BitmapLike>;
  /** Runs the step when the worker cannot start. */
  fallback?: PixelStepEngine;
}

class WorkerUnavailable extends Error {}

export function createWorkerPixelEngine({
  createWorker = createPixelStepWorker,
  loadBitmap = loadImageBitmap,
  fallback = createMainThreadPixelEngine(),
}: WorkerPixelEngineOptions = {}): PixelStepEngine {
  // Once the worker fails to start, every later step runs on the fallback.
  let workerUnavailable = false;

  return {
    async run(step, src, signal) {
      if (workerUnavailable) return fallback.run(step, src, signal);

      let bitmap: BitmapLike;
      try {
        bitmap = await loadBitmap(src);
      } catch (error) {
        throw new PixelStepError('read', messageOf(error, 'the image could not be loaded'));
      }
      if (signal.aborted) {
        bitmap.close();
        return null;
      }

      let worker: PixelWorkerLike;
      try {
        worker = createWorker();
      } catch {
        bitmap.close();
        workerUnavailable = true;
        return fallback.run(step, src, signal);
      }

      let reply: PixelJobReply | null;
      try {
        reply = await new Promise<PixelJobReply | null>((resolve, reject) => {
          const onAbort = () => resolve(null);
          signal.addEventListener('abort', onAbort, { once: true });
          worker.onmessage = (event) => {
            signal.removeEventListener('abort', onAbort);
            resolve(event.data as PixelJobReply);
          };
          // The worker core answers every job, failures included, so an error
          // event means the worker itself did not run (its script failed to load).
          worker.onerror = worker.onmessageerror = (event) => {
            (event as { preventDefault?: () => void } | null)?.preventDefault?.();
            signal.removeEventListener('abort', onAbort);
            reject(new WorkerUnavailable());
          };
          const job: PixelJobMessage = { step: { type: step.type, params: step.params }, bitmap };
          worker.postMessage(job, [bitmap as unknown as Transferable]);
        });
      } catch (error) {
        if (!(error instanceof WorkerUnavailable)) throw error;
        workerUnavailable = true;
        return signal.aborted ? null : fallback.run(step, src, signal);
      } finally {
        // Ends the job, and on cancel stops it mid-step.
        worker.terminate();
      }

      if (!reply || signal.aborted) return null;
      if (!reply.ok) throw new PixelStepError(reply.stage, reply.error);
      return { dataUrl: reply.dataUrl, width: reply.width, height: reply.height };
    },
  };
}

// ---------------------------------------------------------------------------
// Choice
// ---------------------------------------------------------------------------

export interface PixelEngineScope {
  Worker?: unknown;
  OffscreenCanvas?: unknown;
  createImageBitmap?: unknown;
}

/** True where a pixel step can run in a worker: Worker, OffscreenCanvas and createImageBitmap all exist. */
export function workerPixelStepsSupported(scope: PixelEngineScope = globalThis as PixelEngineScope): boolean {
  return (
    typeof scope.Worker === 'function' &&
    typeof scope.OffscreenCanvas === 'function' &&
    typeof scope.createImageBitmap === 'function'
  );
}

/** The worker engine where supported (with this thread as its fallback), else this thread. */
export function createDefaultPixelEngine({
  io = canvasPixelStepIo,
  supported = workerPixelStepsSupported(),
}: { io?: PixelStepIo; supported?: boolean } = {}): PixelStepEngine {
  const mainThread = createMainThreadPixelEngine(io);
  return supported ? createWorkerPixelEngine({ fallback: mainThread }) : mainThread;
}
