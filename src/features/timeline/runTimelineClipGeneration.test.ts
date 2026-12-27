import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRateLimitedStatus } from '@/features/jobs/rateLimitedStatus.testutil';
import { useAppStore } from '@/store/appStore';
import { ClipRouteChoiceError, START_FRAME_NOT_SAVED_MESSAGE, runTimelineClipGeneration } from './runTimelineClipGeneration';
import {
  HUGGINGFACE_VIDEO_LORA_UNSUPPORTED_MESSAGE,
  OPENROUTER_LORA_UNSUPPORTED_MESSAGE,
} from '../../../shared/hostedLoraRouting';

describe('runTimelineClipGeneration', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: true,
      },
    }));
  });

  it('outlasts a three-minute job without tripping the status rate limit', async () => {
    vi.useFakeTimers();
    try {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({
        submitVideo: { success: true, jobId: 'long-job' },
        statuses: [],
      });
      const limited = makeRateLimitedStatus({
        job_id: 'long-job',
        type: 'video',
        created_at: '2026-12-23T08:00:00.000Z',
        result: { video: '/outputs/long-job/shot.mp4', duration: 4 },
      });
      electron.generation.getStatus = vi.fn(limited.getStatus) as never;

      const run = runTimelineClipGeneration({
        operation: 'generate',
        clipId: clip.id,
        sequenceId: sequence.id,
        input: {
          prompt: 'a long render',
          negativePrompt: '',
          generationType: 'video',
          model: 'svd',
          width: 1280,
          height: 720,
          steps: 25,
          cfgScale: 7.5,
          scheduler: 'Euler a',
          seed: 7,
          duration: 4,
          fps: 24,
        },
        electron,
      }).then(() => 'completed', (error: Error) => error.message);
      await vi.advanceTimersByTimeAsync(limited.runMs + 10_000);

      expect(await run).toBe('completed');
      expect(limited.refused()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('creates a timeline video variant from the selected image clip source', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-job-1' },
      statuses: [
        {
          job_id: 'timeline-job-1',
          status: 'processing',
          type: 'video',
          created_at: '2026-04-23T08:00:00.000Z',
          progress: 55,
        },
        {
          job_id: 'timeline-job-1',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:00:00.000Z',
          completed_at: '2026-04-23T08:00:08.000Z',
          progress: 100,
          result: {
            video: '/outputs/timeline-job-1/shot.mp4',
            duration: 4,
          },
        },
      ],
    });

    const result = await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'extend the launch reveal into a slow cinematic move',
        negativePrompt: 'glitch',
        generationType: 'video',
        model: 'svd',
        width: 1280,
        height: 720,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 7,
        duration: 4,
        fps: 24,
      },
      electron,
      pollIntervalMs: 0,
    });

    const state = useAppStore.getState();
    expect(electron.generation.generateVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        image_path: 'C:/vision-studio-output/source/frame.png',
        model: 'svd',
      }),
    );
    expect(result.cancelled).toBe(false);
    expect(state.timelineClips).toHaveLength(2);
    const createdClip = state.timelineClips.find((item) => item.id === result.clipId)!;
    expect(createdClip.startMs).toBeGreaterThanOrEqual(clip.startMs + clip.durationMs);
    expect(createdClip.generationBindingId).toBeTruthy();
    expect(state.mediaAssets.find((asset) => asset.id === createdClip.mediaAssetId)?.type).toBe('video');
  });

  it('regenerates an AI-bound clip in place and refreshes its binding summary', async () => {
    const { clip, bindingId } = seedAiBoundVideoClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-job-2' },
      statuses: [
        {
          job_id: 'timeline-job-2',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:10:00.000Z',
          completed_at: '2026-04-23T08:10:05.000Z',
          progress: 100,
          result: {
            video: '/outputs/timeline-job-2/refreshed.mp4',
            duration: 5,
          },
        },
      ],
    });

    const result = await runTimelineClipGeneration({
      operation: 'regenerate',
      clipId: clip.id,
      electron,
      pollIntervalMs: 0,
    });

    const state = useAppStore.getState();
    const refreshedClip = state.timelineClips.find((item) => item.id === clip.id)!;
    const refreshedBinding = state.clipGenerationBindings.find((binding) => binding.id === bindingId)!;
    const refreshedMediaAsset = state.mediaAssets.find((asset) => asset.id === refreshedClip.mediaAssetId)!;

    expect(result.cancelled).toBe(false);
    expect(refreshedClip.mediaAssetId).not.toBe('media-generated-video');
    expect(refreshedBinding.lastRunSummary?.status).toBe('complete');
    expect(refreshedBinding.lastRunSummary?.outputMediaAssetId).toBe(refreshedMediaAsset.id);
  });

  it('marks the binding failed, not queued, when the start is rejected by the bridge', async () => {
    const { clip, bindingId } = seedAiBoundVideoClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'never' },
      statuses: [],
    });
    electron.generation.generateVideo = vi.fn().mockRejectedValue(new Error('The main process refused the call.'));

    await expect(
      runTimelineClipGeneration({ operation: 'regenerate', clipId: clip.id, electron, pollIntervalMs: 0 }),
    ).rejects.toThrow('The main process refused the call.');

    const binding = useAppStore.getState().clipGenerationBindings.find((entry) => entry.id === bindingId)!;
    expect(binding.lastRunSummary?.status).toBe('failed');
    expect(binding.lastRunSummary?.errorMessage).toBe('The main process refused the call.');
  });

  it('extends an AI-bound motion clip and records the new continuation as a variant', async () => {
    const { clip, bindingId } = seedAiBoundVideoClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-job-3' },
      statuses: [
        {
          job_id: 'timeline-job-3',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:20:00.000Z',
          completed_at: '2026-04-23T08:20:04.000Z',
          progress: 100,
          result: {
            video: '/outputs/timeline-job-3/extend.mp4',
            duration: 4,
          },
        },
      ],
    });

    const result = await runTimelineClipGeneration({
      operation: 'extend',
      clipId: clip.id,
      electron,
      pollIntervalMs: 0,
    });

    const state = useAppStore.getState();
    const sourceBinding = state.clipGenerationBindings.find((binding) => binding.id === bindingId)!;
    const continuationClip = state.timelineClips.find((item) => item.id === result.clipId)!;

    expect(continuationClip.id).not.toBe(clip.id);
    expect(continuationClip.startMs).toBeGreaterThanOrEqual(clip.startMs + clip.durationMs);
    expect(sourceBinding.variantIds).toContain(continuationClip.id);
  });

  it('generates a candidate retake take for the selected clip range without replacing the clip', async () => {
    const { clip } = seedAiBoundVideoClip();
    const range = useAppStore.getState().createTimelineClipRetakeRange(clip.id, {
      startMs: 500,
      endMs: 1750,
    })!;
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-retake-job-1' },
      statuses: [
        {
          job_id: 'timeline-retake-job-1',
          status: 'processing',
          type: 'video',
          created_at: '2026-04-23T08:25:00.000Z',
          progress: 35,
        },
        {
          job_id: 'timeline-retake-job-1',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:25:00.000Z',
          completed_at: '2026-04-23T08:25:05.000Z',
          progress: 100,
          result: {
            video: '/outputs/timeline-retake-job-1/retake.mp4',
            duration: 1.25,
          },
        },
      ],
    });

    const result = await runTimelineClipGeneration({
      operation: 'retake',
      clipId: clip.id,
      retakeRangeId: range.id,
      input: {
        prompt: 'make the hand motion cleaner',
      },
      electron,
      pollIntervalMs: 0,
    });

    const state = useAppStore.getState();
    const unchangedClip = state.timelineClips.find((item) => item.id === clip.id)!;
    const take = state.clipRetakeTakes.find((item) => item.id === result.retakeTakeId)!;
    const takeMediaAsset = state.mediaAssets.find((asset) => asset.id === take.mediaAssetId)!;
    const updatedRange = unchangedClip.retakeRanges.find((item) => item.id === range.id)!;

    expect(electron.generation.generateVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: 'make the hand motion cleaner',
        image_path: 'C:/vision-studio-output/source/frame.png',
        duration: 2,
      }),
    );
    expect(result.cancelled).toBe(false);
    expect(result.clipId).toBe(clip.id);
    expect(state.timelineClips).toHaveLength(2);
    expect(unchangedClip.mediaAssetId).toBe('media-generated-video');
    expect(take.status).toBe('candidate');
    expect(take.prompt).toBe('make the hand motion cleaner');
    expect(take.model).toBe('svd');
    expect(take.settings).toEqual(
      expect.objectContaining({
        sourceClipId: clip.id,
        operation: 'retake',
        retakeRangeStartMs: 500,
        retakeRangeEndMs: 1750,
        retakeRangeDurationMs: 1250,
        jobId: 'timeline-retake-job-1',
      }),
    );
    expect(takeMediaAsset.type).toBe('video');
    expect(updatedRange.candidateTakeIds).toContain(take.id);
    expect(updatedRange.status).toBe('candidate');
  });

  it('resolves visible canvas control layers into image timeline generation requests', async () => {
    const { sequence, clip, scene } = seedImageTimelineClip();
    const state = useAppStore.getState();

    state.createCanvasControlLayer(scene.id, {
      name: 'Pose Guide',
      type: 'controlnet',
      sourceMediaAssetId: 'media-source-image',
      preprocessor: 'openpose',
      mask: {
        type: 'rectangle',
        points: [
          { x: 20, y: 30 },
          { x: 180, y: 30 },
          { x: 180, y: 180 },
          { x: 20, y: 180 },
        ],
        bounds: { x: 20, y: 30, width: 160, height: 150 },
        featherRadius: 2,
        blendEdges: true,
      },
    });
    state.createCanvasControlLayer(scene.id, {
      name: 'Repair Mask',
      type: 'inpaint-mask',
      prompt: 'repair the jacket seam',
      mask: {
        type: 'rectangle',
        points: [
          { x: 260, y: 120 },
          { x: 380, y: 120 },
          { x: 380, y: 280 },
          { x: 260, y: 280 },
        ],
        bounds: { x: 260, y: 120, width: 120, height: 160 },
        featherRadius: 2,
        blendEdges: true,
      },
    });

    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-image-job-1' },
      statuses: [
        {
          job_id: 'timeline-image-job-1',
          status: 'completed',
          type: 'image',
          created_at: '2026-04-23T08:30:00.000Z',
          completed_at: '2026-04-23T08:30:03.000Z',
          progress: 100,
          result: {
            images: ['/outputs/timeline-image-job-1/frame.png'],
          },
        },
      ],
    });

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'hero portrait cleanup',
        negativePrompt: 'artifacting',
        generationType: 'image',
        model: 'flux-dev',
        width: 1280,
        height: 720,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 9,
      },
      electron,
      pollIntervalMs: 0,
    });

    expect(electron.generation.generateImage).toHaveBeenCalledWith(
      expect.objectContaining({
        controlnet: [
          expect.objectContaining({
            layer_name: 'Pose Guide',
            source_path: 'C:/vision-studio-output/source/frame.png',
            preprocessor: 'openpose',
          }),
        ],
        image_path: 'C:/vision-studio-output/source/frame.png',
        inpaint: expect.objectContaining({
          layer_name: 'Repair Mask',
        }),
      }),
    );
  });

  it('follows a long local job past the old 120-poll ceiling instead of timing out (#J1)', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const processingStatuses: Array<Record<string, unknown>> = Array.from({ length: 300 }, (_, index) => ({
      job_id: 'timeline-image-job-local-slow',
      status: 'processing',
      type: 'image',
      created_at: '2026-04-24T08:30:00.000Z',
      progress: Math.min(99, index / 3),
    }));
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-image-job-local-slow' },
      statuses: [
        ...processingStatuses,
        {
          job_id: 'timeline-image-job-local-slow',
          status: 'completed',
          type: 'image',
          created_at: '2026-04-24T08:30:00.000Z',
          completed_at: '2026-04-24T08:40:00.000Z',
          progress: 100,
          result: { images: ['/outputs/timeline-image-job-local-slow/frame.png'] },
        },
      ],
    });

    const result = await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'slow local render',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
    });

    expect(result.cancelled).toBe(false);
    expect(electron.generation.getStatus).toHaveBeenCalledTimes(301);
  });

  it('polls beyond 120 attempts when on the OpenRouter still-image route', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));

    const { sequence, clip } = seedImageTimelineClip();

    const processingStatuses: Array<Record<string, unknown>> = Array.from({ length: 130 }, () => ({
      job_id: 'timeline-image-job-openrouter-slow',
      status: 'processing',
      type: 'image',
      created_at: '2026-04-24T08:30:00.000Z',
      progress: 50,
    }));
    const completedStatus: Record<string, unknown> = {
      job_id: 'timeline-image-job-openrouter-slow',
      status: 'completed',
      type: 'image',
      created_at: '2026-04-24T08:30:00.000Z',
      completed_at: '2026-04-24T08:32:30.000Z',
      progress: 100,
      result: {
        images: ['/outputs/timeline-image-job-openrouter-slow/frame.png'],
      },
    };

    const electron = makeElectronGenerationMock({
      openRouterImageEnabled: true,
      submitImage: { success: true, jobId: 'timeline-image-job-openrouter-slow' },
      statuses: [...processingStatuses, completedStatus],
    });

    const result = await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'slow hosted render',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
    });

    expect(result.cancelled).toBe(false);
    expect(electron.generation.getStatus).toHaveBeenCalledTimes(131);
  });

  it('allows hosted still-image timeline generations while the backend is offline', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));

    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      openRouterImageEnabled: true,
      submitImage: { success: true, jobId: 'timeline-image-job-openrouter' },
      statuses: [
        {
          job_id: 'timeline-image-job-openrouter',
          status: 'completed',
          type: 'image',
          created_at: '2026-04-24T08:30:00.000Z',
          completed_at: '2026-04-24T08:30:03.000Z',
          progress: 100,
          result: {
            images: ['/outputs/timeline-image-job-openrouter/frame.png'],
          },
        },
      ],
    });

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'hero portrait cleanup',
        negativePrompt: 'artifacting',
        generationType: 'image',
        model: 'flux-dev',
        width: 1280,
        height: 720,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 9,
      },
      electron,
      pollIntervalMs: 0,
    });

    expect(electron.generation.generateImage).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'google/gemini-2.5-flash-image',
      }),
    );
  });

  it('routes a HuggingFace still-image timeline generation through the HF model while offline', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));

    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      huggingFaceImageEnabled: true,
      huggingFaceImageModel: 'black-forest-labs/FLUX.1-schnell',
      submitImage: { success: true, jobId: 'timeline-image-job-hf' },
      statuses: [
        {
          job_id: 'timeline-image-job-hf',
          status: 'completed',
          type: 'image',
          created_at: '2026-04-24T08:30:00.000Z',
          completed_at: '2026-04-24T08:30:03.000Z',
          progress: 100,
          result: {
            images: ['/outputs/timeline-image-job-hf/frame.png'],
          },
        },
      ],
    });

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'hero portrait cleanup',
        generationType: 'image',
        model: 'flux-dev',
        width: 1280,
        height: 720,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 9,
      },
      electron,
      pollIntervalMs: 0,
    });

    // Backend offline must not block the hosted route, and the local checkpoint
    // id must be replaced by the account's HuggingFace image model.
    expect(electron.generation.generateImage).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'black-forest-labs/FLUX.1-schnell',
      }),
    );
  });

  it('routes a HuggingFace video timeline generation through the HF video model while offline', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));

    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      huggingFaceVideoEnabled: true,
      huggingFaceVideoModel: 'Lightricks/LTX-Video',
      submitVideo: { success: true, jobId: 'timeline-video-job-hf' },
      statuses: [
        {
          job_id: 'timeline-video-job-hf',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-24T08:40:00.000Z',
          completed_at: '2026-04-24T08:40:06.000Z',
          progress: 100,
          result: {
            video: '/outputs/timeline-video-job-hf/shot.mp4',
            duration: 4,
          },
        },
      ],
    });

    const result = await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'cinematic dolly across the launch pad',
        generationType: 'video',
        // The renderer hands the runner the LOCAL video model; the runner must
        // override it with the account's HuggingFace video model.
        model: 'svd',
        width: 1280,
        height: 720,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 9,
        duration: 4,
        fps: 24,
      },
      electron,
      pollIntervalMs: 0,
    });

    // Backend offline must NOT block the hosted video route, and the local
    // checkpoint id 'svd' must be replaced by the account's HF video model.
    expect(result.cancelled).toBe(false);
    expect(electron.generation.generateVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'Lightricks/LTX-Video',
      }),
    );
    expect(electron.generation.generateVideo).not.toHaveBeenCalledWith(
      expect.objectContaining({ model: 'svd' }),
    );
  });

  it('blocks HuggingFace video with a config error (not backend-offline) when no video model is selected', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));

    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      huggingFaceVideoEnabled: true,
      huggingFaceVideoModel: '', // token stored, but no model selected
      submitVideo: { success: true, jobId: 'timeline-video-job-hf-misconfigured' },
      statuses: [],
    });

    await expect(
      runTimelineClipGeneration({
        operation: 'generate',
        clipId: clip.id,
        sequenceId: sequence.id,
        input: {
          prompt: 'cinematic dolly across the launch pad',
          generationType: 'video',
          model: 'svd',
          width: 1280,
          height: 720,
          steps: 25,
          cfgScale: 7.5,
          scheduler: 'Euler a',
          seed: 9,
          duration: 4,
          fps: 24,
        },
        electron,
        pollIntervalMs: 0,
      }),
    ).rejects.toThrow('Select a HuggingFace video model for the active account before generating.');

    // The misconfigured hosted route surfaced its own error before any submit.
    expect(electron.generation.generateVideo).not.toHaveBeenCalled();
  });

  it('bails before submitting any HTTP call when the signal is pre-aborted', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'never-submitted' },
      statuses: [],
    });
    const controller = new AbortController();
    controller.abort();

    const result = await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'pre-aborted',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
      signal: controller.signal,
    });

    expect(electron.generation.generateImage).not.toHaveBeenCalled();
    expect(electron.generation.getStatus).not.toHaveBeenCalled();
    expect(result.cancelled).toBe(true);
  });

  it('stops polling when the signal aborts mid-flight', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const processingStatuses: Array<Record<string, unknown>> = Array.from({ length: 200 }, () => ({
      job_id: 'timeline-aborted',
      status: 'processing',
      type: 'image',
      created_at: '2026-04-24T08:30:00.000Z',
      progress: 50,
    }));

    const controller = new AbortController();
    let getStatusCalls = 0;
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-aborted' },
      statuses: processingStatuses,
    });
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      getStatusCalls += 1;
      if (getStatusCalls === 3) {
        controller.abort();
      }
      return baseGetStatus(jobId);
    });

    const result = await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'mid-flight abort',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
      signal: controller.signal,
    }).catch((error) => {
      // signal-abort path may either throw or return cancelled - accept either,
      // and assert via call count rather than result shape
      expect(error).toBeInstanceOf(Error);
      return { cancelled: true } as const;
    });

    expect(electron.generation.getStatus.mock.calls.length).toBeLessThan(10);
    expect(result.cancelled).toBe(true);
  });

  it('calls electron.generation.cancel(jobId) when signal aborts mid-poll', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const processingStatuses: Array<Record<string, unknown>> = Array.from({ length: 200 }, () => ({
      job_id: 'timeline-cancel-mid',
      status: 'processing',
      type: 'image',
      created_at: '2026-04-24T08:30:00.000Z',
      progress: 50,
    }));

    const controller = new AbortController();
    let getStatusCalls = 0;
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-cancel-mid' },
      statuses: processingStatuses,
    });
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      getStatusCalls += 1;
      if (getStatusCalls === 2) {
        controller.abort();
      }
      return baseGetStatus(jobId);
    });

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'cancel mid flight',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
      signal: controller.signal,
    }).catch(() => undefined);

    expect(electron.generation.cancel).toHaveBeenCalledWith('timeline-cancel-mid');
  });

  it('does not let a notify throw shadow the original generation failure', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-notify-shadow' },
      statuses: [
        {
          job_id: 'timeline-notify-shadow',
          status: 'failed',
          type: 'image',
          created_at: '2026-04-24T08:30:00.000Z',
          completed_at: '2026-04-24T08:30:01.000Z',
          progress: 0,
          error: 'Underlying model rejected the prompt.',
        },
      ],
    });
    // Notification service throws (e.g., toast layer down, perms denied).
    electron.notifications.notify = vi.fn().mockRejectedValue(new Error('notify exploded'));

    // The runner must surface the ORIGINAL generation error, not 'notify exploded'.
    await expect(
      runTimelineClipGeneration({
        operation: 'generate',
        clipId: clip.id,
        sequenceId: sequence.id,
        input: {
          prompt: 'force a backend failure',
          generationType: 'image',
          model: 'flux-dev',
          width: 1024,
          height: 1024,
          steps: 25,
          cfgScale: 7.5,
          scheduler: 'Euler a',
          seed: 11,
        },
        electron,
        pollIntervalMs: 0,
      }),
    ).rejects.toThrow('Underlying model rejected the prompt.');
  });

  it('drops unknown statuses from getStatus rather than writing them to the store', async () => {
    // A future-version backend returning a status outside the JobStatus enum
    // must not corrupt the store. Runner should keep going and reach the
    // real terminal status without ever writing 'paused' to the job record.
    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-unknown-status' },
      statuses: [
        {
          job_id: 'timeline-unknown-status',
          status: 'paused' as unknown as 'processing',
          type: 'image',
          created_at: '2026-04-24T08:30:00.000Z',
          progress: 50,
        },
        {
          job_id: 'timeline-unknown-status',
          status: 'completed',
          type: 'image',
          created_at: '2026-04-24T08:30:00.000Z',
          completed_at: '2026-04-24T08:30:05.000Z',
          progress: 100,
          result: {
            images: ['/outputs/timeline-unknown-status/image-1.png'],
          },
        },
      ],
    });
    const seenStatuses = new Set<string>();
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      const before = useAppStore.getState().activeJobs.find((entry) => entry.id === jobId);
      if (before) seenStatuses.add(before.status);
      const next = await baseGetStatus(jobId);
      const after = useAppStore.getState().activeJobs.find((entry) => entry.id === jobId);
      if (after) seenStatuses.add(after.status);
      return next;
    });

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'unknown status from backend',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
    });

    expect(seenStatuses.has('paused')).toBe(false);
  });

  it('does not crash when the parent clip (and its binding) is deleted mid-poll', async () => {
    // Background: a parallel mutation -- typically the user deleting the
    // clip from the timeline -- prunes the binding from the store while a
    // regenerate is in flight. The runner used to look the binding back up
    // with a non-null assertion (find(...)!), spread the resulting
    // undefined into upsertClipGenerationBinding, and crash inside the
    // upsert when it tried to read .variantIds. Now the runner must
    // gracefully no-op the upsert and finish without throwing.
    const { clip } = seedAiBoundVideoClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-binding-pruned' },
      statuses: [
        {
          job_id: 'timeline-binding-pruned',
          status: 'processing',
          type: 'video',
          created_at: '2026-04-23T08:10:00.000Z',
          progress: 30,
        },
        {
          job_id: 'timeline-binding-pruned',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:10:00.000Z',
          completed_at: '2026-04-23T08:10:05.000Z',
          progress: 100,
          result: {
            video: '/outputs/timeline-binding-pruned/refreshed.mp4',
            duration: 5,
          },
        },
      ],
    });

    let getStatusCalls = 0;
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      getStatusCalls += 1;
      // After the first non-terminal poll, the user deletes the clip.
      // Binding gets pruned from store. Subsequent runner upserts must
      // not crash.
      if (getStatusCalls === 1) {
        useAppStore.getState().deleteTimelineClip(clip.id);
      }
      return baseGetStatus(jobId);
    });

    const result = await runTimelineClipGeneration({
      operation: 'regenerate',
      clipId: clip.id,
      electron,
      pollIntervalMs: 0,
    });

    // The deleted clip stays deleted: no binding is written back for it, and
    // the output waits in the media library.
    const state = useAppStore.getState();
    expect(result).toMatchObject({ cancelled: false, clipId: null, bindingId: null });
    expect(state.timelineClips.some((item) => item.id === clip.id)).toBe(false);
    expect(state.clipGenerationBindings.some((binding) => binding.clipId === clip.id)).toBe(false);
    expect(state.mediaAssets.some((asset) => asset.path.includes('timeline-binding-pruned/refreshed.mp4'))).toBe(true);
  });

  it('keeps a clip label renamed while its regenerate ran', async () => {
    const { clip } = seedAiBoundVideoClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-renamed' },
      statuses: [
        {
          job_id: 'timeline-renamed',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:10:00.000Z',
          completed_at: '2026-04-23T08:10:05.000Z',
          progress: 100,
          result: { video: '/outputs/timeline-renamed/refreshed.mp4', duration: 5 },
        },
      ],
    });
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      useAppStore.getState().updateTimelineClip(clip.id, { label: 'Renamed mid-run' });
      return baseGetStatus(jobId);
    });

    await runTimelineClipGeneration({ operation: 'regenerate', clipId: clip.id, electron, pollIntervalMs: 0 });

    const refreshed = useAppStore.getState().timelineClips.find((item) => item.id === clip.id)!;
    expect(refreshed.label).toBe('Renamed mid-run');
  });

  it('keeps a variant a parallel run recorded on the source binding while an extend ran', async () => {
    const { clip, bindingId } = seedAiBoundVideoClip();
    const electron = makeElectronGenerationMock({
      submitVideo: { success: true, jobId: 'timeline-parallel' },
      statuses: [
        {
          job_id: 'timeline-parallel',
          status: 'completed',
          type: 'video',
          created_at: '2026-04-23T08:20:00.000Z',
          completed_at: '2026-04-23T08:20:04.000Z',
          progress: 100,
          result: { video: '/outputs/timeline-parallel/extend.mp4', duration: 4 },
        },
      ],
    });
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      const store = useAppStore.getState();
      const source = store.clipGenerationBindings.find((binding) => binding.id === bindingId)!;
      store.upsertClipGenerationBinding({ ...source, variantIds: [...source.variantIds, 'clip-parallel-variant'] });
      return baseGetStatus(jobId);
    });

    const result = await runTimelineClipGeneration({ operation: 'extend', clipId: clip.id, electron, pollIntervalMs: 0 });

    const source = useAppStore.getState().clipGenerationBindings.find((binding) => binding.id === bindingId)!;
    expect(source.variantIds).toEqual(expect.arrayContaining(['clip-parallel-variant', result.clipId]));
  });

  it('preserves the last known progress when the signal aborts mid-poll', async () => {
    // We had real progress information from the last successful poll
    // before the abort fired. Setting progress to 0 in the cancel branch
    // misrepresents how far the cancelled job got -- a 73%-complete job
    // should not show 0% in the post-cancel job record.
    const { sequence, clip } = seedImageTimelineClip();
    const processingStatuses: Array<Record<string, unknown>> = [
      {
        job_id: 'timeline-progress-preserved',
        status: 'processing',
        type: 'image',
        created_at: '2026-04-24T08:30:00.000Z',
        progress: 27,
      },
      {
        job_id: 'timeline-progress-preserved',
        status: 'processing',
        type: 'image',
        created_at: '2026-04-24T08:30:00.000Z',
        progress: 73,
      },
      ...Array.from({ length: 10 }, () => ({
        job_id: 'timeline-progress-preserved',
        status: 'processing',
        type: 'image',
        created_at: '2026-04-24T08:30:00.000Z',
        progress: 73,
      })),
    ];

    const controller = new AbortController();
    let getStatusCalls = 0;
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'timeline-progress-preserved' },
      statuses: processingStatuses,
    });
    const baseGetStatus = electron.generation.getStatus;
    electron.generation.getStatus = vi.fn().mockImplementation(async (jobId: string) => {
      getStatusCalls += 1;
      const result = await baseGetStatus(jobId);
      // Abort right after the second status (progress: 73) is consumed.
      if (getStatusCalls === 2) {
        // Defer abort to after the loop body has updated the store with 73.
        setTimeout(() => controller.abort(), 0);
      }
      return result;
    });

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'progress preservation',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 5,
      signal: controller.signal,
    }).catch(() => undefined);

    const job = useAppStore.getState().completedJobs.find(
      (entry) => entry.id === 'timeline-progress-preserved',
    );
    expect(job?.status).toBe('cancelled');
    expect(job?.progress).toBe(73);
  });

  it('does NOT call cancel when signal is pre-aborted (no jobId yet)', async () => {
    const { sequence, clip } = seedImageTimelineClip();
    const electron = makeElectronGenerationMock({
      submitImage: { success: true, jobId: 'never-submitted' },
      statuses: [],
    });
    const controller = new AbortController();
    controller.abort();

    await runTimelineClipGeneration({
      operation: 'generate',
      clipId: clip.id,
      sequenceId: sequence.id,
      input: {
        prompt: 'pre-aborted',
        generationType: 'image',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        seed: 11,
      },
      electron,
      pollIntervalMs: 0,
      signal: controller.signal,
    });

    // Pre-abort bails before submit, so we have no jobId to cancel.
    expect(electron.generation.cancel).not.toHaveBeenCalled();
  });
  describe('carries every Generate setting into the timeline run', () => {
    const imageInput = {
      prompt: 'hero portrait',
      generationType: 'image' as const,
      model: 'sdxl',
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 7,
      scheduler: 'Euler a',
      seed: 9,
    };
    const videoInput = {
      ...imageInput,
      generationType: 'video' as const,
      model: 'ltx-video',
      duration: 4,
      fps: 24,
    };
    const loras = [
      { id: 'lora-a', weight: 0.8 },
      { id: 'lora-b', weight: 0.35 },
    ];

    function completed(jobId: string, type: 'image' | 'video', result: Record<string, unknown> = {}) {
      return {
        job_id: jobId,
        status: 'completed',
        type,
        created_at: '2026-04-23T08:30:00.000Z',
        completed_at: '2026-04-23T08:30:03.000Z',
        progress: 100,
        result:
          type === 'video'
            ? { video: `/outputs/${jobId}/shot.mp4`, duration: 4, ...result }
            : { images: [`/outputs/${jobId}/frame.png`], ...result },
      };
    }

    function sentImage(electron: ReturnType<typeof makeElectronGenerationMock>) {
      return electron.generation.generateImage.mock.calls[0][0] as Record<string, unknown>;
    }

    function sentVideo(electron: ReturnType<typeof makeElectronGenerationMock>) {
      return electron.generation.generateVideo.mock.calls[0][0] as Record<string, unknown>;
    }

    it.each(['image', 'video'] as const)('sends the LoRA mix with a %s run and records it on the clip', async (type) => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({
        submitImage: { success: true, jobId: 'lora-job' },
        submitVideo: { success: true, jobId: 'lora-job' },
        statuses: [completed('lora-job', type)],
      });

      const result = await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...(type === 'image' ? imageInput : videoInput), loras },
        electron,
        pollIntervalMs: 0,
      });

      expect((type === 'image' ? sentImage(electron) : sentVideo(electron)).loras).toEqual(loras);
      const binding = useAppStore.getState().clipGenerationBindings.find((item) => item.id === result.bindingId)!;
      expect(binding.settings.loras).toEqual(loras);
    });

    it('sends CLIP Skip 2, records it on the clip and leaves the default out', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-image-job', 'image')] });

      const result = await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...imageInput, clipSkip: 2 },
        electron,
        pollIntervalMs: 0,
      });

      expect(sentImage(electron).clip_skip).toBe(2);
      const binding = useAppStore.getState().clipGenerationBindings.find((item) => item.id === result.bindingId)!;
      expect(binding.settings.clipSkip).toBe(2);

      const plain = makeElectronGenerationMock({ statuses: [completed('timeline-image-job', 'image')] });
      await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...imageInput, clipSkip: 1 },
        electron: plain,
        pollIntervalMs: 0,
      });
      expect(sentImage(plain)).not.toHaveProperty('clip_skip');
    });

    it('leaves loras out of the request when the mix is empty', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-image-job', 'image')] });

      await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...imageInput, loras: [] },
        electron,
        pollIntervalMs: 0,
      });

      expect(sentImage(electron)).not.toHaveProperty('loras');
    });

    it.each(['regenerate', 'variant', 'extend', 'retake'] as const)(
      'reuses the LoRAs a clip was made with on %s',
      async (operation) => {
        const { clip, bindingId } = seedAiBoundVideoClip();
        const state = useAppStore.getState();
        const binding = state.clipGenerationBindings.find((item) => item.id === bindingId)!;
        state.upsertClipGenerationBinding({
          ...binding,
          model: 'ltx-video',
          settings: { ...binding.settings, loras },
        });
        const range = state.createTimelineClipRetakeRange(clip.id, { startMs: 0, endMs: 2000 })!;
        const electron = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });

        await runTimelineClipGeneration({
          operation,
          clipId: clip.id,
          ...(operation === 'retake' ? { retakeRangeId: range.id } : {}),
          electron,
          pollIntervalMs: 0,
        });

        expect(sentVideo(electron).loras).toEqual(loras);
      },
    );

    it('drops an emptied mix instead of reviving the clip record', async () => {
      const { clip, bindingId } = seedAiBoundVideoClip();
      const state = useAppStore.getState();
      const binding = state.clipGenerationBindings.find((item) => item.id === bindingId)!;
      state.upsertClipGenerationBinding({ ...binding, settings: { ...binding.settings, loras } });
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });

      await runTimelineClipGeneration({
        clipId: clip.id,
        input: { ...videoInput, loras: [] },
        electron,
        pollIntervalMs: 0,
      });

      expect(sentVideo(electron)).not.toHaveProperty('loras');
    });

    it('refuses LoRAs on the OpenRouter route instead of running without them', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({ openRouterImageEnabled: true });

      await expect(
        runTimelineClipGeneration({
          clipId: clip.id,
          sequenceId: sequence.id,
          input: { ...imageInput, loras },
          electron,
          pollIntervalMs: 0,
        }),
      ).rejects.toThrow(OPENROUTER_LORA_UNSUPPORTED_MESSAGE);
      expect(electron.generation.generateImage).not.toHaveBeenCalled();
    });

    it('resolves the one LoRA the HuggingFace image route can run, and refuses a stack', async () => {
      useAppStore.setState({
        availableModels: [
          {
            id: 'lora-hub', name: 'Hub LoRA', artifact_type: 'lora', capability: 'image',
            base_architecture: 'flux', source: 'huggingface', repo_id: 'org/hub-lora', revision: null,
            aux_repo_id: null, size: '', status: 'ready', tier: 'compatible', quality: 'balanced',
            runtime: 'local', hardware_class: 'creator', vram: '', description: '', license: null, gated: false,
          },
        ],
      });
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({
        huggingFaceImageEnabled: true,
        statuses: [completed('timeline-image-job', 'image')],
      });
      const run = (mix: typeof loras) =>
        runTimelineClipGeneration({
          clipId: clip.id,
          sequenceId: sequence.id,
          input: { ...imageInput, loras: mix },
          electron,
          pollIntervalMs: 0,
        });

      await expect(run(loras)).rejects.toThrow('exactly one LoRA');
      expect(electron.generation.generateImage).not.toHaveBeenCalled();

      await run([{ id: 'lora-hub', weight: 1 }]);
      expect(sentImage(electron)).toMatchObject({
        loras: [{ id: 'lora-hub', weight: 1 }],
        __huggingFaceLoraAdapter: 'org/hub-lora',
      });
    });

    it('refuses LoRAs on the HuggingFace video route instead of running without them', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({ huggingFaceVideoEnabled: true });

      await expect(
        runTimelineClipGeneration({
          clipId: clip.id,
          sequenceId: sequence.id,
          input: { ...videoInput, loras },
          electron,
          pollIntervalMs: 0,
        }),
      ).rejects.toThrow(HUGGINGFACE_VIDEO_LORA_UNSUPPORTED_MESSAGE);
      expect(electron.generation.generateVideo).not.toHaveBeenCalled();
    });

    it('honours a one-run provider override while the account stays on Local', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-image-job', 'image')] });
      const snapshot = await electron.accounts.list();
      snapshot.accounts[0].openRouter.apiKeyStored = true;
      snapshot.accounts[0].preferences.openRouterImageModel = 'google/gemini-2.5-flash-image';
      electron.accounts.list.mockResolvedValue(snapshot);

      await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...imageInput, providerOverride: 'openrouter' },
        electron,
        pollIntervalMs: 0,
      });

      expect(sentImage(electron)).toMatchObject({
        model: 'google/gemini-2.5-flash-image',
        __providerOverride: 'openrouter',
      });
    });

    // A clip made on a hosted provider names that provider's model, which the
    // local engine does not have. Its AI actions must not guess where to go.
    describe('repeats a hosted clip after the account is back on Local', () => {
      const operations = ['regenerate', 'variant', 'extend', 'retake'] as const;

      function seedHostedClip(settings: Record<string, unknown>, model = 'Lightricks/LTX-Video') {
        const seeded = seedAiBoundVideoClip();
        const state = useAppStore.getState();
        const binding = state.clipGenerationBindings.find((item) => item.id === seeded.bindingId)!;
        state.upsertClipGenerationBinding({ ...binding, model, settings: { ...binding.settings, ...settings } });
        const range = state.createTimelineClipRetakeRange(seeded.clip.id, { startMs: 0, endMs: 2000 })!;
        return { ...seeded, retakeRangeId: range.id };
      }

      const localAccount = async (hosted: { token?: boolean; key?: boolean } = {}) => {
        const electron = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });
        const snapshot = await electron.accounts.list();
        const [account] = snapshot.accounts;
        account.huggingFace.tokenStored = hosted.token ?? true;
        account.preferences.huggingFaceVideoModel = 'Lightricks/LTX-Video';
        account.openRouter.apiKeyStored = hosted.key ?? false;
        account.preferences.openRouterImageModel = 'google/gemini-2.5-flash-image';
        electron.accounts.list.mockResolvedValue(snapshot);
        return electron;
      };

      const rejection = async (run: Promise<unknown>) => {
        const error = await run.then(() => null, (reason: unknown) => reason);
        expect(error).toBeInstanceOf(ClipRouteChoiceError);
        return error as ClipRouteChoiceError;
      };

      it.each(operations)('asks where to run %s, and submits nothing', async (operation) => {
        const { clip, bindingId, retakeRangeId } = seedHostedClip({ provider: 'huggingface' });
        const before = useAppStore.getState().clipGenerationBindings.find((item) => item.id === bindingId);
        const electron = await localAccount();

        const error = await rejection(
          runTimelineClipGeneration({ operation, clipId: clip.id, retakeRangeId, electron, pollIntervalMs: 0 }),
        );

        expect(error.providers).toEqual(['huggingface']);
        expect(error.localModel).toBe('ltx-video');
        expect(electron.generation.generateVideo).not.toHaveBeenCalled();
        expect(electron.generation.generateImage).not.toHaveBeenCalled();
        expect(useAppStore.getState().clipGenerationBindings.find((item) => item.id === bindingId)).toEqual(before);
      });

      it.each(operations)('runs %s on the provider the user picked', async (operation) => {
        const { clip, retakeRangeId } = seedHostedClip({ provider: 'huggingface' });
        const electron = await localAccount();

        await runTimelineClipGeneration({
          operation, clipId: clip.id, retakeRangeId, electron, pollIntervalMs: 0,
          input: { providerOverride: 'huggingface' },
        });

        expect(sentVideo(electron)).toMatchObject({ model: 'Lightricks/LTX-Video', __providerOverride: 'huggingface' });
      });

      it('runs on the local model the user picked, and is a local clip from then on', async () => {
        const { clip, bindingId } = seedHostedClip({ provider: 'huggingface' });
        const electron = await localAccount();

        await runTimelineClipGeneration({
          operation: 'regenerate', clipId: clip.id, electron, pollIntervalMs: 0, input: { model: 'ltx-video' },
        });

        expect(sentVideo(electron).model).toBe('ltx-video');
        expect(sentVideo(electron)).not.toHaveProperty('__providerOverride');
        const binding = useAppStore.getState().clipGenerationBindings.find((item) => item.id === bindingId)!;
        expect(binding.model).toBe('ltx-video');
        expect(binding.settings.provider).toBe('local');
      });

      it('says what is missing when the picked provider has no credentials', async () => {
        const { clip } = seedHostedClip({ provider: 'huggingface' });
        const electron = await localAccount({ token: false });

        await expect(
          runTimelineClipGeneration({
            operation: 'regenerate', clipId: clip.id, electron, pollIntervalMs: 0,
            input: { providerOverride: 'huggingface' },
          }),
        ).rejects.toThrow('no token is stored');
        expect(electron.generation.generateVideo).not.toHaveBeenCalled();
      });

      it('recognises a clip from before the provider was recorded', async () => {
        const { clip } = seedHostedClip({});
        const error = await rejection(
          runTimelineClipGeneration({
            operation: 'regenerate', clipId: clip.id, electron: await localAccount(), pollIntervalMs: 0,
          }),
        );
        expect(error.providers).toEqual(['huggingface']);
      });

      it('offers only providers that are set up when an older still does not say which made it', async () => {
        const { clip, bindingId } = seedHostedClip({}, 'google/gemini-2.5-flash-image');
        const state = useAppStore.getState();
        const binding = state.clipGenerationBindings.find((item) => item.id === bindingId)!;
        state.upsertClipGenerationBinding({ ...binding, generationType: 'image' });

        const error = await rejection(
          runTimelineClipGeneration({
            operation: 'regenerate', clipId: clip.id, electron: await localAccount({ key: true, token: false }),
            pollIntervalMs: 0,
          }),
        );
        expect(error.providers).toEqual(['openrouter']);
      });

      it('does not ask for a clip made locally', async () => {
        const { clip } = seedHostedClip({ provider: 'local' }, 'ltx-video');
        const electron = await localAccount();
        await runTimelineClipGeneration({ operation: 'regenerate', clipId: clip.id, electron, pollIntervalMs: 0 });
        expect(sentVideo(electron).model).toBe('ltx-video');
      });

      it('records the provider of a one-run override', async () => {
        const { sequence, clip } = seedImageTimelineClip();
        const electron = await localAccount({ key: true });
        electron.generation.getStatus.mockResolvedValue(completed('timeline-image-job', 'image'));

        await runTimelineClipGeneration({
          clipId: clip.id, sequenceId: sequence.id, electron, pollIntervalMs: 0,
          input: { ...imageInput, providerOverride: 'openrouter' },
        });

        expect(useAppStore.getState().clipGenerationBindings.at(-1)).toMatchObject({
          model: 'google/gemini-2.5-flash-image',
          settings: { provider: 'openrouter' },
        });
      });
    });

    it.each(['image', 'video'] as const)('sends the acceleration settings with a local %s run', async (type) => {
      const { sequence, clip } = seedImageTimelineClip();
      useAppStore.setState((state) => ({
        accelerationSettings: { ...state.accelerationSettings, masterEnable: false },
      }));
      const electron = makeElectronGenerationMock({
        statuses: [
          completed(`timeline-${type}-job`, type, {
            acceleration: { applied: ['sdpa'], skipped: [], fell_back: [] },
          }),
        ],
      });

      await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: type === 'image' ? imageInput : videoInput,
        electron,
        pollIntervalMs: 0,
      });

      expect((type === 'image' ? sentImage(electron) : sentVideo(electron)).acceleration_settings).toMatchObject({
        master_enable: false,
      });
      expect(useAppStore.getState().lastAppliedAcceleration?.applied).toEqual(['sdpa']);
    });

    it('sends the denoising strength with a guided pass only', async () => {
      const { sequence, clip, scene } = seedImageTimelineClip();
      const run = async () => {
        const electron = makeElectronGenerationMock({ statuses: [completed('timeline-image-job', 'image')] });
        await runTimelineClipGeneration({
          clipId: clip.id,
          sequenceId: sequence.id,
          input: { ...imageInput, denoisingStrength: 0.4 },
          electron,
          pollIntervalMs: 0,
        });
        return sentImage(electron);
      };

      expect(await run()).not.toHaveProperty('denoising_strength');

      useAppStore.getState().createCanvasControlLayer(scene.id, {
        name: 'Repair Mask',
        type: 'inpaint-mask',
        mask: {
          type: 'rectangle',
          points: [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }],
          bounds: { x: 10, y: 10, width: 80, height: 80 },
          featherRadius: 2,
          blendEdges: true,
        },
      });
      expect((await run()).denoising_strength).toBe(0.4);
    });

    it('animates the Start Frame, keeps its bytes out of every record, and says so on regenerate', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const startFrame = 'data:image/png;base64,U1RBUlRGUkFNRQ==';
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });

      const result = await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...videoInput, model: 'svd', startFrameImage: startFrame },
        electron,
        pollIntervalMs: 0,
      });

      expect(sentVideo(electron).image_path).toBe(startFrame);
      const state = useAppStore.getState();
      const recorded = JSON.stringify([
        state.activeJobs, state.completedJobs, state.assetLibrary, state.mediaAssets, state.clipGenerationBindings,
      ]);
      expect(recorded).not.toContain('U1RBUlRGUkFNRQ');

      const again = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });
      await expect(
        runTimelineClipGeneration({ operation: 'regenerate', clipId: result.clipId!, electron: again, pollIntervalMs: 0 }),
      ).rejects.toThrow(START_FRAME_NOT_SAVED_MESSAGE);
      expect(again.generation.generateVideo).not.toHaveBeenCalled();
    });

    it('picks the run reference over the scene and board references, whatever their order', async () => {
      const { project, scene, sequence } = seedImageTimelineClip();
      const reference = (scope: 'project' | 'scene' | 'adhoc') => ({
        id: `reference-${scope}`,
        name: scope,
        scope,
        projectId: project.id,
        sceneId: scope === 'project' ? null : scene.id,
        clipId: null,
        items: [
          { id: `item-${scope}`, slot: 'motion' as const, mediaAssetId: null, path: `C:/refs/${scope}.png`, label: scope, orderIndex: 0 },
        ],
        notes: '',
        tags: [],
        createdAt: '2026-04-22T00:00:00.000Z',
        updatedAt: '2026-04-22T00:00:00.000Z',
      });
      useAppStore.setState({
        activeTimelineClipId: null,
        referenceSets: [reference('project'), reference('scene'), reference('adhoc')],
      });
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });

      await runTimelineClipGeneration({
        sequenceId: sequence.id,
        input: { ...videoInput, model: 'svd' },
        electron,
        pollIntervalMs: 0,
      });

      expect(sentVideo(electron).image_path).toBe('C:/refs/adhoc.png');
    });

    it.each([
      [500, 1750, 2],
      [0, 400, 1],
      [0, 2000, 2],
    ])('asks for whole seconds covering a retake of %i to %i ms', async (startMs, endMs, seconds) => {
      const { clip } = seedAiBoundVideoClip();
      const range = useAppStore.getState().createTimelineClipRetakeRange(clip.id, { startMs, endMs })!;
      const electron = makeElectronGenerationMock({ statuses: [completed('timeline-video-job', 'video')] });

      await runTimelineClipGeneration({
        operation: 'retake',
        clipId: clip.id,
        retakeRangeId: range.id,
        electron,
        pollIntervalMs: 0,
      });

      expect(sentVideo(electron).duration).toBe(seconds);
    });

    it('refuses a retake range longer than one video run can cover', async () => {
      const { clip } = seedAiBoundVideoClip();
      const state = useAppStore.getState();
      state.updateTimelineClip(clip.id, { durationMs: 14_000, sourceOutMs: 14_000 });
      const range = state.createTimelineClipRetakeRange(clip.id, { startMs: 0, endMs: 12_000 })!;
      const electron = makeElectronGenerationMock({});

      await expect(
        runTimelineClipGeneration({
          operation: 'retake',
          clipId: clip.id,
          retakeRangeId: range.id,
          electron,
          pollIntervalMs: 0,
        }),
      ).rejects.toThrow('at most 10 seconds');
      expect(electron.generation.generateVideo).not.toHaveBeenCalled();
    });

    it('returns what the backend left out, so the run never drops a LoRA silently', async () => {
      const { sequence, clip } = seedImageTimelineClip();
      const electron = makeElectronGenerationMock({
        statuses: [
          completed('timeline-image-job', 'image', {
            guided: { notices: ['The mask was ignored.'] },
            loras: { applied: [], skipped: [{ id: 'lora-a', reason: 'not installed' }] },
          }),
        ],
      });

      const result = await runTimelineClipGeneration({
        clipId: clip.id,
        sequenceId: sequence.id,
        input: { ...imageInput, loras: [loras[0]] },
        electron,
        pollIntervalMs: 0,
      });

      expect(result.notices).toEqual([
        'The mask was ignored.',
        'The LoRA lora-a was left out of this run: it is not installed.',
      ]);
    });
  });
});

