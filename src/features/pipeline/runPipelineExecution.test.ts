import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findStyleTransferPreset } from '@/features/edit/styleTransferPresets';
import { runEditTool } from '@/features/edit/runEditTool';
import { landEditResult, type EditSource } from '@/features/edit/editSource';
import { useAppStore } from '@/store/appStore';
import type { PipelineStep } from '@/types/pipeline';
import {
  cancelPipelineRun,
  createStepRunners,
  pipelineUnsupportedReason,
  RUNNABLE_STEP_TYPES,
  STEP_RUNNERS,
  startPipelineRun,
  unsupportedStepMessage,
} from './runPipelineExecution';

function step(id: string, type: PipelineStep['type'], enabled = true): PipelineStep {
  return { id, type, label: type, params: {}, enabled };
}

function seedPipeline(steps: PipelineStep[]) {
  useAppStore.getState().createPipeline({ name: 'Test', description: '', steps });
  return useAppStore.getState().pipelines.find((p) => p.name === 'Test')!;
}

/** A runner that lands its output the way the real edit bridge does. */
function landingRunner(outputFor: (source: string) => string) {
  return vi.fn(async (_step: PipelineStep, source: string, _signal: AbortSignal, edit: EditSource) => {
    const out = outputFor(source);
    return { ok: true, output: landEditResult(useAppStore, edit.canvas, { path: out, preview: `preview:${out}` }) };
  });
}

