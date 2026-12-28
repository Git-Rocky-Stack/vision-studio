import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { ElectronAPI } from '@/types/electron';

import { registerEditFlattener } from './exportEdit';
import { useEditTool } from './useEditTool';

const draw = () =>
  useAppStore.getState().addEditStroke({ id: 's', tool: 'brush', color: '#ffffff', size: 8, opacity: 1, points: [0, 0, 5, 5] } as never);

describe('useEditTool', () => {
  const editImage = vi.fn(async (_params: unknown) => ({ success: true, jobId: 'job-1' }));
  beforeEach(() => {
    editImage.mockClear();
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState((s) => ({ systemInfo: { ...s.systemInfo, backendConnected: true } }));
    useAppStore.getState().setCurrentImage('file:///C:/photo.png', 'C:/photo.png');
    vi.stubGlobal('electron', {
      app: { getPath: async () => 'C:/data' },
      settings: { get: async () => ({ defaultOutputPath: '' }) },
      assets: {
        saveDataUrl: async () => ({
          success: true,
          file: { originalPath: 'a', importedPath: 'C:/assets/photo-edit.png', name: 'photo-edit.png', type: 'image', importedAt: '2026-12-28T00:00:00Z' },
        }),
      },
      generation: {
        editImage,
        getStatus: async () => ({
          job_id: 'job-1', status: 'completed', progress: 100, type: 'edit', created_at: '2026-12-28T00:00:00Z',
          result: { images: ['/outputs/job-1/out.png'] },
        }),
        cancel: async () => ({ success: true }),
      },
    } as unknown as ElectronAPI);
  });
  afterEach(() => {
    registerEditFlattener(null);
    vi.unstubAllGlobals();
  });

  it('runs on the picture as the canvas shows it, changes included', async () => {
    registerEditFlattener(() => 'data:image/png;base64,AAAA');
    draw();
    const { result } = renderHook(() => useEditTool());
    await act(async () => void (await result.current.run('upscale', { source_path: 'C:/photo.png', scale: 2 })));

    expect(editImage).toHaveBeenCalledWith(expect.objectContaining({ source_path: 'C:/assets/photo-edit.png', scale: 2 }));
    expect(useAppStore.getState().currentImageAssetPath).toContain('job-1/out.png');
    expect(result.current.notice).toBeNull();
  });

  it('says where the result is when the canvas was changed meanwhile', async () => {
    editImage.mockImplementationOnce(async () => {
      draw();
      return { success: true, jobId: 'job-1' };
    });
    const { result } = renderHook(() => useEditTool());
    await act(async () => void (await result.current.run('upscale', { source_path: 'C:/photo.png' })));

    expect(useAppStore.getState().editStrokes).toHaveLength(1);
    expect(result.current.notice).toMatch(/The result is in Assets/);
  });
});
