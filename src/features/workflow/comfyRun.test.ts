import { describe, expect, it } from 'vitest';

import type { WorkflowExecutionContext, WorkflowRecord } from '@/types/workflow';
import { DEFAULT_WORKFLOWS } from '@/store/slices/workflowSlice';
import { prepareComfyRunPrompt } from './comfyRun';

const SERVER_CHECKPOINTS = ['flux1-dev.safetensors', 'sd_xl_base_1.0.safetensors'];

const draft = {
  prompt: 'draft prompt',
  negativePrompt: 'draft negative',
  model: 'flux-dev',
  width: 1024,
  height: 1024,
  steps: 25,
  cfgScale: 7,
  scheduler: 'Euler a',
  seed: 42,
  generationType: 'image' as const,
};

function context(overrides: Partial<WorkflowExecutionContext> = {}): WorkflowExecutionContext {
  return { activeScenePrompt: null, activeSceneNegativePrompt: null, generationDraft: null, availableModels: [], ...overrides };
}

function baseline(ckpt = 'flux1-dev.safetensors'): WorkflowRecord {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.graph.nodes.model.inputs.ckpt_name = { kind: 'literal', value: ckpt };
  return workflow;
}

describe('prepareComfyRunPrompt', () => {
  it('fills empty prompt texts the way a local run does: the scene, then the draft', () => {
    const fromScene = prepareComfyRunPrompt(
      baseline(),
      context({ activeScenePrompt: 'scene prompt', activeSceneNegativePrompt: '', generationDraft: draft }),
      SERVER_CHECKPOINTS,
    );
    expect(fromScene.ok).toBe(true);
    if (!fromScene.ok) return;
    expect(fromScene.prompt.prompt.inputs.text).toBe('scene prompt');
    expect(fromScene.prompt.negative.inputs.text).toBe('draft negative');

    const fromDraft = prepareComfyRunPrompt(baseline(), context({ generationDraft: draft }), SERVER_CHECKPOINTS);
    expect(fromDraft.ok && fromDraft.prompt.prompt.inputs.text).toBe('draft prompt');
  });

  it('keeps the text typed in the graph', () => {
    const workflow = baseline();
    workflow.graph.nodes.prompt.inputs.text = { kind: 'literal', value: 'graph prompt' };
    workflow.graph.nodes.negative.inputs.text = { kind: 'literal', value: 'graph negative' };
    const result = prepareComfyRunPrompt(workflow, context({ activeScenePrompt: 'scene prompt', generationDraft: draft }), SERVER_CHECKPOINTS);
    expect(result.ok && result.prompt.prompt.inputs.text).toBe('graph prompt');
    expect(result.ok && result.prompt.negative.inputs.text).toBe('graph negative');
  });

  it('refuses a run with no prompt anywhere', () => {
    expect(prepareComfyRunPrompt(baseline(), context(), SERVER_CHECKPOINTS)).toEqual({
      ok: false,
      message: 'Workflow execution requires a prompt from the graph, active scene, or draft.',
    });
  });

  it('refuses an empty checkpoint and one the server does not have', () => {
    expect(prepareComfyRunPrompt(baseline(''), context({ generationDraft: draft }), SERVER_CHECKPOINTS)).toEqual({
      ok: false,
      message: "Choose a checkpoint in the Model Loader node: a ComfyUI run loads one of the server's checkpoints.",
    });
    expect(
      prepareComfyRunPrompt(baseline('flux-dev.safetensors'), context({ generationDraft: draft }), SERVER_CHECKPOINTS),
    ).toEqual({
      ok: false,
      message:
        "Model Loader uses flux-dev.safetensors, which is not on the connected ComfyUI server. Choose one of the server's checkpoints.",
    });
    expect(prepareComfyRunPrompt(baseline(), context({ generationDraft: draft }), [])).toEqual({
      ok: false,
      message:
        'The connected ComfyUI server lists no checkpoints. Add one to its models/checkpoints folder, then try again.',
    });
  });

  it('passes sampler values through as set, and picks a seed for -1', () => {
    const workflow = baseline();
    Object.assign(workflow.graph.nodes.sampler.inputs, {
      sampler_name: { kind: 'literal', value: 'lms' },
      scheduler: { kind: 'literal', value: 'exponential' },
      denoise: { kind: 'literal', value: 0.55 },
      seed: { kind: 'literal', value: -1 },
    });
    const result = prepareComfyRunPrompt(workflow, context({ generationDraft: draft }), SERVER_CHECKPOINTS, () => 0.5);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.prompt.sampler.inputs).toMatchObject({
      sampler_name: 'lms',
      scheduler: 'exponential',
      denoise: 0.55,
      seed: 2 ** 31,
      model: ['model', 0],
      negative: ['negative', 0],
    });
    expect(result.prompt.model.inputs.ckpt_name).toBe('flux1-dev.safetensors');
  });

  it('refuses a link whose type does not match before anything is queued', () => {
    const workflow = baseline();
    workflow.graph.nodes.decode.inputs.vae = { kind: 'link', nodeId: 'model', output: 'CLIP' };
    expect(prepareComfyRunPrompt(workflow, context({ generationDraft: draft }), SERVER_CHECKPOINTS)).toEqual({
      ok: false,
      message: 'VAE Decode vae takes VAE, but it is linked to Model Loader CLIP.',
    });
  });

  it('does not change the stored graph', () => {
    const workflow = baseline();
    prepareComfyRunPrompt(workflow, context({ generationDraft: draft }), SERVER_CHECKPOINTS);
    expect(workflow.graph.nodes.prompt.inputs.text).toEqual({ kind: 'literal', value: '' });
  });
});