describe('startPipelineRun', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  it('runs enabled steps in order, chaining each output into the next step', async () => {
    const pipeline = seedPipeline([step('a', 'upscale'), step('skip', 'face-restore', false), step('b', 'background-remove')]);
    const upscale = landingRunner((s) => `${s}+up`);
    const removeBg = landingRunner((s) => `${s}+bg`);

    const result = await startPipelineRun(pipeline.id, 'src.png', {
      runners: { upscale, 'background-remove': removeBg, 'face-restore': vi.fn() },
    });

    expect(result.status).toBe('complete');
    expect(upscale.mock.calls[0][1]).toBe('src.png');
    expect(removeBg.mock.calls[0][1]).toBe('src.png+up');
    const execution = useAppStore.getState().pipelineExecutions[0];
    expect(execution.status).toBe('complete');
    expect(execution.finalOutput).toBe('src.png+up+bg');
    expect(execution.stepResults.map((r) => r.status)).toEqual(['complete', 'skipped', 'complete']);
    expect(execution.stepResults[0].output).toBe('preview:src.png+up');
  });

  it('stays on its own picture when another one is opened while it runs', async () => {
    useAppStore.getState().setCurrentImage('preview:src.png', 'src.png');
    const pipeline = seedPipeline([step('a', 'upscale'), step('b', 'background-remove')]);
    const upscaled = landingRunner((s) => `${s}+up`);
    const upscale = vi.fn(async (...args: Parameters<typeof upscaled>) => {
      useAppStore.getState().setCurrentImage('preview:other.png', 'other.png');
      return upscaled(...args);
    });
    const removeBg = landingRunner((s) => `${s}+bg`);

    const result = await startPipelineRun(pipeline.id, 'src.png', { runners: { upscale, 'background-remove': removeBg } });

    expect(removeBg.mock.calls[0][1]).toBe('src.png+up');
    expect(result).toMatchObject({ status: 'complete', output: { path: 'src.png+up+bg', canvas: null } });
    expect(useAppStore.getState().currentImageAssetPath).toBe('other.png');
  });

  it('lands on the Edit canvas when the picture is still open', async () => {
    useAppStore.getState().setCurrentImage('preview:src.png', 'src.png');
    const pipeline = seedPipeline([step('a', 'upscale'), step('b', 'background-remove')]);
    await startPipelineRun(pipeline.id, 'src.png', {
      runners: { upscale: landingRunner((s) => `${s}+up`), 'background-remove': landingRunner((s) => `${s}+bg`) },
    });
    expect(useAppStore.getState().currentImageAssetPath).toBe('src.png+up+bg');
  });

  it('keeps a step notice, such as no faces found, on that step', async () => {
    const pipeline = seedPipeline([step('f', 'face-restore')]);
    const faceRestore = vi.fn(async () => ({ ok: true, notice: 'No faces detected - the image is unchanged.' }));

    await startPipelineRun(pipeline.id, 'src.png', { runners: { 'face-restore': faceRestore } });

    const execution = useAppStore.getState().pipelineExecutions[0];
    expect(execution.stepResults[0]).toMatchObject({
      status: 'complete',
      notice: 'No faces detected - the image is unchanged.',
    });
  });

  it('refuses an unsupported step before running anything', async () => {
    const pipeline = seedPipeline([step('a', 'upscale'), step('b', 'custom')]);
    const upscale = landingRunner((s) => `${s}+up`);

    const result = await startPipelineRun(pipeline.id, 'src.png', { runners: { upscale } });

    expect(result).toMatchObject({ status: 'error', error: unsupportedStepMessage('custom') });
    expect(upscale).not.toHaveBeenCalled();
    const execution = useAppStore.getState().pipelineExecutions[0];
    expect(execution.status).toBe('error');
    expect(execution.stepResults[1]).toMatchObject({ status: 'error', error: unsupportedStepMessage('custom') });
  });

  it('stops at a failing step and surfaces its message', async () => {
    const pipeline = seedPipeline([step('a', 'upscale'), step('b', 'background-remove')]);
    const removeBg = vi.fn();
    const result = await startPipelineRun(pipeline.id, 'src.png', {
      runners: {
        upscale: vi.fn(async () => ({ ok: false, error: "install 'realesrgan' from the Foundry first." })),
        'background-remove': removeBg,
      },
    });

    expect(result.error).toMatch(/Foundry/);
    expect(removeBg).not.toHaveBeenCalled();
    expect(useAppStore.getState().pipelineExecutions[0].stepResults[0].status).toBe('error');
  });

  it('cancels a running execution through its abort signal', async () => {
    const pipeline = seedPipeline([step('a', 'upscale'), step('b', 'background-remove')]);
    let seenSignal: AbortSignal | null = null;
    const upscale = vi.fn(
      (_step: PipelineStep, _source: string, signal: AbortSignal) =>
        new Promise<{ ok: boolean }>((resolve) => {
          seenSignal = signal;
          signal.addEventListener('abort', () => resolve({ ok: false }));
        }),
    );
    const removeBg = vi.fn();

    const running = startPipelineRun(pipeline.id, 'src.png', { runners: { upscale, 'background-remove': removeBg } });
    await vi.waitFor(() => expect(seenSignal).not.toBeNull());
    const executionId = useAppStore.getState().pipelineExecutions[0].id;
    cancelPipelineRun(executionId);

    expect(await running).toMatchObject({ status: 'cancelled' });
    expect(seenSignal!.aborted).toBe(true);
    expect(removeBg).not.toHaveBeenCalled();
    expect(useAppStore.getState().pipelineExecutions[0].status).toBe('cancelled');
  });
});

describe('pipelineUnsupportedReason', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  it('can run every built-in pipeline', () => {
    for (const pipeline of useAppStore.getState().pipelines.filter((p) => p.isBuiltIn)) {
      expect([pipeline.name, pipelineUnsupportedReason(pipeline)]).toEqual([pipeline.name, null]);
    }
  });

  it('runs every step type the palette offers', () => {
    for (const type of RUNNABLE_STEP_TYPES) {
      expect(STEP_RUNNERS[type]).toBeTypeOf('function');
    }
    expect(RUNNABLE_STEP_TYPES).toEqual(
      expect.arrayContaining(['denoise', 'sharpen', 'color-correct', 'blur', 'crop-resize']),
    );
  });

  it('names a saved Custom step as one that cannot run', () => {
    const pipeline = seedPipeline([step('a', 'upscale'), step('b', 'custom')]);
    expect(RUNNABLE_STEP_TYPES).not.toContain('custom');
    expect(pipelineUnsupportedReason(pipeline)).toBe(unsupportedStepMessage('custom'));
    expect(unsupportedStepMessage('custom')).toBe(
      'Custom steps cannot run in Vision Studio, so this pipeline cannot run. Remove the step or turn it off.',
    );
  });
});

