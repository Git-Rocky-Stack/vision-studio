import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNoticeStore } from '@/features/notices';
import { useAppStore } from '@/store/appStore';
import type { ModelRecord, RuntimePlan } from '@/types/model';

import { InstalledModelCard } from './InstalledModelCard';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

function makeModel(overrides: Partial<ModelRecord> = {}): ModelRecord {
  return {
    id: 'local:sdxl',
    name: 'SDXL Base',
    artifact_type: 'checkpoint',
    capability: 'image',
    base_architecture: 'sdxl',
    source: 'local',
    repo_id: null,
    revision: null,
    aux_repo_id: null,
    size: '6.9 GB',
    status: 'ready',
    tier: 'verified',
    quality: 'pro',
    runtime: 'local',
    hardware_class: 'creator',
    vram: '8 GB',
    description: '',
    license: 'openrail',
    gated: false,
    format: 'safetensors',
    trust_remote_code: false,
    nsfw: false,
    ...overrides,
  };
}

const basePlan: RuntimePlan = {
  pipeline_class: null,
  precision: null,
  offload: false,
  vae_tiling: false,
  attention_slicing: false,
  single_file: false,
  config_catalog_id: null,
  vram_plan: null,
  fit: null,
  missing_components: [],
  fallback_ladder: [],
  readiness: '',
  refusal: null,
};

describe('InstalledModelCard', () => {
  beforeEach(() => {
    resetStore();
    useNoticeStore.getState().clear();
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { electron?: unknown }).electron;
  });

  it('renders model metadata and security badges', () => {
    render(<InstalledModelCard model={makeModel({ format: 'pickle' })} />);
    expect(screen.getByText('SDXL Base')).toBeInTheDocument();
    expect(screen.getByTestId('badge-pickle')).toBeInTheDocument();
  });

  it('deletes after confirmation and reloads the catalog', async () => {
    const del = vi.fn().mockResolvedValue({ success: true });
    const loadModels = vi.fn();
    window.electron = {
      models: { delete: del },
    } as unknown as typeof window.electron;
    useAppStore.setState({ loadModels } as never);
    render(<InstalledModelCard model={makeModel()} />);

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^delete$/i }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('local:sdxl'));
    await waitFor(() => expect(loadModels).toHaveBeenCalled());
  });

  it('reports a refused delete and keeps the catalog as it was', async () => {
    const del = vi.fn().mockResolvedValue({ success: false, error: 'Model delete failed' });
    const loadModels = vi.fn();
    window.electron = {
      models: { delete: del },
    } as unknown as typeof window.electron;
    useAppStore.setState({ loadModels } as never);
    render(<InstalledModelCard model={makeModel()} />);

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^delete$/i }));

    await waitFor(() =>
      expect(useNoticeStore.getState().notices[0]?.message).toBe(
        'Could not remove "SDXL Base": Model delete failed',
      ),
    );
    expect(loadModels).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /remove/i })).toBeEnabled();
  });

  it('reports a delete the bridge rejects', async () => {
    const del = vi.fn().mockRejectedValue(new Error('bridge closed'));
    window.electron = {
      models: { delete: del },
    } as unknown as typeof window.electron;
    render(<InstalledModelCard model={makeModel()} />);

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^delete$/i }));

    await waitFor(() =>
      expect(useNoticeStore.getState().notices[0]?.message).toBe(
        'Could not remove "SDXL Base": bridge closed',
      ),
    );
  });

  it('offers no Remove for a model linked from a user library root', () => {
    render(
      <InstalledModelCard model={makeModel({ source: 'linked', library_root_id: 'root-1' })} />,
    );

    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Remove that root below to drop it/)).toBeInTheDocument();
  });

  it('offers Remove for a file the app indexed from its own models folder', () => {
    render(
      <InstalledModelCard model={makeModel({ source: 'linked', library_root_id: '__app__' })} />,
    );

    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument();
  });

  it('reports a refused conversion', async () => {
    const convertModel = vi.fn().mockResolvedValue({ success: false, error: 'Conversion failed' });
    const loadModels = vi.fn();
    useAppStore.setState({ convertModel, loadModels } as never);
    render(<InstalledModelCard model={makeModel({ format: 'pickle' })} />);

    fireEvent.click(screen.getByRole('button', { name: /convert/i }));

    await waitFor(() =>
      expect(useNoticeStore.getState().notices[0]?.message).toBe(
        'Could not convert "SDXL Base": Conversion failed',
      ),
    );
    expect(loadModels).not.toHaveBeenCalled();
  });

  it('converts a pickle model', () => {
    const convertModel = vi.fn().mockResolvedValue({ success: true });
    useAppStore.setState({ convertModel } as never);
    render(<InstalledModelCard model={makeModel({ format: 'pickle' })} />);

    fireEvent.click(screen.getByRole('button', { name: /convert/i }));
    expect(convertModel).toHaveBeenCalledWith('local:sdxl');
  });

  it('does not offer convert for a safetensors model', () => {
    render(<InstalledModelCard model={makeModel({ format: 'safetensors' })} />);
    expect(screen.queryByRole('button', { name: /convert/i })).not.toBeInTheDocument();
  });

  it('resolves and shows hardware fit on demand', async () => {
    const resolveRuntime = vi.fn().mockResolvedValue({
      ...basePlan,
      fit: 'fits',
      readiness: 'Fits comfortably',
    });
    useAppStore.setState({ resolveRuntime } as never);
    render(<InstalledModelCard model={makeModel()} />);

    fireEvent.click(screen.getByRole('button', { name: /check fit/i }));
    expect(resolveRuntime).toHaveBeenCalledWith('local:sdxl');
    expect(await screen.findByText(/fits comfortably/i)).toBeInTheDocument();
  });
});
