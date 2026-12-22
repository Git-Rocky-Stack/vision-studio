import { describe, expect, it } from 'vitest';

import type { WorkflowGraph, WorkflowGraphNode } from '@/types/workflow';
import { DEFAULT_WORKFLOWS } from '@/store/slices/workflowSlice';
import {
  checkWorkflowConnection,
  findLinkTypeIssues,
  listLinkSources,
  planWorkflowConnection,
  uniqueNodeLabel,
  workflowNodeNames,
} from './workflowConnections';

function node(id: string, classType: string, label: string, inputs: WorkflowGraphNode['inputs'] = {}): WorkflowGraphNode {
  return { id, classType, label, position: { x: 0, y: 0 }, inputs };
}

/** A checkpoint, a LoRA, two prompt encoders, a sampler and a decoder, nothing wired. */
function looseGraph(): WorkflowGraph {
  return {
    nodes: {
      model: node('model', 'CheckpointLoaderSimple', 'Model Loader', { ckpt_name: { kind: 'literal', value: '' } }),
      lora: node('lora', 'LoraLoader', 'LoRA Loader'),
      prompt: node('prompt', 'CLIPTextEncode', 'Prompt Encode', { text: { kind: 'literal', value: '' } }),
      negative: node('negative', 'CLIPTextEncode', 'Negative Encode', { text: { kind: 'literal', value: '' } }),
      sampler: node('sampler', 'KSampler', 'Sampler'),
      decode: node('decode', 'VAEDecode', 'VAE Decode'),
    },
    edges: [],
  };
}

describe('checkWorkflowConnection', () => {
  it('accepts every typed link the local nodes take', () => {
    const graph = looseGraph();
    const accepted = [
      { sourceNodeId: 'model', sourceOutput: 'CLIP', targetNodeId: 'prompt', targetInput: 'clip' },
      { sourceNodeId: 'model', sourceOutput: 'VAE', targetNodeId: 'decode', targetInput: 'vae' },
      { sourceNodeId: 'negative', sourceOutput: 'CONDITIONING', targetNodeId: 'sampler', targetInput: 'negative' },
      { sourceNodeId: 'model', sourceOutput: 'MODEL', targetNodeId: 'lora', targetInput: 'model' },
      { sourceNodeId: 'model', sourceOutput: 'CLIP', targetNodeId: 'lora', targetInput: 'clip' },
      { sourceNodeId: 'lora', sourceOutput: 'MODEL', targetNodeId: 'sampler', targetInput: 'model' },
      { sourceNodeId: 'lora', sourceOutput: 'CLIP', targetNodeId: 'negative', targetInput: 'clip' },
      { sourceNodeId: 'sampler', sourceOutput: 'LATENT', targetNodeId: 'decode', targetInput: 'samples' },
    ];
    for (const edge of accepted) {
      expect(checkWorkflowConnection(graph, edge), `${edge.sourceOutput} to ${edge.targetInput}`).toEqual({ ok: true });
    }
  });

  it('refuses a CLIP into a VAE input with a plain message', () => {
    expect(
      checkWorkflowConnection(looseGraph(), {
        sourceNodeId: 'model',
        sourceOutput: 'CLIP',
        targetNodeId: 'decode',
        targetInput: 'vae',
      }),
    ).toEqual({ ok: false, message: 'The vae input on VAE Decode takes VAE, not CLIP.' });
  });

  it('refuses an output the source does not have, a self link and a loop', () => {
    const graph = looseGraph();
    expect(
      checkWorkflowConnection(graph, { sourceNodeId: 'prompt', sourceOutput: 'CLIP', targetNodeId: 'lora', targetInput: 'clip' }),
    ).toEqual({ ok: false, message: 'Prompt Encode has no CLIP output.' });
    expect(
      checkWorkflowConnection(graph, { sourceNodeId: 'lora', sourceOutput: 'MODEL', targetNodeId: 'lora', targetInput: 'model' }),
    ).toEqual({ ok: false, message: 'A node cannot connect to itself.' });

    // second.model <- first, so first.model <- second would be a loop.
    graph.nodes.first = node('first', 'LoraLoader', 'First LoRA');
    graph.nodes.second = node('second', 'LoraLoader', 'Second LoRA', {
      model: { kind: 'link', nodeId: 'first', output: 'MODEL' },
    });
    expect(
      checkWorkflowConnection(graph, { sourceNodeId: 'second', sourceOutput: 'MODEL', targetNodeId: 'first', targetInput: 'model' }),
    ).toEqual({ ok: false, message: 'That link would make a loop: Second LoRA already takes its input from First LoRA.' });
  });

  it('refuses a literal input and a node type it cannot wire', () => {
    const graph = looseGraph();
    graph.nodes.custom = node('custom', 'WeirdCustomNode', 'Weird');
    expect(
      checkWorkflowConnection(graph, { sourceNodeId: 'model', sourceOutput: 'MODEL', targetNodeId: 'sampler', targetInput: 'steps' }),
    ).toEqual({ ok: false, message: 'Sampler has no steps input to link.' });
    expect(
      checkWorkflowConnection(graph, { sourceNodeId: 'model', sourceOutput: 'MODEL', targetNodeId: 'custom', targetInput: 'model' }),
    ).toEqual({ ok: false, message: 'Weird is a node type the editor cannot wire.' });
  });
});