function seedImageTimelineClip() {
  const state = useAppStore.getState();
  const project = state.createProject('Timeline Variant');
  const scene = state.addScene(project.id, { name: 'Timeline Shot' });
  const sequence = state.ensureTimelineSequenceForProject(project.id)!;
  const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;

  state.setActiveProject(project.id);
  state.setActiveScene(scene.id);

  state.upsertMediaAsset({
    id: 'media-source-image',
    legacyAssetId: null,
    jobId: null,
    name: 'Source Frame',
    type: 'image',
    source: 'generated',
    path: 'C:/vision-studio-output/source/frame.png',
    previewUrl: 'file:///C:/vision-studio-output/source/frame.png',
    thumbnailUrl: 'file:///C:/vision-studio-output/source/frame.png',
    posterUrl: null,
    width: 1280,
    height: 720,
    metadata: {},
    createdAt: '2026-04-23T00:00:00.000Z',
  });

  const clip = state.createTimelineClip({
    trackId: track.id,
    mediaAssetId: 'media-source-image',
    sceneId: scene.id,
    startMs: 0,
    durationMs: 2000,
    label: 'Opening Frame',
  })!;

  return { project, scene, sequence, track, clip };
}

function seedAiBoundVideoClip() {
  const state = useAppStore.getState();
  const { sequence } = seedImageTimelineClip();
  const imageTrack = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;
  const videoTrack = state.createTimelineTrack(sequence.id, { kind: 'video', name: 'AI Motion' })!;

  state.upsertMediaAsset({
    id: 'media-generated-video',
    legacyAssetId: null,
    jobId: 'job-video-source',
    name: 'Generated Shot',
    type: 'video',
    source: 'generated',
    path: 'C:/vision-studio-output/generated/source.mp4',
    previewUrl: 'C:/vision-studio-output/generated/source.mp4',
    thumbnailUrl: 'data:image/svg+xml;base64,video',
    posterUrl: 'C:/vision-studio-output/source/frame.png',
    durationMs: 4000,
    fps: 24,
    metadata: {},
    createdAt: '2026-04-23T00:10:00.000Z',
  });

  const clip = state.createTimelineClip({
    trackId: videoTrack.id,
    mediaAssetId: 'media-generated-video',
    startMs: 2000,
    durationMs: 4000,
    label: 'Generated Shot',
  })!;

  state.setActiveTimelineClip(clip.id);

  const bindingId = 'binding-generated-shot';
  state.upsertClipGenerationBinding({
    id: bindingId,
    clipId: clip.id,
    prompt: 'hero walks through volumetric light',
    negativePrompt: 'artifacting',
    model: 'svd',
    generationType: 'video',
    settings: {
      width: 1280,
      height: 720,
      steps: 20,
      cfgScale: 7,
      scheduler: 'Euler a',
      seed: 42,
      duration: 4,
      fps: 24,
      sourceMediaAssetId: 'media-source-image',
    },
    referenceSetIds: [],
    variantIds: [],
    lastRunSummary: {
      status: 'complete',
      outputMediaAssetId: 'media-generated-video',
      completedAt: '2026-04-23T00:10:10.000Z',
      errorMessage: null,
    },
  });

  expect(imageTrack).toBeTruthy();
  return { clip, bindingId };
}

