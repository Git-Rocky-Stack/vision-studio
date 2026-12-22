import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { PipelineStep } from '@/types/pipeline';
import {
  applyPixelStep,
  cropResizeFrame,
  createPixelStepRunner,
  type PixelStepIo,
} from './pixelSteps';

/** A width x height RGBA image filled by `fill(x, y)` -> [r, g, b]. */
function image(width: number, height: number, fill: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fill(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return data;
}

function channel(data: Uint8ClampedArray, c: number) {
  return Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + c]);
}

function mean(values: number[]) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Mean absolute difference between horizontal neighbours: high for noise, low for smooth. */
function roughness(data: Uint8ClampedArray, width: number, height: number) {
  let total = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 1; x < width; x += 1) {
      total += Math.abs(data[(y * width + x) * 4] - data[(y * width + x - 1) * 4]);
    }
  }
  return total / (height * (width - 1));
}

function step(type: PipelineStep['type'], params: Record<string, unknown>): PipelineStep {
  return { id: 's', type, label: type, params, enabled: true };
}

describe('applyPixelStep', () => {
  it('color-correct brightens, desaturates and warms like the Edit Adjust sliders', () => {
    const grey = () => image(2, 2, () => [100, 100, 100]);

    const brighter = grey();
    applyPixelStep(step('color-correct', { brightness: 50 }), brighter, 2, 2);
    expect(brighter[0]).toBe(150);

    const colour = image(1, 1, () => [200, 40, 40]);
    applyPixelStep(step('color-correct', { saturation: -100 }), colour, 1, 1);
    expect(Math.abs(colour[0] - colour[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(colour[1] - colour[2])).toBeLessThanOrEqual(1);

    const warm = grey();
    applyPixelStep(step('color-correct', { temperature: 100 }), warm, 2, 2);
    expect(warm[0]).toBeGreaterThan(100);
    expect(warm[2]).toBeLessThan(100);
  });

  it('color-correct with every value at zero leaves the pixels alone', () => {
    const pixels = image(3, 3, (x, y) => [x * 40, y * 40, 90]);
    const before = new Uint8ClampedArray(pixels);
    applyPixelStep(step('color-correct', {}), pixels, 3, 3);
    expect(pixels).toEqual(before);
  });

  it('denoise smooths a noisy image, more at higher strength', () => {
    const noisy = () => image(16, 16, (x, y) => ((x + y) % 2 === 0 ? [200, 200, 200] : [40, 40, 40]));
    const original = roughness(noisy(), 16, 16);

    const light = noisy();
    applyPixelStep(step('denoise', { strength: 0.2 }), light, 16, 16);
    const strong = noisy();
    applyPixelStep(step('denoise', { strength: 1 }), strong, 16, 16);

    expect(roughness(light, 16, 16)).toBeLessThan(original);
    expect(roughness(strong, 16, 16)).toBeLessThan(roughness(light, 16, 16));
  });

  it('sharpen raises edge contrast, and the radius changes the result', () => {
    const edge = () => image(12, 1, (x) => (x < 6 ? [80, 80, 80] : [160, 160, 160]));

    const sharpened = edge();
    applyPixelStep(step('sharpen', { amount: 1, radius: 1 }), sharpened, 12, 1);
    expect(sharpened[5 * 4]).toBeLessThan(80);
    expect(sharpened[6 * 4]).toBeGreaterThan(160);

    const wide = edge();
    applyPixelStep(step('sharpen', { amount: 1, radius: 3 }), wide, 12, 1);
    expect(channel(wide, 0)).not.toEqual(channel(sharpened, 0));
  });

  it('blur spreads a bright point, box and gaussian differently, and radius 0 does nothing', () => {
    const point = () => image(9, 9, (x, y) => (x === 4 && y === 4 ? [255, 255, 255] : [0, 0, 0]));

    const box = point();
    applyPixelStep(step('blur', { blurType: 'box', radius: 2 }), box, 9, 9);
    expect(box[(4 * 9 + 4) * 4]).toBeLessThan(255);
    expect(box[(4 * 9 + 5) * 4]).toBeGreaterThan(0);

    const gaussian = point();
    applyPixelStep(step('blur', { blurType: 'gaussian', radius: 2 }), gaussian, 9, 9);
    expect(channel(gaussian, 0)).not.toEqual(channel(box, 0));

    const none = point();
    applyPixelStep(step('blur', { blurType: 'gaussian', radius: 0 }), none, 9, 9);
    expect(none).toEqual(point());
  });

  it('keeps mean brightness through a blur', () => {
    const pixels = image(10, 10, (x, y) => [(x * 25) % 256, (y * 25) % 256, 128]);
    const before = mean(channel(pixels, 0));
    applyPixelStep(step('blur', { blurType: 'box', radius: 1 }), pixels, 10, 10);
    expect(Math.abs(mean(channel(pixels, 0)) - before)).toBeLessThan(3);
  });
});

describe('built-in pixel pipelines', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  it('HDR Enhance visibly lifts saturation and contrast', () => {
    const hdr = useAppStore.getState().pipelines.find((p) => p.name === 'HDR Enhance')!;
    const colour = hdr.steps.find((s) => s.type === 'color-correct')!;
    // A muted red on a mid grey: saturation pushes the red away from grey,
    // contrast pushes the two apart.
    const pixels = image(2, 1, (x) => (x === 0 ? [160, 110, 110] : [60, 60, 60]));
    applyPixelStep(colour, pixels, 2, 1);

    expect(pixels[0] - pixels[1]).toBeGreaterThanOrEqual(60); // was 50 apart
    expect(pixels[4]).toBeLessThanOrEqual(55); // the dark grey (60) got darker
  });
});

describe('cropResizeFrame', () => {
  it('fills the target size and crops the overflow at the anchor', () => {
    // 2000 x 1000 into 500 x 500: scale to 1000 x 500 tall, crop 1000 wide to 500.
    expect(cropResizeFrame(2000, 1000, { width: 500, height: 500, anchor: 'center' })).toEqual({
      sx: 500, sy: 0, sw: 1000, sh: 1000, width: 500, height: 500,
    });
    expect(cropResizeFrame(2000, 1000, { width: 500, height: 500, anchor: 'top-left' })).toMatchObject({ sx: 0, sy: 0 });
    expect(cropResizeFrame(2000, 1000, { width: 500, height: 500, anchor: 'bottom-right' })).toMatchObject({ sx: 1000, sy: 0 });
    expect(cropResizeFrame(1000, 2000, { width: 500, height: 500, anchor: 'bottom-left' })).toMatchObject({ sx: 0, sy: 1000 });
  });

  it('uses the settings defaults and clamps the size to the settings range', () => {
    expect(cropResizeFrame(1024, 1024, {})).toEqual({ sx: 0, sy: 0, sw: 1024, sh: 1024, width: 1024, height: 1024 });
    expect(cropResizeFrame(100, 100, { width: 10, height: 99999 })).toMatchObject({ width: 64, height: 4096 });
  });
});

describe('createPixelStepRunner', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  function fakeIo(width = 4, height = 4) {
    const io: PixelStepIo = {
      readPixels: vi.fn(async (_src: string, frame?: (w: number, h: number) => { width: number; height: number }) => {
        const size = frame ? frame(width, height) : { width, height };
        return {
          pixels: image(size.width, size.height, () => [100, 100, 100]),
          width: size.width,
          height: size.height,
        };
      }),
      encodePng: vi.fn(() => 'data:image/png;base64,AAAA'),
    };
    return io;
  }

  it('reads the source, applies the step, saves the result and lands it on the Edit canvas', async () => {
    const io = fakeIo();
    const saveDataUrl = vi.fn(async () => ({
      success: true,
      file: {
        originalPath: 'C:/assets/out.png',
        importedPath: 'C:/assets/src-color-correct.png',
        name: 'src-color-correct.png',
        type: 'image' as const,
        importedAt: '2026-12-21T00:00:00.000Z',
      },
    }));
    const run = createPixelStepRunner({ io, assetsApi: { saveDataUrl }, store: useAppStore });

    const result = await run(step('color-correct', { brightness: 50 }), 'C:/assets/src.png', new AbortController().signal);

    expect(result).toEqual({ ok: true });
    expect(io.readPixels).toHaveBeenCalledWith('file:///C:/assets/src.png', undefined);
    const [pixels] = (io.encodePng as ReturnType<typeof vi.fn>).mock.calls[0] as [Uint8ClampedArray];
    expect(pixels[0]).toBe(150);
    expect(saveDataUrl).toHaveBeenCalledWith(
      expect.objectContaining({ fileName: expect.stringMatching(/^src-color-correct-\d+\.png$/) }),
    );
    expect(useAppStore.getState().currentImageAssetPath).toBe('C:/assets/src-color-correct.png');
  });

  it('reads crop/resize sources through the crop frame', async () => {
    const io = fakeIo(200, 100);
    const saveDataUrl = vi.fn(async () => ({
      success: true,
      file: {
        originalPath: 'x',
        importedPath: 'C:/assets/c.png',
        name: 'c.png',
        type: 'image' as const,
        importedAt: '2026-12-21T00:00:00.000Z',
      },
    }));
    const run = createPixelStepRunner({ io, assetsApi: { saveDataUrl }, store: useAppStore });

    await run(step('crop-resize', { width: 64, height: 64 }), 'C:/assets/src.png', new AbortController().signal);

    expect(io.encodePng).toHaveBeenCalledWith(expect.any(Uint8ClampedArray), 64, 64);
  });

  it('fails with an honest message when the image cannot be saved', async () => {
    const run = createPixelStepRunner({
      io: fakeIo(),
      assetsApi: { saveDataUrl: vi.fn(async () => ({ success: false, error: 'disk full' })) },
      store: useAppStore,
    });

    const result = await run(step('blur', { radius: 2 }), 'C:/assets/src.png', new AbortController().signal);

    expect(result).toEqual({ ok: false, error: 'blur could not save its result: disk full' });
    expect(useAppStore.getState().currentImageAssetPath).toBeNull();
  });

  it('fails with an honest message when pixels cannot be read', async () => {
    const io = fakeIo();
    io.readPixels = vi.fn(async () => {
      throw new Error('its pixels could not be read');
    });
    const run = createPixelStepRunner({ io, assetsApi: { saveDataUrl: vi.fn() }, store: useAppStore });

    const result = await run(step('denoise', {}), 'C:/assets/src.png', new AbortController().signal);

    expect(result).toEqual({ ok: false, error: 'denoise could not read the image: its pixels could not be read' });
  });

  it('does nothing once the run is cancelled', async () => {
    const io = fakeIo();
    const saveDataUrl = vi.fn();
    const run = createPixelStepRunner({ io, assetsApi: { saveDataUrl }, store: useAppStore });
    const controller = new AbortController();
    controller.abort();

    expect(await run(step('sharpen', {}), 'C:/assets/src.png', controller.signal)).toEqual({ ok: false });
    expect(io.readPixels).not.toHaveBeenCalled();
    expect(saveDataUrl).not.toHaveBeenCalled();
  });
});