describe('planWorkflowConnection (Start connection, then the target node)', () => {
  it('connects to the input that takes the chosen output', () => {
    const graph = looseGraph();
    expect(planWorkflowConnection(graph, 'model', 'CLIP', 'prompt')).toEqual({
      ok: true,
      edge: { sourceNodeId: 'model', sourceOutput: 'CLIP', targetNodeId: 'prompt', targetInput: 'clip' },
    });
    expect(planWorkflowConnection(graph, 'model', 'VAE', 'decode')).toEqual({
      ok: true,
      edge: { sourceNodeId: 'model', sourceOutput: 'VAE', targetNodeId: 'decode', targetInput: 'vae' },
    });
    // CONDITIONING lands on the sampler's positive input by default.
    expect(planWorkflowConnection(graph, 'prompt', 'CONDITIONING', 'sampler')).toMatchObject({
      ok: true,
      edge: { targetInput: 'positive' },
    });
  });

  it('refuses a target with no input of that type, naming both ends', () => {
    expect(planWorkflowConnection(looseGraph(), 'model', 'CLIP', 'decode')).toEqual({
      ok: false,
      message: 'VAE Decode has no CLIP input, so Model Loader CLIP cannot connect to it.',
    });
  });
});

describe('listLinkSources', () => {
  it('offers every other node output of the type the input takes', () => {
    const graph = looseGraph();
    expect(listLinkSources(graph, 'prompt', 'clip').map((option) => option.label)).toEqual([
      'Model Loader CLIP',
      'LoRA Loader CLIP',
    ]);
    expect(listLinkSources(graph, 'sampler', 'negative').map((option) => option.label)).toEqual([
      'Prompt Encode CONDITIONING',
      'Negative Encode CONDITIONING',
    ]);
    expect(listLinkSources(graph, 'lora', 'model').map((option) => option.label)).toEqual(['Model Loader MODEL']);
  });

  it('leaves out a source that would make a loop', () => {
    const graph = looseGraph();
    graph.nodes.second = node('second', 'LoraLoader', 'Second LoRA', {
      model: { kind: 'link', nodeId: 'lora', output: 'MODEL' },
    });
    expect(listLinkSources(graph, 'lora', 'model').map((option) => option.nodeId)).toEqual(['model']);
  });
});

describe('findLinkTypeIssues', () => {
  it('finds nothing wrong in the built-in graphs', () => {
    for (const workflow of DEFAULT_WORKFLOWS) {
      expect(findLinkTypeIssues(workflow.graph)).toEqual([]);
    }
  });

  it('reports a link whose output type does not match the input', () => {
    const graph = looseGraph();
    graph.nodes.sampler.inputs.positive = { kind: 'link', nodeId: 'model', output: 'CLIP' };
    expect(findLinkTypeIssues(graph)).toEqual([
      {
        severity: 'error',
        code: 'invalid-link',
        message: 'Sampler positive takes CONDITIONING, but it is linked to Model Loader CLIP.',
        nodeId: 'sampler',
      },
    ]);
  });
});

describe('node names', () => {
  it('numbers nodes that share a label so each can be told apart', () => {
    const graph = looseGraph();
    graph.nodes.extra = node('extra', 'CLIPTextEncode', 'Prompt Encode');
    const names = workflowNodeNames(graph);
    expect(names.prompt).toBe('Prompt Encode');
    expect(names.extra).toBe('Prompt Encode 2');
    expect(names.model).toBe('Model Loader');
  });

  it('gives an added node a label no other node has', () => {
    const graph = looseGraph();
    expect(uniqueNodeLabel(graph, 'Empty Latent')).toBe('Empty Latent');
    expect(uniqueNodeLabel(graph, 'Prompt Encode')).toBe('Prompt Encode 2');
    graph.nodes.extra = node('extra', 'CLIPTextEncode', 'Prompt Encode 2');
    expect(uniqueNodeLabel(graph, 'Prompt Encode')).toBe('Prompt Encode 3');
  });
});
