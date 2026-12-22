import { describe, expect, it, vi, type Mock } from 'vitest';

import { BLEND_PIXELS_UNREADABLE } from '@/features/edit/regionBlendRunner';
import { cropResizeFrame, type PixelFrame, type PixelImage, type PixelStepSpec } from './pixelMath';
import {
  createDefaultPixelEngine,
  createMainThreadPixelEngine,
  createWorkerPixelEngine,
  PixelStepError,
  workerPixelStepsSupported,
  type BitmapLike,
  type PixelStepEngine,
  type PixelWorkerLike,
} from './pixelStepEngine';
import { handlePixelJob, type PixelJobMessage, type WorkerCanvasIo } from './pixelStepWorkerCore';

function grey(width: number, height: number, value = 100): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([value, value, value, 255], i);
  return data;
}

function bitmap(width: number, height: number): BitmapLike & { close: Mock<() => void> } {
  return { width, height, close: vi.fn<() => void>() };
}

/** Canvas io for the worker core: decodes to grey, encodes to a readable fake data URL. */
function fakeCanvasIo() {
  const encoded: PixelImage[] = [];
  const io: WorkerCanvasIo & { decode: ReturnType<typeof vi.fn> } = {
    decode: vi.fn((_bitmap: BitmapLike, frame: PixelFrame) => ({
      pixels: grey(frame.width, frame.height),
      width: frame.width,
      height: frame.height,
    })),
    encode: async (image: PixelImage) => {
      encoded.push(image);
      return `data:image/png;base64,${image.width}x${image.height}`;
    },
  };
  return { io, encoded };
}

/**
 * A stand-in for the module worker: it runs the real worker core on each
 * posted job, in this thread, and replies unless it was terminated.
 */
class FakeWorker implements PixelWorkerLike {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessageerror: ((event: unknown) => void) | null = null;
  terminated = false;
  posted: { message: PixelJobMessage; transfer: unknown[] }[] = [];

  constructor(private readonly io: WorkerCanvasIo | null) {}

  postMessage(message: unknown, transfer: Transferable[]) {
    this.posted.push({ message: message as PixelJobMessage, transfer });
    if (!this.io) return; // a worker that never answers
    void handlePixelJob(message as PixelJobMessage, this.io).then((reply) => {
      if (!this.terminated) this.onmessage?.({ data: reply });
    });
  }

  terminate() {
    this.terminated = true;
  }
}

function step(type: PixelStepSpec['type'], params: Record<string, unknown> = {}): PixelStepSpec {
  return { type, params };
}

const live = () => new AbortController().signal;

