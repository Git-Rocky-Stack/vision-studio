import { handlePixelJob, offscreenCanvasIo, type PixelJobMessage } from './pixelStepWorkerCore';

/**
 * The pixel step worker: a same-origin module worker started by
 * pixelStepEngine.ts, one job per worker. It draws the posted ImageBitmap on
 * an OffscreenCanvas, runs the step's pixel math, encodes the PNG and posts
 * the data URL back, so a large image never stalls the interface. The
 * renderer terminates it when the job ends or the run is cancelled.
 */
self.onmessage = (event: MessageEvent<PixelJobMessage>) => {
  void handlePixelJob(event.data, offscreenCanvasIo).then((reply) => self.postMessage(reply));
};
