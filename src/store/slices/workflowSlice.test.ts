import { describe, expect, it } from 'vitest';

import { exportWorkflowGraphToComfyPrompt, type ComfyPrompt } from '@/features/workflow/comfyExport';
import { validateWorkflowExecution } from '@/features/workflow/validateWorkflowExecution';
import { DEFAULT_WORKFLOWS } from './workflowSlice';

/**
 * ComfyUI's own definitions for the first-class nodes (comfy nodes.py
 * INPUT_TYPES "required" and RETURN_TYPES). ComfyUI's validate_inputs refuses
 * a prompt whose node lacks a required input, whose link names an output
 * slot that is not an integer index, or whose linked output type does not
 * match the input type. This is the oracle the exported graph is held to.
 */
type ComfyInputType = 'MODEL' | 'CLIP' | 'VAE' | 'CONDITIONING' | 'LATENT' | 'IMAGE' | 'INT' | 'FLOAT' | 'STRING' | 'COMBO';

const COMFY_NODES: Record<
  string,
  { required: Record<string, ComfyInputType>; returns: ComfyInputType[]; output?: boolean }
> = {
  CheckpointLoaderSimple: { required: { ckpt_name: 'COMBO' }, returns: ['MODEL', 'CLIP', 'VAE'] },
  CLIPTextEncode: { required: { text: 'STRING', clip: 'CLIP' }, returns: ['CONDITIONING'] },
  EmptyLatentImage: { required: { width: 'INT', height: 'INT', batch_size: 'INT' }, returns: ['LATENT'] },
  KSampler: {
    required: {
      model: 'MODEL',
      seed: 'INT',
      steps: 'INT',
      cfg: 'FLOAT',
      sampler_name: 'COMBO',
      scheduler: 'COMBO',
      positive: 'CONDITIONING',
      negative: 'CONDITIONING',
      latent_image: 'LATENT',
      denoise: 'FLOAT',
    },
    returns: ['LATENT'],
  },
  VAEDecode: { required: { samples: 'LATENT', vae: 'VAE' }, returns: ['IMAGE'] },
  VAELoader: { required: { vae_name: 'COMBO' }, returns: ['VAE'] },
  LoraLoader: {
    required: { model: 'MODEL', clip: 'CLIP', lora_name: 'COMBO', strength_model: 'FLOAT', strength_clip: 'FLOAT' },
    returns: ['MODEL', 'CLIP'],
  },
  SaveImage: { required: { images: 'IMAGE', filename_prefix: 'STRING' }, returns: [], output: true },
  PreviewImage: { required: { images: 'IMAGE' }, returns: [], output: true },
};

// A subset of comfy.samplers.KSampler.SAMPLERS / SCHEDULERS.
const COMFY_SAMPLER_NAMES = ['euler', 'euler_ancestral', 'dpmpp_2m', 'dpmpp_sde', 'ddim', 'uni_pc'];
const COMFY_SCHEDULERS = ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple', 'ddim_uniform', 'beta'];

const LINK_TYPES = new Set<ComfyInputType>(['MODEL', 'CLIP', 'VAE', 'CONDITIONING', 'LATENT', 'IMAGE']);