describe('worker pixel engine', () => {
  function setup({ answer = true }: { answer?: boolean } = {}) {
    const { io, encoded } = fakeCanvasIo();
    const workers: FakeWorker[] = [];
    const bitmaps: ReturnType<typeof bitmap>[] = [];
    const fallback: PixelStepEngine = { run: vi.fn(async () => ({ dataUrl: 'data:fallback', width: 1, height: 1 })) };
    const engine = createWorkerPixelEngine({
      createWorker: () => {
        const worker = new FakeWorker(answer ? io : null);
        workers.push(worker);
        return worker;
      },
      loadBitmap: vi.fn(async () => {
        const b = bitmap(4, 2);
        bitmaps.push(b);
        return b;
      }),
      fallback,
    });
    return { engine, io, encoded, workers, bitmaps, fallback };
  }

  it('runs the step in a worker, handing it the decoded bitmap, and returns its PNG', async () => {
    const { engine, encoded, workers, bitmaps } = setup();

    const out = await engine.run(step('color-correct', { brightness: 50 }), 'file:///C:/a.png', live());

    expect(out).toEqual({ dataUrl: 'data:image/png;base64,4x2', width: 4, height: 2 });
    expect(encoded[0].pixels[0]).toBe(150); // grey 100 brightened by 50, in the worker core
    expect(workers).toHaveLength(1);
    expect(workers[0].posted[0].message.step).toEqual(step('color-correct', { brightness: 50 }));
    expect(workers[0].posted[0].transfer).toEqual([bitmaps[0]]);
    expect(bitmaps[0].close).toHaveBeenCalled();
    expect(workers[0].terminated).toBe(true);
  });

  it('reads a crop/resize through its crop frame inside the worker', async () => {
    const { engine, io } = setup();
    const params = { width: 64, height: 64, anchor: 'top-left' };

    const out = await engine.run(step('crop-resize', params), 'file:///C:/a.png', live());

    expect(io.decode).toHaveBeenCalledWith(expect.anything(), cropResizeFrame(4, 2, params));
    expect(out).toMatchObject({ width: 64, height: 64 });
  });

  it('runs a Lanczos upscale in the worker at the scaled size', async () => {
    const { engine } = setup();
    const out = await engine.run(step('upscale', { model: 'lanczos', scale: 4 }), 'file:///C:/a.png', live());
    expect(out).toMatchObject({ width: 16, height: 8 });
  });

  it('reports a processing refusal from the worker as the step error', async () => {
    const { engine } = setup();
    const run = engine.run(step('upscale', { model: 'general', scale: 2 }), 'file:///C:/a.png', live());
    await expect(run).rejects.toBeInstanceOf(PixelStepError);
    await expect(run).rejects.toMatchObject({ stage: 'process', message: expect.stringMatching(/Real-ESRGAN/) });
  });

  it('cancelling stops the worker and discards its job', async () => {
    const { engine, workers } = setup({ answer: false });
    const controller = new AbortController();

    const running = engine.run(step('blur', { radius: 3 }), 'file:///C:/a.png', controller.signal);
    await vi.waitFor(() => expect(workers).toHaveLength(1));
    controller.abort();

    await expect(running).resolves.toBeNull();
    expect(workers[0].terminated).toBe(true);
  });

  it('never starts a worker for a run cancelled while the image loads', async () => {
    const { engine, workers, bitmaps } = setup();
    const controller = new AbortController();
    const running = engine.run(step('blur'), 'file:///C:/a.png', controller.signal);
    controller.abort();

    await expect(running).resolves.toBeNull();
    expect(workers).toHaveLength(0);
    expect(bitmaps[0].close).toHaveBeenCalled();
  });

  it('says the image could not be read when its pixels are not readable', async () => {
    const createWorker = vi.fn(() => new FakeWorker(null));
    const fallback: PixelStepEngine = { run: vi.fn() };
    const engine = createWorkerPixelEngine({
      createWorker,
      loadBitmap: async () => {
        throw new Error(BLEND_PIXELS_UNREADABLE);
      },
      fallback,
    });

    await expect(engine.run(step('blur'), 'file:///C:/a.png', live())).rejects.toMatchObject({
      stage: 'read',
      message: BLEND_PIXELS_UNREADABLE,
    });
    expect(createWorker).not.toHaveBeenCalled();
    expect(fallback.run).not.toHaveBeenCalled();
  });

  it('runs on the main thread when the worker cannot be created, and keeps doing so', async () => {
    const fallback: PixelStepEngine = { run: vi.fn(async () => ({ dataUrl: 'data:fallback', width: 4, height: 2 })) };
    const createWorker = vi.fn(() => {
      throw new Error('Workers are not allowed here');
    });
    const loadBitmap = vi.fn(async () => bitmap(4, 2));
    const engine = createWorkerPixelEngine({ createWorker, loadBitmap, fallback });
    const signal = live();

    await expect(engine.run(step('blur'), 'file:///C:/a.png', signal)).resolves.toMatchObject({ dataUrl: 'data:fallback' });
    await engine.run(step('sharpen'), 'file:///C:/b.png', signal);

    expect(fallback.run).toHaveBeenNthCalledWith(1, step('blur'), 'file:///C:/a.png', signal);
    expect(fallback.run).toHaveBeenNthCalledWith(2, step('sharpen'), 'file:///C:/b.png', signal);
    expect(createWorker).toHaveBeenCalledTimes(1);
  });

  it('runs on the main thread when the worker script fails to load', async () => {
    const fallback: PixelStepEngine = { run: vi.fn(async () => ({ dataUrl: 'data:fallback', width: 4, height: 2 })) };
    let worker: FakeWorker | null = null;
    const engine = createWorkerPixelEngine({
      createWorker: () => {
        worker = new FakeWorker(null);
        return worker;
      },
      loadBitmap: async () => bitmap(4, 2),
      fallback,
    });

    const running = engine.run(step('denoise'), 'file:///C:/a.png', live());
    await vi.waitFor(() => expect(worker).not.toBeNull());
    worker!.onerror?.({ message: 'Failed to load module script' });

    await expect(running).resolves.toMatchObject({ dataUrl: 'data:fallback' });
    expect(worker!.terminated).toBe(true);
  });
});

