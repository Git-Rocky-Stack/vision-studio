import { toPreviewUrl } from '@/features/assets/assetRecords';
import { useAppStore } from '@/store/appStore';
import type { MediaAsset } from '@/types/media';

const READ_TIMEOUT_MS = 5000;

/** Length of a video or audio file, or undefined when it cannot be read (AVI and GIF, for two). */
export function readMediaDurationMs(src: string, type: 'video' | 'audio'): Promise<number | undefined> {
  return new Promise((resolve) => {
    const element = document.createElement(type);
    const finish = (durationMs?: number) => {
      clearTimeout(timer);
      element.onloadedmetadata = null;
      element.onerror = null;
      // Lets go of the file: an open media element keeps it locked on Windows.
      element.removeAttribute('src');
      element.load();
      resolve(durationMs);
    };
    const timer = setTimeout(() => finish(), READ_TIMEOUT_MS);
    element.preload = 'metadata';
    element.onloadedmetadata = () => {
      const durationMs = Math.round(element.duration * 1000);
      // A recording without a length in its header reports Infinity.
      finish(Number.isFinite(durationMs) && durationMs > 0 ? durationMs : undefined);
    };
    element.onerror = () => finish();
    element.src = src;
  });
}

export function needsMediaDuration(asset: Pick<MediaAsset, 'type' | 'durationMs'>): boolean {
  return asset.type !== 'image' && typeof asset.durationMs !== 'number';
}

/** The asset with its real length, read once from the file and kept with its records. */
export async function withMediaDuration(
  asset: MediaAsset,
  { store = useAppStore, read = readMediaDurationMs }: { store?: typeof useAppStore; read?: typeof readMediaDurationMs } = {},
): Promise<MediaAsset> {
  if (asset.type === 'image' || !needsMediaDuration(asset)) return asset;
  const durationMs = await read(toPreviewUrl(asset.path), asset.type);
  if (durationMs === undefined) return asset;

  const current = store.getState().mediaAssets.find((entry) => entry.id === asset.id);
  if (current) store.getState().upsertMediaAsset({ ...current, durationMs });
  store.setState((state) => ({
    assetLibrary: state.assetLibrary.map((record) =>
      record.id === asset.legacyAssetId ? { ...record, duration: durationMs / 1000 } : record,
    ),
  }));
  return { ...(current ?? asset), durationMs };
}
