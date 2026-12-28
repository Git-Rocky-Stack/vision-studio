import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HUGGINGFACE_VIDEO_LORA_UNSUPPORTED_MESSAGE } from '../../shared/hostedLoraRouting';

type Handler = (event: unknown, ...args: any[]) => Promise<any>;

const harness = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  appListeners: new Map<string, () => void>(),
  post: vi.fn(),
  get: vi.fn(),
  verified: true,
  createConfig: undefined as unknown,
  sockets: [] as Array<{
    url: string;
    options?: { headers?: Record<string, string> };
    readyState: number;
    terminated: boolean;
    emit: (event: string, ...args: unknown[]) => boolean;
  }>,
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: Handler) => {
      harness.handlers.set(channel, handler);
    },
  },
  app: {
    on: (event: string, listener: () => void) => {
      harness.appListeners.set(event, listener);
    },
  },
  BrowserWindow: class {},
}));

// K1 gate (electron/services/backend.ts, lifecycle side).
vi.mock('../services/backend', () => ({
  isBackendIdentityVerified: () => harness.verified,
}));

vi.mock('axios', () => ({
  default: {
    create: (config: unknown) => {
      harness.createConfig = config;
      return { post: harness.post, get: harness.get, delete: vi.fn() };
    },
  },
}));

vi.mock('ws', async () => {
  const { EventEmitter } = await import('node:events');
  class FakeWebSocket extends EventEmitter {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 3;
    readyState = FakeWebSocket.CONNECTING;
    terminated = false;
    constructor(
      readonly url: string,
      readonly options?: { headers?: Record<string, string> },
    ) {
      super();
      harness.sockets.push(this);
    }
    terminate() {
      this.terminated = true;
      this.readyState = FakeWebSocket.CLOSED;
    }
  }
  return { default: FakeWebSocket };
});

const { configureTrustedRendererLocation } = await import('./ipcSenderPolicy');
const { TEST_RENDERER_ENTRY, TRUSTED_EVENT, UNTRUSTED_EVENT } = await import('./ipcTestHarness');
configureTrustedRendererLocation({ rendererEntryFile: TEST_RENDERER_ENTRY, platform: 'linux' });

const { configureGenerationHandlerServices, setupGenerationHandlers, kickBackendWebSocket } = await import('./generation');
const { getBackendAuthToken } = await import('../services/backendAuth');

async function invokeRaw(channel: string, event: unknown, ...args: unknown[]) {
  const handler = harness.handlers.get(channel);
  if (!handler) throw new Error(`no handler for ${channel}`);
  return handler(event, ...args);
}

/** Invoke from the app page and unwrap the envelope like the preload does. */
async function invoke(channel: string, ...args: unknown[]) {
  const envelope = await invokeRaw(channel, TRUSTED_EVENT, ...args);
  if (envelope.ok) return envelope.data;
  throw Object.assign(new Error(envelope.error.message), { code: envelope.error.code });
}

const refused = () => Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8000'), { code: 'ECONNREFUSED' });

