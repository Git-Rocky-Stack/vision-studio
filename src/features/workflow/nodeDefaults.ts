import type { WorkflowGraphNode } from '@/types/workflow';

export interface NodeRegistryEntry {
  label: string;
  defaultOutput: string;
  defaultInput: string;
  connectionMap?: Record<string, string>;
}

export const NODE_REGISTRY: Record<string, NodeRegistryEntry> = {
  CLIPTextEncode: {
    label: 'Prompt Encode',
    defaultOutput: 'CONDITIONING',
    defaultInput: 'input',
  },
  CheckpointLoaderSimple: {
    label: 'Model Loader',
    defaultOutput: 'MODEL',
    defaultInput: 'input',
  },
  KSampler: {
    label: 'Sampler',
    defaultOutput: 'LATENT',
    defaultInput: 'positive',
    connectionMap: {
      MODEL: 'model',
      CONDITIONING: 'positive',
      LATENT: 'latent_image',
    },
  },
  EmptyLatentImage: {
    label: 'Empty Latent',
    defaultOutput: 'LATENT',
    defaultInput: 'pixels',
  },
  VAEDecode: {
    label: 'VAE Decode',
    defaultOutput: 'IMAGE',
    defaultInput: 'samples',
  },
  LoraLoader: {
    label: 'LoRA Loader',
    defaultOutput: 'MODEL',
    defaultInput: 'model',
  },
  VAELoader: {
    label: 'VAE Loader',
    defaultOutput: 'VAE',
    defaultInput: 'vae_name',
  },
  PreviewImage: {
    label: 'Preview',
    defaultOutput: 'output',
    defaultInput: 'images',
  },
  SaveImage: {
    label: 'Save Output',
    defaultOutput: 'output',
    defaultInput: 'images',
  },
};

/**
 * The Comfy class types M8 treats as first-class: known output-slot map (faithful
 * round-trip), known path fields (safety), and executable on a connected Comfy
 * server. Every other node imports structurally but is not executable.
 */
export const FIRST_CLASS_NODES = new Set<string>([
  'CheckpointLoaderSimple',
  'CLIPTextEncode',
  'EmptyLatentImage',
  'KSampler',
  'VAEDecode',
  'SaveImage',
  'PreviewImage',
  'LoraLoader',
  'VAELoader',
]);

/**
 * The node types the local engine runs (validateWorkflowExecution refuses any
 * other). The node picker offers exactly these, so it never adds a node that
 * Run then refuses. VAE Loader stays first-class for ComfyUI import and runs
 * there, but the local engine always decodes with the checkpoint's own VAE,
 * so it is not offered.
 */
export const LOCAL_EXECUTABLE_NODES = new Set<string>([
  'CLIPTextEncode',
  'CheckpointLoaderSimple',
  'EmptyLatentImage',
  'KSampler',
  'VAEDecode',
  'PreviewImage',
  'SaveImage',
  // #43: LoraLoader chains resolve into the request's loras payload.
  'LoraLoader',
]);

export const addNodeActions = Object.entries(NODE_REGISTRY)
  .filter(([classType]) => LOCAL_EXECUTABLE_NODES.has(classType))
  .map(([classType, entry]) => ({
    label: `Add ${entry.label} node`,
    classType,
  }));

export function getDefaultOutputForClassType(classType: string): string {
  return NODE_REGISTRY[classType]?.defaultOutput ?? 'output';
}

export function getDefaultInputForClassType(classType: string): string {
  return NODE_REGISTRY[classType]?.defaultInput ?? 'input';
}

export function getDefaultInputForConnection(sourceOutput: string, targetClassType: string): string {
  const entry = NODE_REGISTRY[targetClassType];
  if (entry?.connectionMap?.[sourceOutput]) return entry.connectionMap[sourceOutput];
  return getDefaultInputForClassType(targetClassType);
}

