import { isLoraCompatible } from '@/store/slices/modelsSlice';
import type {
  WorkflowExecutionContext,
  WorkflowExecutionIssue,
  WorkflowExecutionSummary,
  WorkflowGenerationRequest,
  WorkflowGraphNode,
  WorkflowRecord,
} from '@/types/workflow';
import { resolveCheckpointRecord, resolveLoraByComfyName } from './workflowLoras';
import { PROMPT_TEXT_MAX_LENGTH, validateNodeLiteral } from './workflowNodeFields';

export interface WorkflowResolveOptions {
  /**
   * The model used when neither the graph nor the draft names a checkpoint:
   * a hosted route's own model (the route replaces the request model anyway).
   */
  fallbackModel?: string;
}

interface WorkflowGenerationResolution {
  request: WorkflowGenerationRequest | null;
  summary: WorkflowExecutionSummary | null;
  issues: WorkflowExecutionIssue[];
}

export function resolveWorkflowGenerationRequest(
  workflow: WorkflowRecord,
  context: WorkflowExecutionContext,
  options: WorkflowResolveOptions = {}
): WorkflowGenerationResolution {
  const issues: WorkflowExecutionIssue[] = [];
  const samplerNodes = Object.values(workflow.graph.nodes).filter(
    (node) => node.classType === 'KSampler'
  );
  const samplerNode = samplerNodes.length === 1 ? samplerNodes[0] : null;

  if (!samplerNode) {
    return {
      request: null,
      summary: null,
      issues,
    };
  }

  const promptNode = getLinkedNode(workflow, samplerNode, 'positive', 'CLIPTextEncode');
  const negativeNode = getLinkedNode(workflow, samplerNode, 'negative', 'CLIPTextEncode');
  // #43: the sampler's model input may chain through LoraLoader nodes before
  // reaching the checkpoint, mirroring how ComfyUI stacks adapters.
  const { modelNode, loraNodes } = walkModelChain(workflow, samplerNode);

  const prompt = resolveWorkflowPrompt(promptNode, context);
  if (!prompt) {
    issues.push({
      severity: 'error',
      code: 'missing-prompt',
      message: MISSING_PROMPT_MESSAGE,
      nodeId: samplerNode.id,
    });
  } else if (prompt.length > PROMPT_TEXT_MAX_LENGTH) {
    issues.push({
      severity: 'error',
      code: 'invalid-prompt',
      message: `Prompt text must be at most ${PROMPT_TEXT_MAX_LENGTH} characters.`,
      nodeId: promptNode?.id ?? samplerNode.id,
    });
  }
  const negativePrompt = resolveWorkflowNegativePrompt(negativeNode, context);
  if (negativePrompt.length > PROMPT_TEXT_MAX_LENGTH) {
    issues.push({
      severity: 'error',
      code: 'invalid-prompt',
      message: `Negative prompt text must be at most ${PROMPT_TEXT_MAX_LENGTH} characters.`,
      nodeId: negativeNode?.id ?? samplerNode.id,
    });
  }

  // The graph's checkpoint, else the hand-off draft's model, else a hosted
  // route's own model. Built-ins and added Model Loader nodes start with no
  // checkpoint, so with none of those the user is asked to choose one rather
  // than given an assumed default.
  const namedModel = getModel(modelNode, context) ?? (options.fallbackModel?.trim() || null);
  const model = namedModel ? mapCheckpointToRecord(namedModel, context) : null;
  if (!model) {
    issues.push({
      severity: 'error',
      code: 'missing-model',
      message: 'Choose a checkpoint in the Model Loader node.',
      nodeId: modelNode?.id ?? firstCheckpointLoaderId(workflow) ?? samplerNode.id,
    });
  }

  const loras = resolveLoraSelections(loraNodes, model, context, issues);

  const steps = readRangedNumberInput(samplerNode, 'steps', workflow.settings.steps, issues);
  const cfgScale = readRangedNumberInput(samplerNode, 'cfg', workflow.settings.cfgScale, issues);
  const seed = readSeedInput(samplerNode, context, samplerNode.id, issues);
  const { width, height } = readLatentSize(workflow, samplerNode, issues);

  if (issues.some((issue) => issue.severity === 'error')) {
    return {
      request: null,
      summary: null,
      issues,
    };
  }

  const summary: WorkflowExecutionSummary = {
    prompt: prompt!,
    negativePrompt,
    model: model!,
    width: width!,
    height: height!,
    steps: steps!,
    cfgScale: cfgScale!,
    ...(typeof seed === 'number' ? { seed } : {}),
  };

  return {
    request: {
      prompt: summary.prompt,
      negative_prompt: summary.negativePrompt,
      model: summary.model,
      width: summary.width,
      height: summary.height,
      steps: summary.steps,
      cfg_scale: summary.cfgScale,
      ...(summary.seed !== undefined ? { seed: summary.seed } : {}),
      ...(loras.length > 0 ? { loras } : {}),
    },
    summary,
    issues,
  };
}

