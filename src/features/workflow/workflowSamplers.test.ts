import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { WorkflowExecutionContext, WorkflowRecord } from '@/types/workflow';
import { DEFAULT_WORKFLOWS } from '@/store/slices/workflowSlice';
import {
  COMFY_SAMPLER_NAMES,
  COMFY_SCHEDULER_NAMES,
  LOCAL_SAMPLER_PAIRS,
  localSchedulerFor,
  resolveLocalSamplerSettings,
} from './workflowSamplers';

const backendRoot = join(process.cwd(), 'backend');

/** backend/utils/comfy_workflows.py COMFY_SAMPLERS: backend scheduler -> (sampler_name, scheduler). */
function backendComfySamplers(): Array<[string, string, string]> {
  const source = readFileSync(join(backendRoot, 'utils', 'comfy_workflows.py'), 'utf8');
  const body = source.slice(source.indexOf('COMFY_SAMPLERS'), source.indexOf('}', source.indexOf('COMFY_SAMPLERS')));
  return [...body.matchAll(/"([^"]+)":\s*\("([^"]+)",\s*"([^"]+)"\)/g)].map((match) => [match[1], match[2], match[3]]);
}

/** backend/utils/direct_generator.py _SCHEDULER_SPECS keys (the names the request schema accepts). */
function backendSchedulerNames(): string[] {
  const source = readFileSync(join(backendRoot, 'utils', 'direct_generator.py'), 'utf8');
  const start = source.indexOf('_SCHEDULER_SPECS: Dict[str, Any] = {');
  const body = source.slice(start, source.indexOf('\n}\n', start));
  return [...body.matchAll(/^\s{4}"([^"]+)":/gm)].map((match) => match[1]);
}

function context(overrides: Partial<WorkflowExecutionContext> = {}): WorkflowExecutionContext {
  return {
    activeScenePrompt: 'a lighthouse',
    activeSceneNegativePrompt: null,
    generationDraft: null,
    availableModels: [],
    ...overrides,
  };
}

function baselineWith(samplerInputs: Record<string, string | number | null | undefined>): WorkflowRecord {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  const sampler = workflow.graph.nodes.sampler;
  for (const [name, value] of Object.entries(samplerInputs)) {
    if (value === undefined) delete sampler.inputs[name];
    else sampler.inputs[name] = { kind: 'literal', value };
  }
  return workflow;
}

describe('local sampler mapping', () => {
  it('is exactly the inverse of the backend ComfyUI sampler table', () => {
    const backendPairs = backendComfySamplers();
    expect(backendPairs.length).toBeGreaterThanOrEqual(8);
    // Each ComfyUI pair the backend builds maps back to a backend name that
    // the backend turns into that same pair.
    const pairFor = new Map(backendPairs.map(([name, samplerName, scheduler]) => [name, `${samplerName}|${scheduler}`]));
    for (const [, samplerName, scheduler] of backendPairs) {
      const local = localSchedulerFor(samplerName, scheduler);
      expect(local, `${samplerName} with ${scheduler}`).not.toBeNull();
      expect(pairFor.get(local!.toLowerCase())).toBe(`${samplerName}|${scheduler}`);
    }
    // And no local pair is invented beyond the backend's table.
    const backendKeys = new Set(backendPairs.map(([, samplerName, scheduler]) => `${samplerName}|${scheduler}`));
    for (const pair of LOCAL_SAMPLER_PAIRS) {
      expect(backendKeys.has(`${pair.samplerName}|${pair.scheduler}`), pair.local).toBe(true);
    }
  });

  it('sends only scheduler names the backend request schema accepts', () => {
    const accepted = new Set(backendSchedulerNames());
    expect(accepted.size).toBeGreaterThanOrEqual(8);
    for (const pair of LOCAL_SAMPLER_PAIRS) {
      expect(accepted.has(pair.local.toLowerCase()), pair.local).toBe(true);
    }
  });

  it('offers every mapped pair in the editor lists', () => {
    for (const pair of LOCAL_SAMPLER_PAIRS) {
      expect(COMFY_SAMPLER_NAMES).toContain(pair.samplerName);
      expect(COMFY_SCHEDULER_NAMES).toContain(pair.scheduler);
    }
  });

  it('maps the common pairs', () => {
    expect(localSchedulerFor('euler', 'normal')).toBe('Euler');
    expect(localSchedulerFor('euler_ancestral', 'normal')).toBe('Euler a');
    expect(localSchedulerFor('dpmpp_2m', 'karras')).toBe('DPM++ 2M Karras');
    expect(localSchedulerFor('uni_pc', 'normal')).toBe('UniPC');
    expect(localSchedulerFor('euler', 'karras')).toBeNull();
    expect(localSchedulerFor('lms', 'normal')).toBeNull();
  });
});