export function createWorkflowNodeFromClassType(
  classType: string,
  nodeCount: number
): Omit<WorkflowGraphNode, 'id'> {
  const offset = nodeCount * 24;
  const entry = NODE_REGISTRY[classType];
  const label = entry?.label ?? classType;

  const defaults: Record<string, Omit<WorkflowGraphNode, 'id'>> = {
    CLIPTextEncode: {
      classType: 'CLIPTextEncode',
      label,
      position: { x: 80 + offset, y: 120 + offset },
      inputs: {
        text: { kind: 'literal', value: '' },
      },
      metadata: {
        state: 'pending',
        description: 'Encode prompt text for generation.',
      },
    },
    CheckpointLoaderSimple: {
      classType: 'CheckpointLoaderSimple',
      label,
      position: { x: 80 + offset, y: 280 + offset },
      inputs: {
        // No checkpoint is assumed: the user picks an installed one (Run
        // workflow) or one of the connected ComfyUI server's (Run on ComfyUI)
        // in the node inspector.
        ckpt_name: { kind: 'literal', value: '' },
      },
      metadata: {
        state: 'pending',
        description: 'Load a model checkpoint.',
      },
    },
    KSampler: {
      classType: 'KSampler',
      label,
      position: { x: 360 + offset, y: 200 + offset },
      inputs: {
        seed: { kind: 'literal', value: 1 },
        steps: { kind: 'literal', value: 25 },
        cfg: { kind: 'literal', value: 7.5 },
        // ComfyUI's KSampler names. A local run maps the sampler_name and
        // scheduler pair onto the local engine's sampler (workflowSamplers).
        sampler_name: { kind: 'literal', value: 'euler_ancestral' },
        scheduler: { kind: 'literal', value: 'normal' },
        denoise: { kind: 'literal', value: 1 },
      },
      metadata: {
        state: 'pending',
        description: 'Queue the image generation run.',
      },
    },
    LoraLoader: {
      classType: 'LoraLoader',
      label,
      position: { x: 220 + offset, y: 280 + offset },
      inputs: {
        // #43: filled from the installed-LoRA library in the node inspector;
        // strengths mirror ComfyUI's LoraLoader defaults.
        lora_name: { kind: 'literal', value: '' },
        strength_model: { kind: 'literal', value: 1 },
        strength_clip: { kind: 'literal', value: 1 },
      },
      metadata: {
        state: 'pending',
        description: 'Stack an installed LoRA onto the model.',
      },
    },
    EmptyLatentImage: {
      classType: 'EmptyLatentImage',
      label,
      position: { x: 220 + offset, y: 120 + offset },
      inputs: {
        // The local engine reads width and height from here (one image per run).
        width: { kind: 'literal', value: 1024 },
        height: { kind: 'literal', value: 1024 },
        batch_size: { kind: 'literal', value: 1 },
      },
      metadata: {
        state: 'pending',
        description: 'Set the size of the generated image.',
      },
    },
    VAEDecode: {
      classType: 'VAEDecode',
      label,
      position: { x: 500 + offset, y: 200 + offset },
      inputs: {},
      metadata: {
        state: 'pending',
        description: 'Decode the sampled latent into an image.',
      },
    },
    PreviewImage: {
      classType: 'PreviewImage',
      label,
      position: { x: 640 + offset, y: 120 + offset },
      inputs: {},
      metadata: {
        state: 'pending',
        description: 'Preview generated output.',
      },
    },
    SaveImage: {
      classType: 'SaveImage',
      label,
      position: { x: 640 + offset, y: 300 + offset },
      inputs: {
        filename_prefix: { kind: 'literal', value: 'vision-studio' },
      },
      metadata: {
        state: 'pending',
        description: 'Save accepted output.',
      },
    },
  };

  return (
    defaults[classType] ?? {
      classType,
      label,
      position: { x: 120 + offset, y: 120 + offset },
      inputs: {},
      metadata: {
        state: 'pending',
      },
    }
  );
}