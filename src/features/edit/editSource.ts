import { toPreviewUrl } from '@/features/assets/assetRecords';
import { useAppStore } from '@/store/appStore';
import type { AppState } from '@/store/appStore.types';
import type { EditHistoryEntry } from '@/types/editor';

import { canFlattenCanvas, exportEditedImage, type SaveDataUrlApi } from './exportEdit';

type Store = Pick<typeof useAppStore, 'getState'>;

/** What the Edit canvas shows at one moment: its image, and the last change made to it. */
export interface CanvasVersion {
  image: string | null;
  change: EditHistoryEntry | null;
}

/**
 * A picture an edit runs on. `canvas` is the canvas content it shows, which is
 * what the result may replace; null when it does not show the canvas as it is,
 * so the result waits in Assets.
 */
export interface EditSource {
  path: string;
  preview: string;
  canvas: CanvasVersion | null;
}

export function canvasVersion(state: Pick<AppState, 'currentImage' | 'editHistory' | 'editHistoryIndex'>): CanvasVersion {
  return {
    image: state.currentImage,
    // Entry 0 is the untouched original.
    change: state.editHistoryIndex > 0 ? (state.editHistory[state.editHistoryIndex] ?? null) : null,
  };
}

/**
 * The open picture as the canvas shows it. Strokes, text, layers and
 * adjustments live on the canvas, not in the file, so they are saved to Assets
 * as a new picture first; the canvas itself keeps them until a result lands.
 */
export async function takeEditSource({
  store = useAppStore,
  assetsApi,
}: { store?: typeof useAppStore; assetsApi?: SaveDataUrlApi } = {}): Promise<EditSource> {
  const state = store.getState();
  const canvas = canvasVersion(state);
  const path = state.currentImageAssetPath ?? '';
  const file = { path, preview: state.currentImage ?? toPreviewUrl(path) };
  if (!canvas.change) return { ...file, canvas };
  // Only the open Edit page can draw its changes into a picture.
  if (!canFlattenCanvas()) return { ...file, canvas: null };

  const saved = await exportEditedImage({ store, ...(assetsApi ? { assetsApi } : {}) });
  if (!saved.ok || !saved.path) {
    throw new Error(`Your canvas changes could not be saved first: ${saved.error ?? 'the save failed'}`);
  }
  const savedPath = saved.path.replace(/\\/g, '/');
  return { path: savedPath, preview: toPreviewUrl(savedPath, { type: 'image' }), canvas };
}

/**
 * Puts a finished edit on the canvas, but only while the canvas still shows
 * what the edit was made from: a picture opened or a change made meanwhile is
 * kept, and the result waits in Assets. Returns the result as the source of a
 * next edit.
 */
export function landEditResult(
  store: Store,
  canvas: CanvasVersion | null,
  result: { path: string; preview: string },
): EditSource {
  const now = canvasVersion(store.getState());
  if (!canvas || now.image !== canvas.image || now.change !== canvas.change) return { ...result, canvas: null };
  store.getState().setCurrentImage(result.preview, result.path);
  return { ...result, canvas: canvasVersion(store.getState()) };
}