describe('backend progress WebSocket', () => {
  function fakeWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
  }
  const jobUpdate = JSON.stringify({ type: 'job_update', job_id: 'j1', status: 'processing', progress: 40 });

  it('opens one socket for the session and only swaps the target window on re-activate', () => {
    const first = fakeWindow();
    const second = fakeWindow();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    setupGenerationHandlers(first as never);
    setupGenerationHandlers(second as never);

    expect(harness.sockets).toHaveLength(1);
    harness.sockets[0].readyState = 1;
    harness.sockets[0].emit('open');
    harness.sockets[0].emit('message', Buffer.from(jobUpdate));
    expect(first.webContents.send).not.toHaveBeenCalled();
    expect(second.webContents.send).toHaveBeenCalledTimes(1);
    expect(second.webContents.send).toHaveBeenCalledWith('generation:progress', expect.objectContaining({ job_id: 'j1' }));
  });

  it('sends the session token in a header, never in the URL (K2)', () => {
    const [socket] = harness.sockets;
    expect(socket.url).toBe('ws://127.0.0.1:8000/ws');
    expect(socket.url).not.toContain('token');
    expect(socket.options?.headers).toEqual({ 'x-vision-studio-token': getBackendAuthToken() });
  });

  it('registers its own will-quit disposal', () => {
    expect(harness.appListeners.has('will-quit')).toBe(true);
  });

  it('ignores a kick while the socket is open', () => {
    kickBackendWebSocket();
    expect(harness.sockets).toHaveLength(1);
  });

  it('reconnects immediately on a kick instead of waiting out the backoff', () => {
    vi.useFakeTimers();
    try {
      const socket = harness.sockets[0];
      socket.readyState = 3;
      socket.emit('close');
      expect(harness.sockets).toHaveLength(1);

      kickBackendWebSocket();
      expect(harness.sockets).toHaveLength(2);

      // The backoff timer from the close was cancelled: no third socket.
      vi.advanceTimersByTime(60_000);
      expect(harness.sockets).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retires a superseded socket so it cannot deliver duplicate events', () => {
    const window = fakeWindow();
    setupGenerationHandlers(window as never);
    const [stale, current] = harness.sockets;

    stale.emit('message', Buffer.from(jobUpdate));
    current.emit('message', Buffer.from(jobUpdate));

    expect(window.webContents.send).toHaveBeenCalledTimes(1);
  });

  it('does not connect with the token until the backend identity is verified, then connects', () => {
    vi.useFakeTimers();
    try {
      const current = harness.sockets[1];
      current.readyState = 3;
      harness.verified = false;
      kickBackendWebSocket();
      expect(harness.sockets).toHaveLength(2);
      vi.advanceTimersByTime(5_000);
      expect(harness.sockets).toHaveLength(2);

      harness.verified = true;
      vi.advanceTimersByTime(1_000);
      expect(harness.sockets).toHaveLength(3);
      expect(harness.sockets[2].options?.headers?.['x-vision-studio-token']).toBe(getBackendAuthToken());
    } finally {
      harness.verified = true;
      vi.useRealTimers();
    }
  });
});