describe('step runners send what the step settings show', () => {
  const signal = new AbortController().signal;
  const SOURCE: EditSource = { path: 'C:/a.png', preview: 'file:///C:/a.png', canvas: null };

  function withParams(type: PipelineStep['type'], params: Record<string, unknown>): PipelineStep {
    return { id: 's', type, label: type, params, enabled: true };
  }

  function makeRunners() {
    const editTool = vi.fn(async () => ({ ok: true }));
    const guidedTool = vi.fn(async () => ({ ok: true }));
    const pixelStep = vi.fn(async () => ({ ok: true }));
    const runners = createStepRunners({ editTool, guidedTool, pixelStep });
    return { editTool, guidedTool, pixelStep, runners };
  }

  it('passes the chosen Real-ESRGAN model and face enhance to the upscale job', async () => {
    const { editTool, runners } = makeRunners();
    await runners.upscale!(withParams('upscale', { scale: 2, model: 'anime', face_enhance: true }), 'C:/a.png', signal, SOURCE);
    expect(editTool).toHaveBeenCalledWith(
      'upscale',
      { source_path: 'C:/a.png', scale: 2, model: 'anime', face_enhance: true },
      { signal, source: SOURCE },
    );
  });

  it('runs a stored SwinIR upscale as the Real-ESRGAN the panel now shows', async () => {
    const { editTool, runners } = makeRunners();
    await runners.upscale!(withParams('upscale', { model: 'SwinIR', scale: 4 }), 'C:/a.png', signal, SOURCE);
    expect(editTool).toHaveBeenCalledWith(
      'upscale',
      { source_path: 'C:/a.png', scale: 4, model: 'general', face_enhance: false },
      { signal, source: SOURCE },
    );
  });

  it('runs a Lanczos upscale on this machine, never as an AI job', async () => {
    const { editTool, pixelStep, runners } = makeRunners();
    const lanczos = withParams('upscale', { model: 'Lanczos', scale: 2 });
    await runners.upscale!(lanczos, 'C:/a.png', signal, SOURCE);
    expect(editTool).not.toHaveBeenCalled();
    expect(pixelStep).toHaveBeenCalledWith(lanczos, 'C:/a.png', signal, SOURCE);
  });

  it('sends face restore strength in the 0 to 100 whole numbers the backend takes', async () => {
    const { editTool, runners } = makeRunners();
    await runners['face-restore']!(withParams('face-restore', { strength: 0.8 }), 'C:/a.png', signal, SOURCE);
    await runners['face-restore']!(withParams('face-restore', { model: 'CodeFormer', strength: 0.555 }), 'C:/a.png', signal, SOURCE);
    expect(editTool).toHaveBeenNthCalledWith(1, 'restore-faces', { source_path: 'C:/a.png', strength: 80 }, { signal, source: SOURCE });
    expect(editTool).toHaveBeenNthCalledWith(2, 'restore-faces', { source_path: 'C:/a.png', strength: 56 }, { signal, source: SOURCE });
  });

  it('sends background removal edge refinement, 50 when the step has none', async () => {
    const { editTool, runners } = makeRunners();
    await runners['background-remove']!(withParams('background-remove', {}), 'C:/a.png', signal, SOURCE);
    await runners['background-remove']!(withParams('background-remove', { model: 'SAM', edge_refinement: 30 }), 'C:/a.png', signal, SOURCE);
    expect(editTool).toHaveBeenNthCalledWith(1, 'remove-background', { source_path: 'C:/a.png', edge_refinement: 50 }, { signal, source: SOURCE });
    expect(editTool).toHaveBeenNthCalledWith(2, 'remove-background', { source_path: 'C:/a.png', edge_refinement: 30 }, { signal, source: SOURCE });
  });

  it('sends the style preset, the description and the strength the panel shows', async () => {
    const { guidedTool, runners } = makeRunners();
    await runners['style-transfer']!(
      withParams('style-transfer', { style: 'monet', prompt: 'a harbour at dawn', strength: 0.5 }),
      'C:/a.png',
      signal,
      SOURCE,
    );
    expect(guidedTool).toHaveBeenCalledWith(
      'style-transfer',
      {
        source_path: 'C:/a.png',
        styleModifier: findStyleTransferPreset('monet')!.modifier,
        prompt: 'a harbour at dawn',
        styleStrength: 50,
      },
      { signal, source: SOURCE },
    );
  });

  it('runs a stored style transfer with no settings, or old ones, as the panel shows it', async () => {
    const { guidedTool, runners } = makeRunners();
    // The old built-in's hidden 'artistic' style and a reference path nothing read.
    await runners['style-transfer']!(
      withParams('style-transfer', { style: 'artistic', referencePath: 'C:/ref.png' }),
      'C:/a.png',
      signal,
      SOURCE,
    );
    expect(guidedTool).toHaveBeenCalledWith(
      'style-transfer',
      {
        source_path: 'C:/a.png',
        styleModifier: findStyleTransferPreset('van-gogh')!.modifier,
        prompt: '',
        styleStrength: 80,
      },
      { signal, source: SOURCE },
    );
  });

  it('runs a stored step that has no params with the defaults the panel shows', async () => {
    const { editTool, guidedTool, runners } = makeRunners();
    const bare = (type: PipelineStep['type']) => withParams(type, undefined as unknown as Record<string, unknown>);
    await runners.upscale!(bare('upscale'), 'C:/a.png', signal, SOURCE);
    await runners['face-restore']!(bare('face-restore'), 'C:/a.png', signal, SOURCE);
    await runners['background-remove']!(bare('background-remove'), 'C:/a.png', signal, SOURCE);
    await runners['style-transfer']!(bare('style-transfer'), 'C:/a.png', signal, SOURCE);
    expect(editTool.mock.calls.map((call) => (call as unknown[])[1])).toEqual([
      { source_path: 'C:/a.png', scale: 4, model: 'general', face_enhance: false },
      { source_path: 'C:/a.png', strength: 80 },
      { source_path: 'C:/a.png', edge_refinement: 50 },
    ]);
    expect(guidedTool).toHaveBeenCalledWith(
      'style-transfer',
      expect.objectContaining({ styleStrength: 80, prompt: '' }),
      { signal, source: SOURCE },
    );
  });

  it("puts the backend's install refusal for the anime weights on the step", async () => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState({
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
    });
    const refusal =
      "The AI upscale weights are not installed - install 'edit-realesrgan-x4plus-anime' from the Foundry first.";
    const electron = {
      app: { getPath: vi.fn(async () => 'C:/users/u/AppData/Roaming/vision-studio') },
      settings: { get: vi.fn(async () => ({ defaultOutputPath: '' })) },
      generation: {
        editImage: vi.fn(async () => ({ success: true, jobId: 'job-1' })),
        getStatus: vi.fn(async () => ({
          job_id: 'job-1', status: 'failed', progress: 0, type: 'edit', error: refusal,
          created_at: '2026-12-21T00:00:00Z',
        })),
        cancel: vi.fn(async () => ({ success: true })),
      },
    };
    const runners = createStepRunners({
      editTool: (operation, params, options) =>
        runEditTool(operation, params, { ...options, electron: electron as never, pollIntervalMs: 0 }),
    });
    const pipeline = seedPipeline([
      { id: 'a', type: 'upscale', label: 'Upscale', params: { model: 'anime' }, enabled: true },
    ]);

    const result = await startPipelineRun(pipeline.id, 'C:/a.png', { runners });

    expect(electron.generation.editImage).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'upscale', model: 'anime' }),
    );
    expect(result).toMatchObject({ status: 'error', error: refusal });
    expect(useAppStore.getState().pipelineExecutions[0].stepResults[0]).toMatchObject({ status: 'error', error: refusal });
  });
});
