import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { DownloadJob, ModelRecord, ProvisionModel, ProvisionStatus } from '@/types/model';
import { startModelReadyNotifications } from './modelReadyNotifications';

function provisionRow(id: string, status: ProvisionModel['status']): ProvisionModel {
  return {
    id, name: id, license: null, attribution: null, approx_bytes: 100, format: null,
    gated: false, status, progress: status === 'ready' ? 1 : 0.5, error: null, gate_url: null,
  };
}

function provisioning(models: ProvisionModel[]): ProvisionStatus {
  return {
    schema_version: 1, overall_progress: 0.5, total_bytes: 100, present_bytes: 0,
    remaining_bytes: 50, speed: 0, eta: null, total_count: models.length, ready_count: 0,
    active_count: 0, error_count: 0, complete: false, attribution: null, models,
  };
}

function job(modelId: string, status: DownloadJob['status']): DownloadJob {
  return {
    model_id: modelId,
    status,
    progress: status === 'ready' ? 1 : 0.5,
    speed: 0,
    eta: 0,
    total_bytes: 100,
    error: null,
    gate_url: null,
  } as DownloadJob;
}

describe('startModelReadyNotifications (#J11)', () => {
  let notify: ReturnType<typeof vi.fn<(type: string, payload: { title: string; body: string }) => Promise<{ success: boolean }>>>;

  // Every watcher a test starts, stopped after the test whether or not its
  // assertions passed: a failure before stop() must not leave a subscription
  // (and its poll timer) running into the next test.
  const stops: Array<() => void> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    useAppStore.setState(useAppStore.getInitialState());
    notify = vi.fn().mockResolvedValue({ success: true });
  });
  afterEach(() => {
    for (const stop of stops.splice(0)) stop();
    vi.useRealTimers();
  });

  function start() {
    const loadModels = vi.fn(async () => {
      useAppStore.setState({
        availableModels: [{ id: 'sdxl-base', name: 'SDXL Base' } as ModelRecord],
      });
    });
    const refreshDownloads = vi.fn(async () => undefined);
    useAppStore.setState({ loadModels, refreshDownloads });
    const stop = startModelReadyNotifications({
      store: useAppStore,
      electron: () => ({ notifications: { notify } }),
      pollIntervalMs: 1000,
    });
    stops.push(stop);
    return { stop, loadModels, refreshDownloads };
  }

  it('notifies once when a download finishes, wherever the user is', async () => {
    useAppStore.setState({ downloads: { 'sdxl-base': job('sdxl-base', 'downloading') } });
    const { loadModels } = start();

    useAppStore.setState({ downloads: { 'sdxl-base': job('sdxl-base', 'ready') } });
    await vi.advanceTimersByTimeAsync(0);
    // A later unrelated write must not repeat it.
    useAppStore.setState({ downloads: { 'sdxl-base': job('sdxl-base', 'ready') } });
    await vi.advanceTimersByTimeAsync(0);

    expect(loadModels).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('model_download', {
      title: 'Model Ready',
      body: 'SDXL Base is installed and ready to use.',
    });
  });

  it('does not announce a download that was already ready when first seen', async () => {
    useAppStore.setState({ downloads: { 'sdxl-base': job('sdxl-base', 'ready') } });
    start();
    await vi.advanceTimersByTimeAsync(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('polls the queue only while a download is in flight', async () => {
    useAppStore.setState({ downloads: { a: job('a', 'downloading') } });
    const { refreshDownloads } = start();
    await vi.advanceTimersByTimeAsync(3500);
    expect(refreshDownloads).toHaveBeenCalledTimes(3);

    useAppStore.setState({ downloads: { a: job('a', 'error') } });
    const calls = refreshDownloads.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(refreshDownloads.mock.calls.length).toBeLessThanOrEqual(calls + 1);
  });

  it('refreshes the catalog when a provisioned model finishes, with no download list loaded', async () => {
    // First-run provisioning fills provisionStatus app-wide; store.downloads
    // stays empty unless Foundry or Settings opened. The newly installed
    // model must still unlock wherever the user is.
    useAppStore.setState({
      downloads: {},
      provisionStatus: provisioning([provisionRow('sdxl-base', 'downloading')]),
    });
    const { loadModels } = start();

    useAppStore.setState({ provisionStatus: provisioning([provisionRow('sdxl-base', 'ready')]) });
    await vi.advanceTimersByTimeAsync(0);
    expect(loadModels).toHaveBeenCalledTimes(1);

    // A later snapshot with nothing new does not refresh again.
    useAppStore.setState({ provisionStatus: provisioning([provisionRow('sdxl-base', 'ready')]) });
    await vi.advanceTimersByTimeAsync(0);
    expect(loadModels).toHaveBeenCalledTimes(1);
  });

  it('does not refresh for a provisioned model already ready when first seen', async () => {
    useAppStore.setState({ provisionStatus: provisioning([provisionRow('sdxl-base', 'ready')]) });
    const { loadModels } = start();
    useAppStore.setState({ provisionStatus: provisioning([provisionRow('sdxl-base', 'ready')]) });
    await vi.advanceTimersByTimeAsync(0);
    expect(loadModels).not.toHaveBeenCalled();
  });

  it('stops polling and notifying after teardown', async () => {
    useAppStore.setState({ downloads: { a: job('a', 'downloading') } });
    const { stop, refreshDownloads } = start();
    stop();
    useAppStore.setState({ downloads: { a: job('a', 'ready') } });
    await vi.advanceTimersByTimeAsync(5000);
    expect(refreshDownloads).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  // A test that fails between start() and stop() must not leave its watcher
  // subscribed: it would announce, poll and reload for every later test.
  describe('teardown when a test ends early', () => {
    it('leaves a watcher running, as an assertion failing before stop() would', () => {
      start();
    });

    it('starts the next test with no watcher left over', async () => {
      const loadModels = vi.fn(async () => undefined);
      useAppStore.setState({ loadModels, downloads: { a: job('a', 'downloading') } });
      useAppStore.setState({ downloads: { a: job('a', 'ready') } });
      await vi.advanceTimersByTimeAsync(5000);
      expect(loadModels).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    });
  });
});