describe('contract enforcement on generation channels', () => {
  beforeEach(() => {
    harness.post.mockReset();
    harness.get.mockReset();
  });

  it('refuses a call from an untrusted frame before any backend request', async () => {
    const reply = await invokeRaw('generation:generate-image', UNTRUSTED_EVENT, { prompt: 'x', width: 1, height: 1, steps: 1, cfg_scale: 1 });
    expect(reply).toMatchObject({ ok: false, error: { code: 'FORBIDDEN_SENDER' } });
    expect(harness.post).not.toHaveBeenCalled();
  });

  it('removed the zero-caller channels (S2)', () => {
    for (const channel of [
      'generation:list-jobs',
      'models:get',
      'models:get-status',
      'models:downloads:subscribe',
      'director:ingest-record',
    ]) {
      expect(harness.handlers.has(channel), channel).toBe(false);
    }
  });

  it('allow-lists the edit operation instead of interpolating it into the URL (S6)', async () => {
    await expect(
      invoke('generation:edit-image', { operation: '../../api/models/x/download', source_path: 'C:/a.png' }),
    ).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(harness.post).not.toHaveBeenCalled();

    harness.post.mockResolvedValue({ data: { job_id: 'edit-1' } });
    const result = await invoke('generation:edit-image', { operation: 'upscale', source_path: 'C:/a.png', scale: 4 });
    expect(result).toEqual({ success: true, jobId: 'edit-1' });
    expect(harness.post).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/v1/edit/upscale',
      { source_path: 'C:/a.png', scale: 4 },
      expect.any(Object),
    );
  });

  it('URL-encodes job and model ids in backend paths (S6)', async () => {
    harness.get.mockResolvedValue({ data: { job_id: 'x', status: 'pending', progress: 0 } });
    await invoke('generation:get-status', '../models/evil?x=1');
    expect(harness.get.mock.calls[0][0]).toBe('http://127.0.0.1:8000/api/jobs/..%2Fmodels%2Fevil%3Fx%3D1');

    harness.post.mockResolvedValue({ data: { model_id: 'a/b', status: 'queued' } });
    await invoke('models:download', 'org/model');
    expect(harness.post.mock.calls[0][0]).toBe('http://127.0.0.1:8000/api/models/org%2Fmodel/download');
  });

  it('rejects get-status instead of resolving a failure body typed as a JobStatus', async () => {
    harness.get.mockRejectedValue(refused());
    await expect(invoke('generation:get-status', 'job-1')).rejects.toThrow(/not running/);
  });

  it('rejects the Foundry list channels on a backend failure instead of resolving an empty list', async () => {
    harness.get.mockRejectedValue(refused());
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const channel of [
        'models:list',
        'models:downloads:list',
        'models:libraries:list',
        'models:libraries:detect',
      ]) {
        await expect(invoke(channel), channel).rejects.toThrow(/not running/);
      }
    } finally {
      consoleError.mockRestore();
    }
  });

  it('queues a local batch in one backend request, each prompt keeping its own seed', async () => {
    harness.post.mockResolvedValue({ data: { job_ids: ['j1', 'j2', 'j3'] } });
    const result = await invoke('generation:batch', {
      prompts: ['a', '  ', 'b', 'c'],
      seeds: [10, 11, 12, 13],
      width: 512,
      height: 512,
      steps: 4,
      cfg_scale: 7,
    });

    expect(result).toEqual({ success: true, jobIds: ['j1', 'j2', 'j3'] });
    expect(harness.post).toHaveBeenCalledTimes(1);
    const [url, body] = harness.post.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:8000/api/generate/image/batch');
    // The blank prompt is dropped without sliding its seed onto the next one.
    expect(body.requests).toEqual([
      { width: 512, height: 512, steps: 4, cfg_scale: 7, seed: 10, prompt: 'a' },
      { width: 512, height: 512, steps: 4, cfg_scale: 7, seed: 12, prompt: 'b' },
      { width: 512, height: 512, steps: 4, cfg_scale: 7, seed: 13, prompt: 'c' },
    ]);
  });

  it('refuses a batch whose seeds do not line up with its prompts', async () => {
    await expect(
      invoke('generation:batch', { prompts: ['a', 'b'], seeds: [1], width: 1, height: 1, steps: 1, cfg_scale: 1 }),
    ).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(harness.post).not.toHaveBeenCalled();
  });

  it('reports a refused batch as one failure with no job ids', async () => {
    harness.post.mockRejectedValue(
      Object.assign(new Error('Request failed with status code 422'), {
        isAxiosError: true,
        response: { status: 422, data: { detail: 'Prompt 2: Unknown scheduler' } },
      }),
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const result = await invoke('generation:batch', {
        prompts: ['a', 'b'],
        width: 1,
        height: 1,
        steps: 1,
        cfg_scale: 1,
      });
      expect(result.success).toBe(false);
      expect(result).not.toHaveProperty('jobIds');
      expect(harness.post).toHaveBeenCalledTimes(1);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('submits a model download once, and rejects on failure (S6)', async () => {
    harness.post.mockRejectedValue(Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' }));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(invoke('models:download', 'flux-dev')).rejects.toThrow(/Model download failed/);
      expect(harness.post).toHaveBeenCalledTimes(1);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('forwards an optional provisioning subset as model_ids (K3)', async () => {
    harness.post.mockResolvedValue({ data: { models: [] } });
    await invoke('provision:start', { modelIds: ['sdxl', 'flux'] });
    await invoke('provision:start');
    expect(harness.post.mock.calls[0][0]).toBe('http://127.0.0.1:8000/api/models/provision/start');
    expect(harness.post.mock.calls[0][1]).toEqual({ model_ids: ['sdxl', 'flux'] });
    expect(harness.post.mock.calls[1][1]).toBeUndefined();
    await expect(invoke('provision:start', { modelIds: [] })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
  });

  it('wraps workflow:run-graph in a success envelope and never throws raw axios errors', async () => {
    harness.post.mockResolvedValueOnce({ data: { job_id: 'job-9', status: 'queued', message: 'ok' } });
    const graph = { '1': { class_type: 'KSampler', inputs: { seed: 1, model: ['2', 0] } } };
    expect(await invoke('workflow:run-graph', { graph, generationType: 'image' })).toEqual({
      success: true,
      job_id: 'job-9',
      status: 'queued',
      message: 'ok',
    });

    const secret = 'token-never-logged';
    harness.post.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 500'), {
        config: { headers: { 'x-vision-studio-token': secret } },
        response: { status: 500 },
      }),
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await invoke('workflow:run-graph', { graph, generationType: 'image' })).toEqual({
        success: false,
        error: expect.any(String),
      });
      expect(consoleError.mock.calls.flat().join(' ')).not.toContain(secret);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('reads the ComfyUI checkpoint list into a success envelope and never throws raw axios errors', async () => {
    harness.get.mockResolvedValueOnce({
      data: { connected: true, checkpoints: ['flux1-dev.safetensors', 'sd_xl_base_1.0.safetensors'] },
    });
    expect(await invoke('workflow:comfy-checkpoints')).toEqual({
      success: true,
      connected: true,
      checkpoints: ['flux1-dev.safetensors', 'sd_xl_base_1.0.safetensors'],
    });
    expect(harness.get.mock.calls.at(-1)?.[0]).toMatch(/\/api\/v1\/comfy\/checkpoints$/);

    harness.get.mockResolvedValueOnce({ data: { connected: false, checkpoints: [] } });
    expect(await invoke('workflow:comfy-checkpoints')).toEqual({ success: true, connected: false, checkpoints: [] });

    harness.get.mockResolvedValueOnce({ data: { detail: 'unexpected' } });
    expect(await invoke('workflow:comfy-checkpoints')).toEqual({ success: false, error: expect.any(String) });

    const secret = 'token-never-logged';
    harness.get.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 502'), {
        config: { headers: { 'x-vision-studio-token': secret } },
        response: { status: 502 },
      }),
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await invoke('workflow:comfy-checkpoints')).toEqual({ success: false, error: expect.any(String) });
      expect(consoleError.mock.calls.flat().join(' ')).not.toContain(secret);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('never sends the token to an unverified backend', async () => {
    harness.verified = false;
    try {
      const result = await invoke('generation:generate-image', { prompt: 'a cat', width: 512, height: 512, steps: 20, cfg_scale: 7 });
      expect(result).toEqual({ success: false, error: expect.stringMatching(/identity has not been verified/) });
      await expect(invoke('models:download', 'flux-dev')).rejects.toThrow(/identity has not been verified/);
      expect(harness.post).not.toHaveBeenCalled();
    } finally {
      harness.verified = true;
    }
  });
});

describe('hosted video routing', () => {
  function useAccount(account: unknown) {
    configureGenerationHandlerServices({
      userAccounts: { getActiveAccount: () => account } as never,
      openRouter: null as never,
      huggingFace: null as never,
      outputRoots: null as never,
    });
  }
  afterEach(() => useAccount(undefined));

  it('refuses LoRAs on the HuggingFace route instead of running without them', async () => {
    useAccount({
      id: 'account-1',
      preferences: { videoGenerationProvider: 'huggingface', huggingFaceVideoModel: 'Lightricks/LTX-Video' },
      huggingFace: { tokenStored: true },
    });
    const request = { prompt: 'a wave', width: 512, height: 512, duration: 4, fps: 24 };

    await expect(
      invoke('generation:generate-video', { ...request, loras: [{ id: 'lora-a', weight: 1 }] }),
    ).resolves.toEqual({ success: false, error: HUGGINGFACE_VIDEO_LORA_UNSUPPORTED_MESSAGE });
    await expect(invoke('generation:generate-video', request)).resolves.toMatchObject({ success: true });
  });
});

describe('where a run goes', () => {
  const picture = { prompt: 'a fox', width: 512, height: 512, steps: 4, cfg_scale: 1 };
  const clip = { prompt: 'waves', width: 1024, height: 576, duration: 4, fps: 24 };
  const openRouter = { generateImage: vi.fn() };
  const huggingFace = { generateImage: vi.fn(), generateVideo: vi.fn() };
  // The provider call stays open until the test cancels it.
  const untilAborted = ({ signal }: { signal: AbortSignal }) =>
    new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));

  function signIn(preferences: Record<string, string>, stored = true) {
    const account = {
      id: 'account-1',
      preferences: {
        imageGenerationProvider: 'local',
        videoGenerationProvider: 'local',
        openRouterImageModel: 'vendor/painter',
        huggingFaceImageModel: 'org/painter',
        huggingFaceVideoModel: 'org/mover',
        ...preferences,
      },
      openRouter: { apiKeyStored: stored },
      huggingFace: { tokenStored: stored },
    };
    configureGenerationHandlerServices({
      userAccounts: {
        getActiveAccount: () => account,
        getAccount: () => account,
        getOpenRouterApiKey: async () => 'key',
        getHuggingFaceToken: async () => 'token',
      } as never,
      openRouter: openRouter as never,
      huggingFace: huggingFace as never,
      outputRoots: { getResolvedOutputDirectory: () => null, rememberOutputRoot: () => undefined } as never,
    });
  }

  beforeEach(() => {
    harness.post.mockReset().mockResolvedValue({ data: { job_id: 'local-1', job_ids: ['local-1', 'local-2'] } });
    harness.get.mockReset().mockResolvedValue({ data: { job_id: 'local-1', status: 'processing' } });
    for (const call of [openRouter.generateImage, huggingFace.generateImage, huggingFace.generateVideo]) {
      call.mockReset().mockImplementation(untilAborted);
    }
  });
  afterEach(() =>
    configureGenerationHandlerServices({
      userAccounts: { getActiveAccount: () => undefined } as never,
      openRouter: null as never,
      huggingFace: null as never,
      outputRoots: null as never,
    }),
  );

  it.each([
    ['generation:generate-image', picture, '/api/generate/image'],
    ['generation:generate-video', clip, '/api/generate/video'],
  ])('%s on Local posts to this computer, and its status and cancel follow', async (channel, request, path) => {
    signIn({});

    await expect(invoke(channel, request)).resolves.toEqual({ success: true, jobId: 'local-1' });
    expect(harness.post).toHaveBeenCalledWith(
      `http://127.0.0.1:8000${path}`,
      expect.objectContaining(request),
      { headers: { 'x-vision-studio-token': getBackendAuthToken() } },
    );

    await expect(invoke('generation:get-status', 'local-1')).resolves.toMatchObject({ status: 'processing' });
    expect(harness.get.mock.calls[0][0]).toBe('http://127.0.0.1:8000/api/jobs/local-1');
    await invoke('generation:cancel', 'local-1');
    expect(harness.post.mock.lastCall?.[0]).toBe('http://127.0.0.1:8000/api/jobs/local-1/cancel');
    expect(openRouter.generateImage).not.toHaveBeenCalled();
    expect(huggingFace.generateImage).not.toHaveBeenCalled();
    expect(huggingFace.generateVideo).not.toHaveBeenCalled();
  });

  it.each([
    ['generation:generate-image', { imageGenerationProvider: 'openrouter' }, picture, openRouter.generateImage, 'openrouter-image', 'vendor/painter'],
    ['generation:generate-image', { imageGenerationProvider: 'huggingface' }, picture, huggingFace.generateImage, 'huggingface-image', 'org/painter'],
    ['generation:generate-video', { videoGenerationProvider: 'huggingface' }, clip, huggingFace.generateVideo, 'huggingface-video', 'org/mover'],
  ])('%s on %o runs there, and never touches this computer', async (channel, preferences, request, provider, prefix, model) => {
    signIn(preferences);

    const { success, jobId } = await invoke(channel, request);
    expect(success).toBe(true);
    expect(jobId).toMatch(new RegExp(`^${prefix}-`));
    await vi.waitFor(() =>
      expect(provider).toHaveBeenCalledWith(expect.objectContaining({ prompt: request.prompt, model })),
    );

    await expect(invoke('generation:get-status', jobId)).resolves.toMatchObject({ job_id: jobId, status: 'processing' });
    await expect(invoke('generation:cancel', jobId)).resolves.toEqual({ success: true });
    expect(provider.mock.calls[0][0].signal.aborted).toBe(true);
    await expect(invoke('generation:get-status', jobId)).resolves.toMatchObject({ status: 'cancelled' });
    expect(harness.post).not.toHaveBeenCalled();
    expect(harness.get).not.toHaveBeenCalled();
  });

  it.each([
    ['openrouter', openRouter.generateImage],
    ['huggingface', huggingFace.generateImage],
  ])('a batch on %s runs there, one job a prompt, each with its own seed', async (imageGenerationProvider, provider) => {
    signIn({ imageGenerationProvider });

    const result = await invoke('generation:batch', { ...picture, prompts: ['a', 'b'], seeds: [10, 11], prompt: undefined });
    expect(result).toMatchObject({ success: true, jobIds: [expect.any(String), expect.any(String)] });
    await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
    expect(provider.mock.calls.map(([call]) => [call.prompt, call.seed])).toEqual([['a', 10], ['b', 11]]);
    expect(harness.post).not.toHaveBeenCalled();
    for (const jobId of result.jobIds) await invoke('generation:cancel', jobId);
  });

  it.each([
    ['generation:generate-image', { imageGenerationProvider: 'openrouter' }, picture],
    ['generation:generate-image', { imageGenerationProvider: 'huggingface' }, picture],
    ['generation:generate-video', { videoGenerationProvider: 'huggingface' }, clip],
    ['generation:batch', { imageGenerationProvider: 'openrouter' }, { ...picture, prompt: undefined, prompts: ['a'] }],
    ['generation:batch', { imageGenerationProvider: 'huggingface' }, { ...picture, prompt: undefined, prompts: ['a'] }],
  ])('%s on %o without a stored key says so, and does not fall back to Local', async (channel, preferences, request) => {
    signIn(preferences, false);

    await expect(invoke(channel, request)).resolves.toEqual({
      success: false,
      error: expect.stringMatching(/no (API key|token) is stored/),
    });
    expect(harness.post).not.toHaveBeenCalled();
  });

  it('one run can go to a provider other than the account default', async () => {
    signIn({});
    const still = await invoke('generation:generate-image', { ...picture, __providerOverride: 'openrouter' });
    expect(still.jobId).toMatch(/^openrouter-image-/);
    const moving = await invoke('generation:generate-video', { ...clip, __providerOverride: 'huggingface' });
    expect(moving.jobId).toMatch(/^huggingface-video-/);
    expect(harness.post).not.toHaveBeenCalled();
    for (const { jobId } of [still, moving]) await invoke('generation:cancel', jobId);
  });

  it('a hosted job this session does not know cannot be cancelled as if it had stopped', async () => {
    signIn({});
    for (const jobId of ['openrouter-image-gone', 'huggingface-image-gone', 'huggingface-video-gone']) {
      await expect(invoke('generation:cancel', jobId)).resolves.toMatchObject({ success: false });
    }
    expect(harness.post).not.toHaveBeenCalled();
  });
});

describe('what the local engine cannot take', () => {
  const picture = { prompt: 'a fox', width: 512, height: 512, steps: 4, cfg_scale: 1 };
  const clip = { prompt: 'waves', width: 1024, height: 576, duration: 4, fps: 24 };
  const long = 'a'.repeat(4001);

  beforeEach(() => harness.post.mockReset());

  it.each([
    ['generation:generate-image', { ...picture, prompt: long }, /at most 4,000 characters; this one has 4,001/],
    ['generation:generate-image', { ...picture, negative_prompt: long }, /negative prompt/i],
    ['generation:generate-video', { ...clip, prompt: long }, /at most 4,000 characters/],
    ['generation:generate-video', { ...clip, width: 1920, height: 1920 }, /1920 x 1080/],
    ['generation:generate-video', { ...clip, width: 2048, height: 512 }, /1920 x 1080/],
    ['generation:batch', { ...picture, prompts: ['a fox', long] }, /Prompt 2 .*4,000 characters/],
  ])('%s says so instead of a bare failure', async (channel, request, reason) => {
    await expect(invoke(channel, request)).resolves.toEqual({ success: false, error: expect.stringMatching(reason) });
    expect(harness.post).not.toHaveBeenCalled();
  });

  it('a portrait clip is sent', async () => {
    harness.post.mockResolvedValue({ data: { job_id: 'clip-1' } });
    await expect(invoke('generation:generate-video', { ...clip, width: 1080, height: 1920 })).resolves.toEqual({
      success: true,
      jobId: 'clip-1',
    });
  });
});

describe('backend request timeouts', () => {
  it('builds the shared backend client with a 30s default timeout', () => {
    expect(harness.createConfig).toEqual({ timeout: 30_000 });
  });

  it('lets a long synchronous backend operation outlive the control timeout', async () => {
    harness.post.mockReset().mockResolvedValue({ data: { records_indexed: 3, warnings: [] } });

    await invoke('models:scan');

    const config = harness.post.mock.calls[0][2] as { timeout?: number };
    expect(config.timeout).toBe(10 * 60_000);
  });
});

describe('backend error logging', () => {
  it('logs only the message and status, never the token-bearing request config', async () => {
    const secret = 'backend-token-should-never-be-logged';
    const axiosError = Object.assign(new Error('Request failed with status code 500'), {
      isAxiosError: true,
      config: { headers: { 'x-vision-studio-token': secret, 'X-HF-Token': secret } },
      response: { status: 500, data: {} },
    });
    harness.post.mockReset().mockRejectedValue(axiosError);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const result = await invoke('generation:generate-image', {
        prompt: 'a cat',
        width: 512,
        height: 512,
        steps: 20,
        cfg_scale: 7,
      });

      expect(result.success).toBe(false);
      const logged = consoleError.mock.calls.map((call) => call.map(String).join(' ')).join('\n');
      expect(logged).toContain('Request failed with status code 500 (HTTP 500)');
      expect(logged).not.toContain(secret);
      for (const call of consoleError.mock.calls) {
        for (const arg of call) expect(typeof arg).toBe('string');
      }
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('generation:enhance-prompt (Local route)', () => {
  beforeEach(() => {
    harness.post.mockReset();
    harness.get.mockReset();
  });

  it('adds success to the bare backend body so the renderer accepts it', async () => {
    harness.post.mockResolvedValue({
      data: { mode: 'clarify', prompt: 'a cat, soft window light', variations: [] },
    });

    const result = await invoke('generation:enhance-prompt', { prompt: 'a cat', mode: 'clarify' });

    expect(harness.post).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/prompts/enhance',
      { prompt: 'a cat', mode: 'clarify' },
      expect.any(Object),
    );
    expect(result).toEqual({
      success: true,
      mode: 'clarify',
      prompt: 'a cat, soft window light',
      variations: [],
    });
  });

  it('reports a body with no prompt as a failure, not a silent success', async () => {
    harness.post.mockResolvedValue({ data: { mode: 'clarify', variations: [] } });

    const result = await invoke('generation:enhance-prompt', { prompt: 'a cat', mode: 'clarify' });

    expect(result).toMatchObject({ success: false, error: expect.any(String) });
  });

  it('returns success false with an error when the backend call fails', async () => {
    const error = Object.assign(new Error('Request failed with status code 422'), {
      response: { status: 422, data: { detail: 'bad mode' } },
    });
    harness.post.mockRejectedValue(error);

    const result = await invoke('generation:enhance-prompt', { prompt: 'a cat', mode: 'clarify' });

    expect(result.success).toBe(false);
    expect(typeof result.error).toBe('string');
  });

  it('refuses an unknown mode at the contract', async () => {
    await expect(invoke('generation:enhance-prompt', { prompt: 'a cat', mode: 'nope' })).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    });
    expect(harness.post).not.toHaveBeenCalled();
  });
});

describe('generation:cancel (Local route)', () => {
  beforeEach(() => {
    harness.post.mockReset();
    harness.get.mockReset();
  });

  it('answers with the SuccessResult the contract types, not the bare backend body', async () => {
    harness.post.mockResolvedValue({ data: { message: 'Job cancelled' } });

    const result = await invoke('generation:cancel', 'job-1');

    expect(harness.post.mock.calls[0][0]).toBe('http://127.0.0.1:8000/api/jobs/job-1/cancel');
    expect(result).toEqual({ success: true });
  });

  it('counts a job that already finished as nothing left to cancel', async () => {
    harness.post.mockResolvedValue({ data: { message: 'Job is already completed' } });

    expect(await invoke('generation:cancel', 'job-1')).toEqual({ success: true });
  });

  it('reports a backend failure as success false', async () => {
    harness.post.mockRejectedValue(refused());

    const result = await invoke('generation:cancel', 'job-1');

    expect(result.success).toBe(false);
    expect(typeof result.error).toBe('string');
  });
});

describe('app shutdown', () => {
  it('closes the socket and cancels reconnects on will-quit', () => {
    vi.useFakeTimers();
    try {
      const live = harness.sockets[harness.sockets.length - 1];
      const count = harness.sockets.length;
      harness.appListeners.get('will-quit')!();

      expect(live.terminated).toBe(true);
      live.emit('close');
      kickBackendWebSocket();
      vi.advanceTimersByTime(60_000);
      expect(harness.sockets).toHaveLength(count);
    } finally {
      vi.useRealTimers();
    }
  });
});
