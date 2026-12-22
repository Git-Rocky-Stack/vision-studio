import type { WorkflowExecutionContext, WorkflowExecutionIssue, WorkflowRecord } from '@/types/workflow';

/**
 * ComfyUI's KSampler sampler_name values (comfy/samplers.py KSampler.SAMPLERS,
 * the commonly shipped set). The editor offers these; a value outside the list
 * (a newer ComfyUI, a custom sampler) is kept and shown as set.
 */
export const COMFY_SAMPLER_NAMES = [
  'euler',
  'euler_ancestral',
  'heun',
  'dpm_2',
  'dpm_2_ancestral',
  'lms',
  'dpm_fast',
  'dpm_adaptive',
  'dpmpp_2s_ancestral',
  'dpmpp_sde',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_3m_sde',
  'ddpm',
  'lcm',
  'ddim',
  'uni_pc',
  'uni_pc_bh2',
] as const;

/** ComfyUI's KSampler scheduler values (comfy/samplers.py SCHEDULER_NAMES). */
export const COMFY_SCHEDULER_NAMES = [
  'normal',
  'karras',
  'exponential',
  'sgm_uniform',
  'simple',
  'ddim_uniform',
  'beta',
] as const;

export interface LocalSamplerPair {
  samplerName: string;
  scheduler: string;
  /** The local engine sampler (backend/utils/direct_generator.py _SCHEDULER_SPECS). */
  local: string;
}

/**
 * The ComfyUI pairs the local engine runs, each mapped to the local sampler
 * name. This is the inverse of backend/utils/comfy_workflows.py COMFY_SAMPLERS
 * (a drift test holds the two together); any other pair has no local
 * equivalent and a local run refuses it rather than substituting one.
 */
export const LOCAL_SAMPLER_PAIRS: readonly LocalSamplerPair[] = [
  { samplerName: 'euler', scheduler: 'normal', local: 'Euler' },
  { samplerName: 'euler_ancestral', scheduler: 'normal', local: 'Euler a' },
  { samplerName: 'dpmpp_2m', scheduler: 'normal', local: 'DPM++ 2M' },
  { samplerName: 'dpmpp_2m', scheduler: 'karras', local: 'DPM++ 2M Karras' },
  { samplerName: 'dpmpp_sde', scheduler: 'normal', local: 'DPM++ SDE' },
  { samplerName: 'dpmpp_sde', scheduler: 'karras', local: 'DPM++ SDE Karras' },
  { samplerName: 'ddim', scheduler: 'normal', local: 'DDIM' },
  { samplerName: 'uni_pc', scheduler: 'normal', local: 'UniPC' },
];

export function localSchedulerFor(samplerName: string, scheduler: string): string | null {
  return (
    LOCAL_SAMPLER_PAIRS.find((pair) => pair.samplerName === samplerName && pair.scheduler === scheduler)?.local ??
    null
  );
}

/** "The local engine runs a, b or c with normal, and d or e with karras." */
export function describeLocalSamplerPairs(): string {
  const bySchedule = new Map<string, string[]>();
  for (const pair of LOCAL_SAMPLER_PAIRS) {
    bySchedule.set(pair.scheduler, [...(bySchedule.get(pair.scheduler) ?? []), pair.samplerName]);
  }
  const groups = [...bySchedule.entries()].map(([scheduler, names]) => `${joinOr(names)} with ${scheduler}`);
  return `The local engine runs ${groups.join(', and ')}.`;
}

export interface LocalSamplerSettings {
  /** The local sampler a run sends; undefined leaves the backend default. */
  scheduler?: string;
  issues: WorkflowExecutionIssue[];
}

/**
 * The sampler a local run uses: the graph's KSampler sampler_name and scheduler
 * pair mapped to the local engine's name. A pair with no local equivalent, and
 * any denoise other than 1, is an error (a local run starts from an empty
 * latent and has no partial-denoise path). Only a graph that sets neither half
 * of the pair falls back to the hand-off draft's sampler.
 */
export function resolveLocalSamplerSettings(
  workflow: WorkflowRecord,
  context: WorkflowExecutionContext,
): LocalSamplerSettings {
  const sampler = Object.values(workflow.graph.nodes).find((node) => node.classType === 'KSampler');
  if (!sampler) return { scheduler: context.generationDraft?.scheduler, issues: [] };

  const issues: WorkflowExecutionIssue[] = [];
  let scheduler: string | undefined;

  const samplerInput = sampler.inputs.sampler_name;
  const schedulerInput = sampler.inputs.scheduler;
  if (!samplerInput && !schedulerInput) {
    scheduler = context.generationDraft?.scheduler;
  } else {
    const samplerName = literalText(samplerInput);
    const schedulerName = literalText(schedulerInput);
    if (!samplerName || !schedulerName) {
      issues.push({
        severity: 'error',
        code: 'unsupported-sampler',
        message: `Set both the sampler name and the scheduler on the ${sampler.label} node.`,
        nodeId: sampler.id,
      });
    } else {
      const local = localSchedulerFor(samplerName, schedulerName);
      if (local) {
        scheduler = local;
      } else {
        issues.push({
          severity: 'error',
          code: 'unsupported-sampler',
          message: `Run workflow has no local sampler for ${samplerName} with the ${schedulerName} scheduler. ${describeLocalSamplerPairs()} Choose one of those, or use Run on ComfyUI.`,
          nodeId: sampler.id,
        });
      }
    }
  }

  const denoise = sampler.inputs.denoise;
  if (denoise && !(denoise.kind === 'literal' && denoise.value === 1)) {
    issues.push({
      severity: 'error',
      code: 'unsupported-denoise',
      message: `Run workflow needs the ${sampler.label} denoise at 1: a local run starts from an empty latent, so a lower denoise has nothing to keep. Run on ComfyUI uses the denoise as set.`,
      nodeId: sampler.id,
    });
  }

  return scheduler === undefined ? { issues } : { scheduler, issues };
}

function literalText(input: WorkflowRecord['graph']['nodes'][string]['inputs'][string] | undefined): string {
  return input?.kind === 'literal' && typeof input.value === 'string' ? input.value.trim() : '';
}

function joinOr(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}
