import type { WorkflowExecutionContext, WorkflowGraphNode, WorkflowRecord } from '@/types/workflow';
import { exportWorkflowGraphToComfyPrompt, type ComfyPrompt } from './comfyExport';
import {
  MISSING_PROMPT_MESSAGE,
  resolveWorkflowNegativePrompt,
  resolveWorkflowPrompt,
} from './resolveWorkflowGenerationRequest';
import { findLinkTypeIssues, workflowNodeNames } from './workflowConnections';
import { SEED_MAX } from './workflowNodeFields';

export type ComfyRunPreparation = { ok: true; prompt: ComfyPrompt } | { ok: false; message: string };

export const COMFY_NOT_CONNECTED_MESSAGE = 'ComfyUI is not connected. Start ComfyUI and try again.';

/**
 * Build the prompt Run on ComfyUI queues, or say plainly why it cannot run.
 *
 * - The graph is exported as-is (sampler_name, scheduler and denoise pass
 *   through as set), after the same link type check Validate runs.
 * - Every Model Loader must name one of the connected server's checkpoints:
 *   no checkpoint is assumed.
 * - The prompt encoders the sampler reads take the same fallback a local run
 *   uses: the graph's text, then the active scene, then the hand-off draft.
 * - A seed of -1 (random, as on a local run) becomes a fresh seed, since
 *   ComfyUI only takes seeds from 0.
 *
 * The stored graph is never changed.
 */
export function prepareComfyRunPrompt(
  workflow: WorkflowRecord,
  context: WorkflowExecutionContext,
  serverCheckpoints: readonly string[],
  random: () => number = Math.random,
): ComfyRunPreparation {
  let prompt: ComfyPrompt;
  try {
    prompt = structuredClone(exportWorkflowGraphToComfyPrompt(workflow.graph));
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'The graph could not be exported for ComfyUI.',
    };
  }

  const linkIssue = findLinkTypeIssues(workflow.graph)[0];
  if (linkIssue) return { ok: false, message: linkIssue.message };

  const names = workflowNodeNames(workflow.graph);
  const nodes = Object.values(workflow.graph.nodes);

  for (const node of nodes.filter((entry) => entry.classType === 'CheckpointLoaderSimple')) {
    const input = node.inputs.ckpt_name;
    const ckpt = input?.kind === 'literal' && typeof input.value === 'string' ? input.value.trim() : '';
    if (!ckpt) {
      return {
        ok: false,
        message: `Choose a checkpoint in the ${names[node.id]} node: a ComfyUI run loads one of the server's checkpoints.`,
      };
    }
    if (serverCheckpoints.length === 0) {
      return {
        ok: false,
        message: 'The connected ComfyUI server lists no checkpoints. Add one to its models/checkpoints folder, then try again.',
      };
    }
    if (!serverCheckpoints.includes(ckpt)) {
      return {
        ok: false,
        message: `${names[node.id]} uses ${ckpt}, which is not on the connected ComfyUI server. Choose one of the server's checkpoints.`,
      };
    }
    prompt[node.id].inputs.ckpt_name = ckpt;
  }

  for (const sampler of nodes.filter((entry) => entry.classType === 'KSampler')) {
    const positive = linkedEncoder(workflow, sampler, 'positive');
    if (!positive) {
      return { ok: false, message: `${names[sampler.id]} positive input must be connected to a prompt encoder.` };
    }
    const text = resolveWorkflowPrompt(positive, context);
    if (!text) return { ok: false, message: MISSING_PROMPT_MESSAGE };
    prompt[positive.id].inputs.text = text;

    const negative = linkedEncoder(workflow, sampler, 'negative');
    if (negative) {
      prompt[negative.id].inputs.text = resolveWorkflowNegativePrompt(negative, context);
    }

    const seed = sampler.inputs.seed;
    if (seed?.kind === 'literal' && seed.value === -1) {
      prompt[sampler.id].inputs.seed = Math.floor(random() * (SEED_MAX + 1));
    }
  }

  return { ok: true, prompt };
}

function linkedEncoder(
  workflow: WorkflowRecord,
  sampler: WorkflowGraphNode,
  inputName: string,
): WorkflowGraphNode | null {
  const input = sampler.inputs[inputName];
  if (input?.kind !== 'link') return null;
  const node = workflow.graph.nodes[input.nodeId];
  return node?.classType === 'CLIPTextEncode' ? node : null;
}