describe('resolveLocalSamplerSettings', () => {
  it("sends the graph's sampler pair as the backend scheduler", () => {
    expect(resolveLocalSamplerSettings(DEFAULT_WORKFLOWS[0], context())).toEqual({
      scheduler: 'Euler a',
      issues: [],
    });
    expect(
      resolveLocalSamplerSettings(baselineWith({ sampler_name: 'dpmpp_2m', scheduler: 'karras' }), context()),
    ).toEqual({ scheduler: 'DPM++ 2M Karras', issues: [] });
  });

  it('refuses a pair with no local equivalent, naming what runs locally', () => {
    const result = resolveLocalSamplerSettings(baselineWith({ sampler_name: 'lms', scheduler: 'exponential' }), context());
    expect(result.scheduler).toBeUndefined();
    expect(result.issues).toEqual([
      {
        severity: 'error',
        code: 'unsupported-sampler',
        message:
          'Run workflow has no local sampler for lms with the exponential scheduler. The local engine runs euler, euler_ancestral, dpmpp_2m, dpmpp_sde, ddim or uni_pc with normal, and dpmpp_2m or dpmpp_sde with karras. Choose one of those, or use Run on ComfyUI.',
        nodeId: 'sampler',
      },
    ]);
  });

  it('refuses a denoise other than 1, since a local run starts from an empty latent', () => {
    const result = resolveLocalSamplerSettings(baselineWith({ denoise: 0.6 }), context());
    expect(result.issues).toEqual([
      {
        severity: 'error',
        code: 'unsupported-denoise',
        message:
          'Run workflow needs the Sampler denoise at 1: a local run starts from an empty latent, so a lower denoise has nothing to keep. Run on ComfyUI uses the denoise as set.',
        nodeId: 'sampler',
      },
    ]);
    expect(resolveLocalSamplerSettings(baselineWith({ denoise: 1 }), context()).issues).toEqual([]);
    expect(resolveLocalSamplerSettings(baselineWith({ denoise: undefined }), context()).issues).toEqual([]);
  });

  it('asks for both halves of the pair when only one is set', () => {
    const result = resolveLocalSamplerSettings(baselineWith({ scheduler: undefined }), context());
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'unsupported-sampler',
        message: 'Set both the sampler name and the scheduler on the Sampler node.',
      }),
    ]);
  });

  it("falls back to the draft's scheduler only when the graph sets neither", () => {
    const draft = {
      prompt: '',
      negativePrompt: '',
      model: 'flux-dev',
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 7,
      scheduler: 'DPM++ 2M Karras',
      seed: -1,
      generationType: 'image' as const,
    };
    expect(
      resolveLocalSamplerSettings(baselineWith({ sampler_name: undefined, scheduler: undefined }), context({ generationDraft: draft })),
    ).toEqual({ scheduler: 'DPM++ 2M Karras', issues: [] });
    expect(resolveLocalSamplerSettings(DEFAULT_WORKFLOWS[0], context({ generationDraft: draft })).scheduler).toBe('Euler a');
  });
});
