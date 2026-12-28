import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import { TEXT_LAYER_DEFAULT_STYLE, createTextLayer } from '@/features/edit/textLayers';
import { EXPORT_BRIDGE_MISSING_MESSAGE, registerEditFlattener } from '@/features/edit/exportEdit';
import { REGION_STYLE_PROMPT_MESSAGE } from '@/features/edit/regionLockGeneration';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';
import { EditPropertiesPanel } from './EditPropertiesPanel';

function addText(text: string) {
  act(() => {
    useAppStore
      .getState()
      .addEditLayer(createTextLayer({ text, position: { x: 0, y: 0 }, style: TEXT_LAYER_DEFAULT_STYLE }));
  });
}

describe('EditPropertiesPanel actions', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });
  afterEach(() => {
    cleanup();
    registerEditFlattener(null);
    vi.unstubAllGlobals();
  });

  it('wires Undo and Redo to the real history', () => {
    render(<EditPropertiesPanel />);
    const undoButton = screen.getByRole('button', { name: /^undo/i });
    const redoButton = screen.getByRole('button', { name: /^redo/i });
    expect(undoButton).toBeDisabled();
    expect(redoButton).toBeDisabled();

    addText('one');
    expect(undoButton).toBeEnabled();
    fireEvent.click(undoButton);
    expect(useAppStore.getState().editLayers).toHaveLength(0);
    expect(redoButton).toBeEnabled();

    fireEvent.click(redoButton);
    expect(useAppStore.getState().editLayers).toHaveLength(1);
  });

  it('lists history entries and jumps to one on click', () => {
    addText('one');
    addText('two');
    render(<EditPropertiesPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit history' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit history' });
    expect(dialog).toHaveTextContent('Original');
    fireEvent.click(screen.getByRole('button', { name: /Add layer "one"/ }));

    expect(useAppStore.getState().editLayers).toHaveLength(1);
    expect(useAppStore.getState().editHistoryIndex).toBe(1);
  });

  // The popover's Escape used to reach the window unclaimed, so the review
  // dock drawer (and any other workspace Escape) closed with it.
  it('claims the Escape that closes the history popover, so the workspace behind ignores it', () => {
    const workspaceEscape = vi.fn();
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isWorkspaceShortcutBlocked(event)) workspaceEscape();
    };
    window.addEventListener('keydown', onWindowKeyDown);
    try {
      addText('one');
      render(<EditPropertiesPanel />);
      fireEvent.click(screen.getByRole('button', { name: 'Edit history' }));
      const dialog = screen.getByRole('dialog', { name: 'Edit history' });

      fireEvent.keyDown(dialog, { key: 'Escape' });

      expect(screen.queryByRole('dialog', { name: 'Edit history' })).toBeNull();
      expect(workspaceEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
    }
  });

  it('toggles the Before/After compare', () => {
    useAppStore.getState().setCurrentImage('img.png', 'C:/img.png');
    render(<EditPropertiesPanel />);
    const compare = screen.getByRole('button', { name: 'Before/After compare' });
    fireEvent.click(compare);
    expect(useAppStore.getState().editCompareOriginal).toBe(true);
    expect(compare).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(compare);
    expect(useAppStore.getState().editCompareOriginal).toBe(false);
  });

  it('stores Filters-tab choices so the canvas can apply them', async () => {
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('tab', { name: /filters/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Filter: Noir' }));
    expect(useAppStore.getState().editFilters.selected).toEqual(['noir']);

    fireEvent.click(screen.getByRole('switch', { name: /stack filters/i }));
    expect(useAppStore.getState().editFilters.stackMode).toBe(true);
  });

  it('opens the Crop tab when the Crop tool is picked', () => {
    render(<EditPropertiesPanel />);
    act(() => {
      useAppStore.getState().setActiveEditTool('crop');
    });
    expect(screen.getByRole('tab', { name: /crop/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('opens the Text tab when the Text tool is picked', () => {
    render(<EditPropertiesPanel />);
    act(() => {
      useAppStore.getState().setActiveEditTool('text');
    });
    expect(screen.getByRole('tab', { name: /^text$/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('sizes the crop from the latest image, even when an older one loads last', async () => {
    // Each image loads only when the test says so, in any order.
    class ControlledImage {
      width = 0;
      height = 0;
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        pending.push(this);
      }
    }
    const pending: ControlledImage[] = [];
    vi.stubGlobal('Image', ControlledImage);
    act(() => useAppStore.getState().setCurrentImage('old.png', 'C:/old.png'));
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('tab', { name: /crop/i }));
    act(() => useAppStore.getState().setCurrentImage('new.png', 'C:/new.png'));

    const [oldImage, newImage] = pending;
    act(() => {
      Object.assign(newImage, { naturalWidth: 1000, naturalHeight: 500 });
      newImage.onload?.();
      Object.assign(oldImage, { naturalWidth: 200, naturalHeight: 100 });
      oldImage.onload?.();
    });

    expect(await screen.findByText('1000 x 500 px')).toBeInTheDocument();
    expect(screen.queryByText('200 x 100 px')).not.toBeInTheDocument();
  });

  it('shows an inline crop error and clears the busy state when the crop fails', async () => {
    const cropImage = vi.fn().mockRejectedValue(new Error('Backend offline'));
    vi.stubGlobal('electron', { generation: { cropImage } });
    useAppStore.getState().setCurrentImage('img.png', 'C:/img.png');
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('tab', { name: /crop/i }));
    fireEvent.click(await screen.findByRole('button', { name: /apply crop/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Backend offline');
    expect(screen.getByRole('button', { name: /apply crop/i })).toBeEnabled();
  });

  // The turned image becomes the canvas image, so settings left on would turn
  // it a second time on the next Apply Crop.
  it('sends a half-degree rotation and clears rotation and flips once it is applied', async () => {
    const cropImage = vi
      .fn()
      .mockResolvedValue({ image: '/outputs/crop-1/a.png', output_path: 'C:/out/a.png', width: 90, height: 90 });
    vi.stubGlobal('electron', { generation: { cropImage } });
    useAppStore.getState().setCurrentImage('img.png', 'C:/img.png');
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('tab', { name: /crop/i }));
    fireEvent.click(await screen.findByRole('button', { name: '1:1' }));
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Rotation' }), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Horizontal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vertical' }));
    fireEvent.click(screen.getByRole('button', { name: /apply crop/i }));

    await waitFor(() => expect(useAppStore.getState().currentImageAssetPath).toBe('C:/out/a.png'));
    expect(cropImage).toHaveBeenCalledWith(
      expect.objectContaining({ rotation: 0.5, flip_horizontal: true, flip_vertical: true }),
    );

    fireEvent.click(screen.getByRole('tab', { name: /crop/i }));
    expect(await screen.findByRole('slider', { name: 'Rotation' })).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByRole('button', { name: 'Horizontal' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Vertical' })).toHaveAttribute('aria-pressed', 'false');
    // Cropping to the same shape again changes nothing, so the shape stays.
    expect(screen.getByRole('button', { name: '1:1' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('crops the picture as the canvas shows it, changes included', async () => {
    const cropImage = vi.fn().mockResolvedValue({ image: '/outputs/crop-1/a.png', output_path: 'C:/out/a.png', width: 90, height: 90 });
    const saveDataUrl = vi.fn().mockResolvedValue({
      success: true,
      file: { originalPath: 'a', importedPath: 'C:/assets/img-edit.png', name: 'img-edit.png', type: 'image', importedAt: '2026-12-28T00:00:00Z' },
    });
    vi.stubGlobal('electron', { generation: { cropImage }, assets: { saveDataUrl } });
    registerEditFlattener(() => 'data:image/png;base64,AAAA');
    useAppStore.getState().setCurrentImage('img.png', 'C:/img.png');
    useAppStore.getState().setImageAdjustments({ exposure: 40 });
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('tab', { name: /crop/i }));
    fireEvent.click(await screen.findByRole('button', { name: /apply crop/i }));

    await waitFor(() => expect(useAppStore.getState().currentImageAssetPath).toBe('C:/out/a.png'));
    expect(cropImage).toHaveBeenCalledWith(expect.objectContaining({ source_path: 'C:/assets/img-edit.png' }));
  });

  it('keeps rotation and flips when the crop fails, so it can be tried again', async () => {
    vi.stubGlobal('electron', { generation: { cropImage: vi.fn().mockRejectedValue(new Error('Backend offline')) } });
    useAppStore.getState().setCurrentImage('img.png', 'C:/img.png');
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('tab', { name: /crop/i }));
    fireEvent.keyDown(await screen.findByRole('slider', { name: 'Rotation' }), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Horizontal' }));
    fireEvent.click(screen.getByRole('button', { name: /apply crop/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Backend offline');
    expect(screen.getByRole('slider', { name: 'Rotation' })).toHaveAttribute('aria-valuenow', '0.5');
    expect(screen.getByRole('button', { name: 'Horizontal' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reports a missing export bridge instead of silently doing nothing', async () => {
    vi.stubGlobal('electron', { assets: {} });
    registerEditFlattener(() => 'data:image/png;base64,AAAA');
    useAppStore.getState().setCurrentImage('img.png', 'C:/img.png');
    render(<EditPropertiesPanel />);
    fireEvent.click(screen.getByRole('button', { name: /export edited image/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(EXPORT_BRIDGE_MISSING_MESSAGE));
  });

  it('refuses a region style transfer without a style prompt, honestly', async () => {
    const state = useAppStore.getState();
    const project = state.createProject('P');
    const scene = state.addScene(project.id, { name: 'S' });
    state.setActiveProject(project.id);
    state.setActiveScene(scene.id);
    state.setCurrentImage('img.png', 'C:/img.png');
    const lock = useAppStore.getState().createRegionLock(scene.id, 'f1', {
      name: 'R',
      aiTool: 'style-transfer',
      prompt: '',
      mask: {
        type: 'rectangle',
        points: [{ x: 0, y: 0 }, { x: 4, y: 4 }],
        bounds: { x: 0, y: 0, width: 4, height: 4 },
        featherRadius: 2,
        blendEdges: true,
      },
    });
    const runPipeline = vi.spyOn(useAppStore.getState(), 'runPipeline');

    render(<EditPropertiesPanel />);
    // Enter the Region tab the way a user does, then select the lock.
    fireEvent.click(screen.getByRole('tab', { name: /region/i }));
    await act(async () => {
      useAppStore.getState().setActiveRegionId(lock.id);
    });
    fireEvent.click(await screen.findByRole('button', { name: /generate region/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(REGION_STYLE_PROMPT_MESSAGE);
    expect(runPipeline).not.toHaveBeenCalled();
  });
});
