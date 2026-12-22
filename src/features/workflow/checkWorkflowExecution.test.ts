import { describe, expect, it } from 'vitest';

import type { ProviderRouteState } from '@/features/accounts/providerRouting';
import type { WorkflowExecutionContext, WorkflowRecord } from '@/types/workflow';
import { DEFAULT_WORKFLOWS } from '@/store/slices/workflowSlice';
import { checkWorkflowExecution } from './checkWorkflowExecution';

const LOCAL_ROUTE: ProviderRouteState = {
  activeAccount: null,
  provider: 'local',
  providerLabel: 'Local Still Image Route',
  model: '',
  configured: true,
  supportsOffline: false,
  error: null,
};

const OPENROUTER_ROUTE: ProviderRouteState = {
  activeAccount: null,
  provider: 'openrouter',
  providerLabel: 'OpenRouter Still Image Route',
  model: 'google/gemini-2.5-flash-image',
  configured: true,
  supportsOffline: true,
  error: null,
};

const context: WorkflowExecutionContext = {
  activeScenePrompt: 'a lighthouse at dusk',
  activeSceneNegativePrompt: null,
  generationDraft: null,
  availableModels: [],
};

function baselineWith(samplerInputs: Record<string, string | number>, ckpt = 'flux-dev'): WorkflowRecord {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.graph.nodes.model.inputs.ckpt_name = { kind: 'literal', value: ckpt };
  for (const [name, value] of Object.entries(samplerInputs)) {
    workflow.graph.nodes.sampler.inputs[name] = { kind: 'literal', value };
  }
  return workflow;
}

describe('checkWorkflowExecution sampler and denoise (local engine)', () => {
  it("sends the graph's sampler pair as the request scheduler and previews it", () => {
    const check = checkWorkflowExecution(
      baselineWith({ sampler_name: 'dpmpp_2m', scheduler: 'karras' }),
      context,
      { stillImageRoute: LOCAL_ROUTE, backendConnected: true },
    );
    expect(check.issues).toEqual([]);
    expect(check.request).toMatchObject({ scheduler: 'DPM++ 2M Karras', model: 'flux-dev' });
    expect(check.summary).toMatchObject({ scheduler: 'DPM++ 2M Karras' });
  });

  it('blocks Validate and Run on a sampler pair with no local equivalent', () => {
    const check = checkWorkflowExecution(
      baselineWith({ sampler_name: 'lms', scheduler: 'normal' }),
      context,
      { stillImageRoute: LOCAL_ROUTE, backendConnected: true },
    );
    expect(check.request).toBeNull();
    expect(check.issues).toContainEqual(
      expect.objectContaining({ severity: 'error', code: 'unsupported-sampler', nodeId: 'sampler' }),
    );
  });

  it('blocks a denoise other than 1 on a local run', () => {
    const check = checkWorkflowExecution(baselineWith({ denoise: 0.5 }), context, {
      stillImageRoute: LOCAL_ROUTE,
      backendConnected: true,
    });
    expect(check.request).toBeNull();
    expect(check.issues).toContainEqual(
      expect.objectContaining({ severity: 'error', code: 'unsupported-denoise' }),
    );
  });

  it('leaves hosted routes prompt-only: no sampler or denoise refusal, no scheduler sent', () => {
    const check = checkWorkflowExecution(
      baselineWith({ sampler_name: 'lms', scheduler: 'normal', denoise: 0.5 }),
      context,
      { stillImageRoute: OPENROUTER_ROUTE, backendConnected: false },
    );
    expect(check.issues).toEqual([]);
    expect(check.request).not.toBeNull();
    expect(check.request).not.toHaveProperty('scheduler');
    expect(check.request?.model).toBe('google/gemini-2.5-flash-image');
  });
});

describe('checkWorkflowExecution checkpoint', () => {
  it('asks for a checkpoint when the graph has none and there is no draft model', () => {
    const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
    const check = checkWorkflowExecution(workflow, context, { stillImageRoute: LOCAL_ROUTE, backendConnected: true });
    expect(check.request).toBeNull();
    expect(check.issues).toContainEqual({
      severity: 'error',
      code: 'missing-model',
      message: 'Choose a checkpoint in the Model Loader node.',
      nodeId: 'model',
    });
  });

  it("runs a graph with no checkpoint on a hosted route's own model", () => {
    const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
    const check = checkWorkflowExecution(workflow, context, {
      stillImageRoute: OPENROUTER_ROUTE,
      backendConnected: false,
    });
    expect(check.issues).toEqual([]);
    expect(check.request?.model).toBe('google/gemini-2.5-flash-image');
    expect(check.summary?.model).toBe('google/gemini-2.5-flash-image');
  });

  it('sends the installed record id for a checkpoint named by its file', () => {
    const check = checkWorkflowExecution(
      baselineWith({}, 'sd_xl_base_1.0.safetensors'),
      {
        ...context,
        availableModels: [
          {
            id: 'sdxl-base',
            name: 'SDXL Base',
            artifact_type: 'checkpoint',
            base_architecture: 'sdxl',
            locations: ['D:/ComfyUI/models/checkpoints/sd_xl_base_1.0.safetensors'],
          },
        ],
      },
      { stillImageRoute: LOCAL_ROUTE, backendConnected: true },
    );
    expect(check.request?.model).toBe('sdxl-base');
  });
});
