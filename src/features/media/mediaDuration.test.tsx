import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createImportedAssetRecords, createMediaAssetFromImportedFile } from '@/features/assets/assetRecords';
import { useAppStore } from '@/store/appStore';

import { readMediaDurationMs, withMediaDuration } from './mediaDuration';

const FILE = {
  originalPath: 'C:/take.mp4',
  importedPath: 'C:/data/imports/take.mp4',
  name: 'take.mp4',
  type: 'video' as const,
  importedAt: '2026-12-28T00:00:00.000Z',
};

describe('withMediaDuration', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState({ assetLibrary: createImportedAssetRecords([], [FILE]) });
    useAppStore.getState().upsertMediaAsset(createMediaAssetFromImportedFile(FILE));
  });

  it('reads the length of an import once and keeps it', async () => {
    const read = vi.fn(async () => 12_340);
    const measured = await withMediaDuration(useAppStore.getState().mediaAssets[0], { read });

    expect(read).toHaveBeenCalledWith('file:///C:/data/imports/take.mp4', 'video');
    expect(measured.durationMs).toBe(12_340);
    expect(useAppStore.getState().mediaAssets[0].durationMs).toBe(12_340);
    expect(useAppStore.getState().assetLibrary[0].duration).toBe(12.34);
    await withMediaDuration(measured, { read });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('leaves the length unknown when the file cannot be read', async () => {
    const asset = useAppStore.getState().mediaAssets[0];
    expect(await withMediaDuration(asset, { read: async () => undefined })).toBe(asset);
  });
});

describe('readMediaDurationMs', () => {
  const open = (duration: number, event: 'onloadedmetadata' | 'onerror') => {
    const element = { duration, removeAttribute: vi.fn(), load: vi.fn() } as unknown as HTMLVideoElement;
    vi.spyOn(document, 'createElement').mockReturnValueOnce(element as never);
    const result = readMediaDurationMs('file:///C:/a.mp4', 'video');
    element[event]?.(new Event('x') as never);
    return result;
  };

  it('takes only a real length', async () => {
    expect(await open(3.5, 'onloadedmetadata')).toBe(3500);
    expect(await open(Infinity, 'onloadedmetadata')).toBeUndefined();
    expect(await open(0, 'onerror')).toBeUndefined();
  });
});
