import { describe, expect, it } from 'vitest';
import type { WorkflowGraph } from '@/types/workflow';
import type { ComfyPrompt } from './comfyExport';
import { exportWorkflowGraphToComfyPrompt } from './comfyExport';
import { importComfyPromptToWorkflowGraph } from './comfyImport';
import { DEFAULT_WORKFLOWS } from '@/store/slices/workflowSlice';

// Structural equality that ignores positions (export drops them; import re-lays-out).
function structural(graph: WorkflowGraph) {
  return Object.fromEntries(
    Object.entries(graph.nodes).map(([id, node]) => [
      id,
      { classType: node.classType, label: node.label, inputs: node.inputs },
    ])
  );
}

const firstClassGraph: WorkflowGraph = {
  nodes: {
    '1': { id: '1', classType: 'CheckpointLoaderSimple', label: 'Loader', position: { x: 0, y: 0 }, inputs: { ckpt_name: { kind: 'literal', value: 'flux1-dev.safetensors' } } },
    '2': { id: '2', classType: 'CLIPTextEncode', label: 'Prompt', position: { x: 0, y: 0 }, inputs: { text: { kind: 'literal', value: 'a city' }, clip: { kind: 'link', nodeId: '1', output: 'CLIP' } } },
  },
  edges: [{ id: 'e1', sourceNodeId: '1', sourceOutput: 'CLIP', targetNodeId: '2', targetInput: 'clip' }],
};

describe('round-trip fidelity (S6)', () => {
  it('import(export(g)) is structurally faithful (positions excluded)', () => {
    const reimported = importComfyPromptToWorkflowGraph(
      exportWorkflowGraphToComfyPrompt(firstClassGraph),
      { knownModelFilenames: ['flux1-dev.safetensors'] }
    ).graph;
    expect(structural(reimported)).toEqual(structural(firstClassGraph));
  });

  it('export(import(p)) reproduces a first-class prompt exactly', () => {
    const prompt: ComfyPrompt = {
      '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'flux1-dev.safetensors' }, _meta: { title: 'Loader' } },
      '2': { class_type: 'CLIPTextEncode', inputs: { text: 'a city', clip: ['1', 1] }, _meta: { title: 'Prompt' } },
    };
    const reexported = exportWorkflowGraphToComfyPrompt(
      importComfyPromptToWorkflowGraph(prompt, { knownModelFilenames: ['flux1-dev.safetensors'] }).graph
    );
    expect(reexported).toEqual(prompt);
  });

  it('round-trips CLIP, VAE, negative and LoRA passthrough links on their ComfyUI slots', () => {
    const graph = structuredClone(DEFAULT_WORKFLOWS[0].graph);
    graph.nodes.lora = {
      id: 'lora',
      classType: 'LoraLoader',
      label: 'LoRA Loader',
      position: { x: 0, y: 0 },
      inputs: {
        lora_name: { kind: 'literal', value: 'flux-ink.safetensors' },
        strength_model: { kind: 'literal', value: 1 },
        strength_clip: { kind: 'literal', value: 1 },
        model: { kind: 'link', nodeId: 'model', output: 'MODEL' },
        clip: { kind: 'link', nodeId: 'model', output: 'CLIP' },
      },
    };
    graph.nodes.sampler.inputs.model = { kind: 'link', nodeId: 'lora', output: 'MODEL' };
    graph.nodes.prompt.inputs.clip = { kind: 'link', nodeId: 'lora', output: 'CLIP' };
    graph.nodes.negative.inputs.clip = { kind: 'link', nodeId: 'lora', output: 'CLIP' };

    const exported = exportWorkflowGraphToComfyPrompt(graph);
    // ComfyUI's slot order: CheckpointLoaderSimple MODEL 0, CLIP 1, VAE 2; LoraLoader MODEL 0, CLIP 1.
    expect(exported.lora.inputs).toMatchObject({ model: ['model', 0], clip: ['model', 1] });
    expect(exported.prompt.inputs.clip).toEqual(['lora', 1]);
    expect(exported.decode.inputs.vae).toEqual(['model', 2]);
    expect(exported.sampler.inputs).toMatchObject({ model: ['lora', 0], negative: ['negative', 0] });

    const reimported = importComfyPromptToWorkflowGraph(exported, { knownModelFilenames: [] }).graph;
    expect(structural(reimported)).toEqual(structural(graph));
    const links = (g: WorkflowGraph) =>
      g.edges.map((edge) => `${edge.sourceNodeId}.${edge.sourceOutput}>${edge.targetNodeId}.${edge.targetInput}`).sort();
    const drawn = Object.values(graph.nodes).flatMap((node) =>
      Object.entries(node.inputs).flatMap(([name, input]) =>
        input.kind === 'link' ? [`${input.nodeId}.${input.output}>${node.id}.${name}`] : [],
      ),
    );
    expect(links(reimported)).toEqual(drawn.sort());
  });

  it('passes opaque-node slots through unchanged on export(import(p))', () => {
    const prompt: ComfyPrompt = {
      '1': { class_type: 'CustomLoader', inputs: {}, _meta: { title: 'Custom' } },
      '2': { class_type: 'SaveImage', inputs: { images: ['1', 3] }, _meta: { title: 'Save' } },
    };
    const reexported = exportWorkflowGraphToComfyPrompt(
      importComfyPromptToWorkflowGraph(prompt, { knownModelFilenames: [] }).graph
    );
    expect(reexported['2'].inputs.images).toEqual(['1', '3']);
  });
});