function makeElectronGenerationMock(options: {
  submitImage?: { success: boolean; jobId?: string; error?: string };
  submitVideo?: { success: boolean; jobId?: string; error?: string };
  statuses?: Array<Record<string, unknown>>;
  openRouterImageEnabled?: boolean;
  huggingFaceImageEnabled?: boolean;
  huggingFaceImageModel?: string;
  huggingFaceVideoEnabled?: boolean;
  huggingFaceVideoModel?: string;
}) {
  const statuses = [...(options.statuses ?? [])];
  const imageGenerationProvider = options.huggingFaceImageEnabled
    ? 'huggingface'
    : options.openRouterImageEnabled
      ? 'openrouter'
      : 'local';
  const videoGenerationProvider = options.huggingFaceVideoEnabled ? 'huggingface' : 'local';
  const huggingFaceImageModel = options.huggingFaceImageEnabled
    ? options.huggingFaceImageModel ?? 'black-forest-labs/FLUX.1-schnell'
    : '';
  const huggingFaceVideoModel = options.huggingFaceVideoEnabled
    ? options.huggingFaceVideoModel ?? 'Lightricks/LTX-Video'
    : '';
  const huggingFaceTokenStored = Boolean(
    options.huggingFaceImageEnabled || options.huggingFaceVideoEnabled,
  );

  return {
    app: {
      getPath: vi.fn().mockResolvedValue('C:/Users/User/AppData/Roaming/VisionStudio'),
    },
    settings: {
      get: vi.fn().mockResolvedValue({
        defaultOutputPath: '',
      }),
    },
    accounts: {
      list: vi.fn().mockResolvedValue({
        activeAccountId: 'account-primary',
        accounts: [
          {
            id: 'account-primary',
            name: 'Primary',
            createdAt: '2026-04-24T00:00:00.000Z',
            updatedAt: '2026-04-24T00:00:00.000Z',
            preferences: {
              promptEnhancementProvider: 'local',
              openRouterModel: '',
              imageGenerationProvider,
              videoGenerationProvider,
              openRouterImageModel: options.openRouterImageEnabled ? 'google/gemini-2.5-flash-image' : '',
              huggingFaceModel: '',
              huggingFaceImageModel,
              huggingFaceVideoModel,
              fallbackProvider: null,
            },
            openRouter: {
              apiKeyStored: options.openRouterImageEnabled ?? false,
              keyLabel: options.openRouterImageEnabled ? 'Primary Key' : null,
              lastValidatedAt: options.openRouterImageEnabled ? '2026-04-24T00:00:00.000Z' : null,
            },
            huggingFace: {
              tokenStored: huggingFaceTokenStored,
              keyLabel: huggingFaceTokenStored ? 'HF Key' : null,
              lastValidatedAt: null,
            },
          },
        ],
      }),
    },
    generation: {
      generateImage: vi.fn().mockResolvedValue(options.submitImage ?? { success: true, jobId: 'timeline-image-job' }),
      generateVideo: vi.fn().mockResolvedValue(options.submitVideo ?? { success: true, jobId: 'timeline-video-job' }),
      getStatus: vi.fn().mockImplementation(async () => statuses.shift()),
      cancel: vi.fn().mockResolvedValue({ success: true }),
    },
    notifications: {
      notify: vi.fn().mockResolvedValue({ success: true }),
    },
  };
}