/**
 * Follow the sampler's model input upstream: collect LoraLoader nodes until
 * the CheckpointLoaderSimple terminates the chain. Returned LoRA nodes are
 * checkpoint-first, matching ComfyUI stacking order. A broken or cyclic chain
 * returns modelNode null (the draft-model fallback then applies).
 */
function walkModelChain(workflow: WorkflowRecord, samplerNode: WorkflowGraphNode) {
  const loraNodes: WorkflowGraphNode[] = [];
  const visited = new Set<string>();
  let input = samplerNode.inputs.model;

  while (input?.kind === 'link') {
    const node = workflow.graph.nodes[input.nodeId];
    if (!node || visited.has(node.id)) break;
    visited.add(node.id);

    if (node.classType === 'CheckpointLoaderSimple') {
      return { modelNode: node, loraNodes: loraNodes.reverse() };
    }
    if (node.classType !== 'LoraLoader') {
      break;
    }
    loraNodes.push(node);
    input = node.inputs.model;
  }

  return { modelNode: null, loraNodes: loraNodes.reverse() };
}

/**
 * Map each LoRA Loader selection onto the installed library (#136 contract:
 * { id, weight }), validating presence, library membership, base-architecture
 * compatibility against the resolved checkpoint, and strength.
 */
function resolveLoraSelections(
  loraNodes: WorkflowGraphNode[],
  model: string | null,
  context: WorkflowExecutionContext,
  issues: WorkflowExecutionIssue[],
): Array<{ id: string; weight: number }> {
  if (loraNodes.length === 0) {
    return [];
  }

  const checkpointFamily = model
    ? (resolveCheckpointRecord(model, context.availableModels)?.base_architecture ?? null)
    : null;
  const selections: Array<{ id: string; weight: number }> = [];

  for (const node of loraNodes) {
    const nameInput = node.inputs.lora_name;
    const loraName =
      nameInput?.kind === 'literal' && typeof nameInput.value === 'string'
        ? nameInput.value.trim()
        : '';

    if (!loraName) {
      issues.push({
        severity: 'error',
        code: 'missing-lora',
        message: 'LoRA Loader node needs a LoRA selected from the installed library.',
        nodeId: node.id,
      });
      continue;
    }

    const record = resolveLoraByComfyName(loraName, context.availableModels);
    if (!record?.id) {
      issues.push({
        severity: 'error',
        code: 'unknown-lora',
        message: `"${loraName}" is not in the installed LoRA library. Pull it from the Foundry first.`,
        nodeId: node.id,
      });
      continue;
    }

    // Known incompatibility is refused up front; an unresolved checkpoint
    // skips the check and defers to the backend's fail-soft loader (#136).
    if (
      checkpointFamily &&
      record.base_architecture &&
      !isLoraCompatible(checkpointFamily, record.base_architecture)
    ) {
      issues.push({
        severity: 'error',
        code: 'incompatible-lora',
        message: `${record.name ?? record.id} (${record.base_architecture}) cannot load on a ${checkpointFamily} checkpoint.`,
        nodeId: node.id,
      });
      continue;
    }

    const strengthInput = node.inputs.strength_model;
    let weight = 1;
    if (strengthInput && strengthInput.kind === 'literal' && strengthInput.value !== null) {
      if (typeof strengthInput.value !== 'number' || !Number.isFinite(strengthInput.value)) {
        issues.push({
          severity: 'error',
          code: 'invalid-lora-strength',
          message: 'LoRA model strength must be a finite number.',
          nodeId: node.id,
        });
        continue;
      }
      weight = strengthInput.value;
    }

    selections.push({ id: record.id, weight });
  }

  return selections;
}

function getLinkedNode(
  workflow: WorkflowRecord,
  samplerNode: WorkflowGraphNode,
  inputName: string,
  expectedClassType: string
) {
  const input = samplerNode.inputs[inputName];
  if (input?.kind !== 'link') {
    return null;
  }

  const node = workflow.graph.nodes[input.nodeId];
  if (!node || node.classType !== expectedClassType) {
    return null;
  }

  return node;
}

export const MISSING_PROMPT_MESSAGE = 'Workflow execution requires a prompt from the graph, active scene, or draft.';

/**
 * The positive prompt a run uses: the graph's prompt encoder text, then the
 * active scene's prompt, then the hand-off draft's. Shared by local, hosted
 * and ComfyUI runs.
 */
export function resolveWorkflowPrompt(node: WorkflowGraphNode | null, context: WorkflowExecutionContext) {
  const graphPrompt =
    node?.inputs.text?.kind === 'literal' && typeof node.inputs.text.value === 'string'
      ? node.inputs.text.value.trim()
      : '';
  if (graphPrompt) {
    return graphPrompt;
  }

  const scenePrompt = context.activeScenePrompt?.trim() ?? '';
  if (scenePrompt) {
    return scenePrompt;
  }

  const draftPrompt = context.generationDraft?.prompt.trim() ?? '';
  return draftPrompt || null;
}