function comfyValidationErrors(prompt: ComfyPrompt): string[] {
  const errors: string[] = [];
  if (!Object.values(prompt).some((node) => COMFY_NODES[node.class_type]?.output)) {
    errors.push('prompt has no output node');
  }
  for (const [nodeId, node] of Object.entries(prompt)) {
    const definition = COMFY_NODES[node.class_type];
    if (!definition) {
      errors.push(`${nodeId}: unknown class_type ${node.class_type}`);
      continue;
    }
    for (const [inputName, inputType] of Object.entries(definition.required)) {
      const value = node.inputs[inputName];
      const where = `${nodeId}.${inputName}`;
      if (value === undefined) {
        errors.push(`${where}: required input is missing`);
        continue;
      }
      if (LINK_TYPES.has(inputType)) {
        if (!Array.isArray(value)) {
          errors.push(`${where}: expects a ${inputType} link`);
          continue;
        }
        const [sourceId, slot] = value;
        const source = prompt[sourceId];
        if (!source) {
          errors.push(`${where}: links a missing node ${sourceId}`);
          continue;
        }
        if (typeof slot !== 'number' || !Number.isInteger(slot)) {
          errors.push(`${where}: output slot ${String(slot)} is not an integer index`);
          continue;
        }
        const received = COMFY_NODES[source.class_type]?.returns[slot];
        if (received !== inputType) {
          errors.push(`${where}: receives ${String(received)}, expects ${inputType}`);
        }
        continue;
      }
      if (Array.isArray(value)) continue; // a converted widget fed by a link
      if (inputType === 'INT' && !Number.isInteger(value)) errors.push(`${where}: expects INT`);
      if (inputType === 'FLOAT' && typeof value !== 'number') errors.push(`${where}: expects FLOAT`);
      if ((inputType === 'STRING' || inputType === 'COMBO') && typeof value !== 'string') {
        errors.push(`${where}: expects ${inputType}`);
      }
    }
    if (node.class_type === 'KSampler') {
      if (!COMFY_SAMPLER_NAMES.includes(String(node.inputs.sampler_name))) {
        errors.push(`${nodeId}.sampler_name: not a ComfyUI sampler`);
      }
      if (!COMFY_SCHEDULERS.includes(String(node.inputs.scheduler))) {
        errors.push(`${nodeId}.scheduler: not a ComfyUI scheduler`);
      }
      const denoise = node.inputs.denoise;
      if (typeof denoise === 'number' && (denoise < 0 || denoise > 1)) {
        errors.push(`${nodeId}.denoise: outside 0 to 1`);
      }
    }
    if (node.class_type === 'EmptyLatentImage') {
      for (const field of ['width', 'height'] as const) {
        const size = node.inputs[field];
        if (typeof size === 'number' && size % 8 !== 0) errors.push(`${nodeId}.${field}: not a multiple of 8`);
      }
    }
  }
  return errors;
}

describe('built-in workflow graphs', () => {
  it.each(DEFAULT_WORKFLOWS.map((workflow) => [workflow.name, workflow] as const))(
    '%s exports a graph ComfyUI accepts',
    (_name, workflow) => {
      expect(comfyValidationErrors(exportWorkflowGraphToComfyPrompt(workflow.graph))).toEqual([]);
    },
  );

  it.each(DEFAULT_WORKFLOWS.map((workflow) => [workflow.name, workflow] as const))(
    '%s still runs on the local engine',
    (_name, workflow) => {
      const result = validateWorkflowExecution(workflow, {
        activeScenePrompt: 'a lighthouse at dusk',
        activeSceneNegativePrompt: null,
        generationDraft: null,
        availableModels: [],
      });
      expect(result.issues).toEqual([]);
      expect(result.summary).toMatchObject({
        width: workflow.settings.width,
        height: workflow.settings.height,
        steps: workflow.settings.steps,
        cfgScale: workflow.settings.cfgScale,
      });
    },
  );

  it('keeps every edge in step with the input link it draws', () => {
    for (const workflow of DEFAULT_WORKFLOWS) {
      const links = Object.values(workflow.graph.nodes).flatMap((node) =>
        Object.entries(node.inputs)
          .filter(([, input]) => input.kind === 'link')
          .map(([inputName, input]) => {
            const link = input as { nodeId: string; output: string };
            return `${link.nodeId}.${link.output}>${node.id}.${inputName}`;
          }),
      );
      const edges = workflow.graph.edges.map(
        (edge) => `${edge.sourceNodeId}.${edge.sourceOutput}>${edge.targetNodeId}.${edge.targetInput}`,
      );
      expect(edges.sort()).toEqual(links.sort());
    }
  });
});
