import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';

import { landEditResult, takeEditSource } from './editSource';
import { registerEditFlattener } from './exportEdit';

const saveDataUrl = vi.fn(async ({ fileName }: { fileName: string }) => ({
  success: true,
  file: {
    originalPath: fileName,
    importedPath: 'C:\\assets\\photo-edit-1.png',
    name: 'photo-edit-1.png',
    type: 'image' as const,
    importedAt: '2026-12-28T00:00:00.000Z',
  },
}));
const store = useAppStore;
const strokes = () => store.getState().editStrokes.length;
const draw = (id: string) =>
  store.getState().addEditStroke({ id, tool: 'brush', color: '#ffffff', size: 8, opacity: 1, points: [0, 0, 5, 5] } as never);
const take = () => takeEditSource({ store, assetsApi: { saveDataUrl } });
const RESULT = { path: 'C:/out/result.png', preview: 'file:///C:/out/result.png' };

describe('edit source', () => {
  beforeEach(() => {
    saveDataUrl.mockClear();
    store.setState(store.getInitialState(), true);
    store.getState().setCurrentImage('file:///C:/photo.png', 'C:/photo.png');
  });
  afterEach(() => registerEditFlattener(null));

  it('is the open file, and the result replaces it on the canvas', async () => {
    const source = await take();
    expect(source).toMatchObject({ path: 'C:/photo.png', preview: 'file:///C:/photo.png' });
    expect(saveDataUrl).not.toHaveBeenCalled();

    const landed = landEditResult(store, source.canvas, RESULT);
    expect(store.getState().currentImageAssetPath).toBe('C:/out/result.png');
    expect(landEditResult(store, landed.canvas, { path: 'C:/out/2.png', preview: 'file:///C:/out/2.png' }).canvas).not.toBeNull();
  });

  it('includes canvas changes that are not in the file yet', async () => {
    registerEditFlattener(() => 'data:image/png;base64,AAAA');
    draw('one');
    const source = await take();
    expect(source.path).toBe('C:/assets/photo-edit-1.png');
    expect(strokes()).toBe(1);
    landEditResult(store, source.canvas, RESULT);
    expect(store.getState().currentImageAssetPath).toBe('C:/out/result.png');
  });

  it('leaves the canvas alone when it was changed while the edit ran', async () => {
    const source = await take();
    draw('newer');
    expect(landEditResult(store, source.canvas, RESULT).canvas).toBeNull();
    expect(strokes()).toBe(1);
    expect(store.getState().currentImageAssetPath).toBe('C:/photo.png');
  });

  it('leaves the canvas alone when its changes could not be read, as it is not open', async () => {
    draw('one');
    const source = await take();
    expect(source).toMatchObject({ path: 'C:/photo.png', canvas: null });
    landEditResult(store, source.canvas, RESULT);
    expect(strokes()).toBe(1);
  });

  it('stops with the reason when the changes cannot be saved', async () => {
    registerEditFlattener(() => 'data:image/png;base64,AAAA');
    draw('one');
    saveDataUrl.mockResolvedValueOnce({ success: false, error: 'Disk full' } as never);
    await expect(take()).rejects.toThrow('Your canvas changes could not be saved first: Disk full');
  });
});