/**
 * Same precedence as resolveWorkflowPrompt: the graph's negative encoder, then the active
 * scene, then the draft. An empty value means "not set" and falls through;
 * every scene is created with negativePrompt '', so a `??` chain let any
 * active scene hide the draft's negative prompt.
 */
export function resolveWorkflowNegativePrompt(
  node: WorkflowGraphNode | null,
  context: WorkflowExecutionContext
) {
  const graphNegative =
    node?.inputs.text?.kind === 'literal' && typeof node.inputs.text.value === 'string'
      ? node.inputs.text.value.trim()
      : '';
  return (
    graphNegative ||
    context.activeSceneNegativePrompt?.trim() ||
    context.generationDraft?.negativePrompt.trim() ||
    ''
  );
}

function getModel(node: WorkflowGraphNode | null, context: WorkflowExecutionContext) {
  const graphModel =
    node?.inputs.ckpt_name?.kind === 'literal' && typeof node.inputs.ckpt_name.value === 'string'
      ? node.inputs.ckpt_name.value.trim()
      : '';
  if (graphModel) {
    return graphModel;
  }

  const draftModel = context.generationDraft?.model.trim() ?? '';
  return draftModel || null;
}

/**
 * A sampler or size literal, held to the backend request bounds
 * (workflowNodeFields). An absent input falls back to the workflow settings.
 */
function readRangedNumberInput(
  node: WorkflowGraphNode,
  inputName: string,
  fallback: number,
  issues: WorkflowExecutionIssue[]
) {
  const input = node.inputs[inputName];
  if (!input || input.kind !== 'literal' || input.value === null) {
    return fallback;
  }

  const problem = validateNodeLiteral(node.classType, inputName, input.value);
  if (problem || typeof input.value !== 'number') {
    issues.push({
      severity: 'error',
      code: 'invalid-sampler-value',
      message: `${node.label}: ${problem ?? `${inputName} must be a number.`}`,
      nodeId: node.id,
    });
    return null;
  }

  return input.value;
}

/**
 * A graph checkpoint named by its file (as ComfyUI names it) resolves to the
 * installed record id the local engine loads; a name the library does not
 * know passes through unchanged and the backend reports it.
 */
function mapCheckpointToRecord(model: string, context: WorkflowExecutionContext) {
  return resolveCheckpointRecord(model, context.availableModels)?.id ?? model;
}

function firstCheckpointLoaderId(workflow: WorkflowRecord) {
  return Object.values(workflow.graph.nodes).find((node) => node.classType === 'CheckpointLoaderSimple')?.id;
}

/**
 * The image size: from the Empty Latent the sampler's latent_image links to,
 * else the workflow settings. The local engine makes one image per run, so a
 * larger batch is refused rather than silently cut to one.
 */
function readLatentSize(
  workflow: WorkflowRecord,
  samplerNode: WorkflowGraphNode,
  issues: WorkflowExecutionIssue[]
) {
  const latentNode = getLinkedNode(workflow, samplerNode, 'latent_image', 'EmptyLatentImage');
  if (!latentNode) {
    return { width: workflow.settings.width, height: workflow.settings.height };
  }

  const batch = latentNode.inputs.batch_size;
  if (batch?.kind === 'literal' && batch.value !== null && batch.value !== 1) {
    issues.push({
      severity: 'error',
      code: 'invalid-sampler-value',
      message: 'A local workflow run makes one image: set the Empty Latent batch size to 1.',
      nodeId: latentNode.id,
    });
  }

  return {
    width: readRangedNumberInput(latentNode, 'width', workflow.settings.width, issues),
    height: readRangedNumberInput(latentNode, 'height', workflow.settings.height, issues),
  };
}

function readSeedInput(
  node: WorkflowGraphNode,
  context: WorkflowExecutionContext,
  nodeId: string,
  issues: WorkflowExecutionIssue[]
) {
  const input = node.inputs.seed;
  if (!input) {
    return normalizeSeed(context.generationDraft?.seed);
  }

  if (input.kind !== 'literal' || input.value === null) {
    issues.push({
      severity: 'error',
      code: 'invalid-sampler-value',
      message: 'Sampler seed must be a number when provided.',
      nodeId,
    });
    return null;
  }

  const problem = validateNodeLiteral(node.classType, 'seed', input.value);
  if (problem || typeof input.value !== 'number') {
    issues.push({
      severity: 'error',
      code: 'invalid-sampler-value',
      message: `${node.label}: ${problem ?? 'Seed must be a number.'}`,
      nodeId,
    });
    return null;
  }

  return normalizeSeed(input.value);
}

function normalizeSeed(seed: number | undefined) {
  if (seed === undefined || seed === -1) {
    return undefined;
  }

  return seed;
}