describe('worker core', () => {
  it('closes the bitmap once decoded and names the stage that failed', async () => {
    const { io } = fakeCanvasIo();
    const b = bitmap(2, 2);
    const ok = await handlePixelJob({ step: step('sharpen'), bitmap: b }, io);
    expect(ok).toMatchObject({ ok: true, width: 2, height: 2 });
    expect(b.close).toHaveBeenCalled();

    const unreadable = await handlePixelJob(
      { step: step('blur'), bitmap: bitmap(2, 2) },
      { ...io, decode: () => { throw new Error('the canvas is tainted'); } },
    );
    expect(unreadable).toEqual({ ok: false, stage: 'read', error: 'the canvas is tainted' });

    const unencodable = await handlePixelJob(
      { step: step('blur'), bitmap: bitmap(2, 2) },
      { ...io, encode: async () => { throw new Error('out of memory'); } },
    );
    expect(unencodable).toEqual({ ok: false, stage: 'encode', error: 'out of memory' });
  });
});

describe('main-thread pixel engine', () => {
  it('reads, runs and encodes on this thread through its io', async () => {
    const io = {
      readPixels: vi.fn(async () => ({ pixels: grey(3, 1), width: 3, height: 1 })),
      encodePng: vi.fn(() => 'data:image/png;base64,main'),
    };
    const engine = createMainThreadPixelEngine(io);

    const out = await engine.run(step('upscale', { model: 'lanczos', scale: 2 }), 'file:///C:/a.png', live());

    expect(out).toEqual({ dataUrl: 'data:image/png;base64,main', width: 6, height: 2 });
    expect(io.encodePng).toHaveBeenCalledWith(expect.any(Uint8ClampedArray), 6, 2);
  });

  it('discards the result of a run cancelled while it read', async () => {
    const controller = new AbortController();
    const io = {
      readPixels: vi.fn(async () => {
        controller.abort();
        return { pixels: grey(1, 1), width: 1, height: 1 };
      }),
      encodePng: vi.fn(),
    };
    await expect(createMainThreadPixelEngine(io).run(step('blur'), 'x', controller.signal)).resolves.toBeNull();
    expect(io.encodePng).not.toHaveBeenCalled();
  });
});

describe('engine choice', () => {
  it('needs Worker, OffscreenCanvas and createImageBitmap for the worker', () => {
    const all = { Worker: class {}, OffscreenCanvas: class {}, createImageBitmap: () => undefined };
    expect(workerPixelStepsSupported(all)).toBe(true);
    expect(workerPixelStepsSupported({ ...all, OffscreenCanvas: undefined })).toBe(false);
    expect(workerPixelStepsSupported({ ...all, Worker: undefined })).toBe(false);
    expect(workerPixelStepsSupported({ ...all, createImageBitmap: undefined })).toBe(false);
  });

  it('runs on the main thread under jsdom, where there is no OffscreenCanvas', async () => {
    expect(workerPixelStepsSupported()).toBe(false);
    const io = {
      readPixels: vi.fn(async () => ({ pixels: grey(1, 1), width: 1, height: 1 })),
      encodePng: vi.fn(() => 'data:image/png;base64,x'),
    };
    const engine = createDefaultPixelEngine({ io });
    await expect(engine.run(step('blur'), 'x', live())).resolves.toMatchObject({ dataUrl: 'data:image/png;base64,x' });
    expect(io.readPixels).toHaveBeenCalled();
  });
});
