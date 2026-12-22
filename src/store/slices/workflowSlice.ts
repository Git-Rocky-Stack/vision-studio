import type { AppSet, AppGet } from '../appStore.types';
import type {
  WorkflowRuntimeState,
  WorkflowStepRecord,
  WorkflowGraph,
  WorkflowGraphInput,
  WorkflowGraphNode,
  WorkflowGraphEdge,
  WorkflowRecord,
  WorkflowRunRecord,
  WorkflowRunInput,
} from '@/types/workflow';
import { checkWorkflowConnection } from '@/features/workflow/workflowConnections';

const baselineWorkflowSteps: WorkflowStepRecord[] = [
  { id: 'prompt', label: 'Prompt', detail: 'Collect prompt, negative prompt, and references.', state: 'ready' },
  { id: 'model', label: 'Model', detail: 'Use the selected generation profile.', state: 'ready' },
  { id: 'generate', label: 'Generate', detail: 'Queue the image generation run.', state: 'pending' },
  { id: 'review', label: 'Review', detail: 'Send output to Viewer for comparison.', state: 'pending' },
  { id: 'save', label: 'Save', detail: 'Capture accepted output to Boards and Gallery.', state: 'pending' },
];

type WorkflowSettings = WorkflowRecord['settings'];

function link(nodeId: string, output: string): WorkflowGraphInput {
  return { kind: 'link', nodeId, output };
}

function literal(value: string | number): WorkflowGraphInput {
  return { kind: 'literal', value };
}

/**
 * A built-in text-to-image graph in ComfyUI's own shape, so Export and Run on
 * ComfyUI send a prompt ComfyUI accepts: every required input is present and
 * every link names a real output slot (the image comes from VAE Decode, not
 * from the sampler, whose only output is a latent). The local engine reads the
 * same graph: prompt texts (empty falls back to the scene, then the draft),
 * the checkpoint, the Empty Latent size, and the sampler's seed, steps, CFG
 * and sampler_name/scheduler pair (mapped to the local engine's sampler).
 * The Model Loader names no checkpoint: no file is assumed to exist, so the
 * user picks an installed one or one of the ComfyUI server's (a local run
 * otherwise uses the hand-off draft's model, if there is one).
 */
function buildBuiltInGraph(settings: WorkflowSettings): WorkflowGraph {
  const nodes: Record<string, WorkflowGraphNode> = {
    model: { id: 'model', classType: 'CheckpointLoaderSimple', label: 'Model Loader', position: { x: 40, y: 200 }, inputs: { ckpt_name: literal('') }, metadata: { state: 'ready', description: 'Load a model checkpoint.' } },
    prompt: { id: 'prompt', classType: 'CLIPTextEncode', label: 'Prompt Encode', position: { x: 300, y: 40 }, inputs: { text: literal(''), clip: link('model', 'CLIP') }, metadata: { state: 'ready', description: 'Encode prompt text for generation.' } },
    negative: { id: 'negative', classType: 'CLIPTextEncode', label: 'Negative Encode', position: { x: 300, y: 180 }, inputs: { text: literal(''), clip: link('model', 'CLIP') }, metadata: { state: 'ready', description: 'Encode the negative prompt.' } },
    latent: { id: 'latent', classType: 'EmptyLatentImage', label: 'Empty Latent', position: { x: 300, y: 320 }, inputs: { width: literal(settings.width), height: literal(settings.height), batch_size: literal(1) }, metadata: { state: 'ready', description: 'Set the size of the generated image.' } },
    sampler: { id: 'sampler', classType: 'KSampler', label: 'Sampler', position: { x: 560, y: 180 }, inputs: { model: link('model', 'MODEL'), positive: link('prompt', 'CONDITIONING'), negative: link('negative', 'CONDITIONING'), latent_image: link('latent', 'LATENT'), seed: literal(1), steps: literal(settings.steps), cfg: literal(settings.cfgScale), sampler_name: literal('euler_ancestral'), scheduler: literal('normal'), denoise: literal(1) }, metadata: { state: 'pending', description: 'Queue the image generation run.' } },
    decode: { id: 'decode', classType: 'VAEDecode', label: 'VAE Decode', position: { x: 820, y: 180 }, inputs: { samples: link('sampler', 'LATENT'), vae: link('model', 'VAE') }, metadata: { state: 'pending', description: 'Decode the sampled latent into an image.' } },
    preview: { id: 'preview', classType: 'PreviewImage', label: 'Preview', position: { x: 1080, y: 100 }, inputs: { images: link('decode', 'IMAGE') }, metadata: { state: 'pending', description: 'Preview generated output.' } },
    save: { id: 'save', classType: 'SaveImage', label: 'Save Output', position: { x: 1080, y: 280 }, inputs: { images: link('decode', 'IMAGE'), filename_prefix: literal('vision-studio') }, metadata: { state: 'pending', description: 'Save accepted output.' } },
  };

  // One edge per link input, so the drawn connections are exactly the links.
  const edges: WorkflowGraphEdge[] = Object.values(nodes).flatMap((node) =>
    Object.entries(node.inputs).flatMap(([targetInput, input]) =>
      input.kind === 'link'
        ? [{
            id: `edge-${input.nodeId}-${node.id}-${targetInput}`,
            sourceNodeId: input.nodeId,
            sourceOutput: input.output,
            targetNodeId: node.id,
            targetInput,
          }]
        : [],
    ),
  );

  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

const BASELINE_SETTINGS: WorkflowSettings = { width: 1024, height: 1024, steps: 25, cfgScale: 7.5 };
const STORYBOARD_SETTINGS: WorkflowSettings = { width: 1280, height: 720, steps: 30, cfgScale: 7 };

export const DEFAULT_WORKFLOWS: WorkflowRecord[] = [
  {
    id: 'image-generation-baseline',
    name: 'Image generation baseline',
    status: 'draft',
    description: 'Reusable text-to-image pass for current prompt and reference context.',
    tags: ['image', 'baseline'],
    notes: 'Use this path before branching accepted output into Viewer, Boards, or Gallery.',
    profile: 'Balanced image run',
    summary: '1024 x 1024, 25 steps, CFG 7.5',
    settings: BASELINE_SETTINGS,
    inputs: ['Prompt', 'References'],
    steps: baselineWorkflowSteps,
    graph: buildBuiltInGraph(BASELINE_SETTINGS),
    runOutputSummary: null,
    runHistory: [],
  },
  {
    id: 'storyboard-frame',
    name: 'Storyboard frame',
    status: 'draft',
    description: 'Creates a scene-aligned frame while preserving character and board context.',
    tags: ['storyboard', 'scene'],
    notes: 'Use this path when a single board frame needs continuity before review.',
    profile: 'Scene continuity run',
    summary: '1280 x 720, 30 steps, CFG 7',
    settings: STORYBOARD_SETTINGS,
    inputs: ['Scene prompt', 'Character references'],
    steps: baselineWorkflowSteps.map((step) => ({ ...step })),
    graph: buildBuiltInGraph(STORYBOARD_SETTINGS),
    runOutputSummary: null,
    runHistory: [],
  },
];

function cloneWorkflow(workflow: WorkflowRecord): WorkflowRecord {
  return structuredClone(workflow);
}

function createDefaultWorkflowRuntimeState(): WorkflowRuntimeState {
  return {
    issues: [],
    activeJobId: null,
    lastRunId: null,
    lastFailureMessage: null,
    lastResolvedRequest: null,
  };
}

function createWorkflowEdgeId(_edge: Omit<WorkflowGraphEdge, 'id'>): string {
  return `edge-${crypto.randomUUID()}`;
}

function createDraftWorkflow(name: string): WorkflowRecord {
  return {
    ...cloneWorkflow(DEFAULT_WORKFLOWS[0]),
    id: `workflow-${crypto.randomUUID()}`,
    name,
    status: 'draft',
    description: '',
    tags: [],
    notes: '',
    runOutputSummary: null,
    runHistory: [],
  };
}

export const workflowInitialState = {
  workflowRecords: DEFAULT_WORKFLOWS.map(cloneWorkflow),
  activeWorkflowId: DEFAULT_WORKFLOWS[0].id,
  workflowRuntimeById: {} as Record<string, WorkflowRuntimeState>,
};

export function createWorkflowActions(set: AppSet, get: AppGet) {
  return {
    setActiveWorkflow: (workflowId: string) =>
      set((state) =>
        state.workflowRecords.some((workflow) => workflow.id === workflowId)
          ? { activeWorkflowId: workflowId }
          : {}
      ),

    createWorkflowFromGraph: (name: string, graph: WorkflowGraph): WorkflowRecord => {
      const workflow: WorkflowRecord = { ...createDraftWorkflow(name), graph };
      set((state) => ({
        workflowRecords: [...state.workflowRecords, workflow],
        activeWorkflowId: workflow.id,
      }));
      return workflow;
    },

    setWorkflowStatus: (workflowId: string, status: WorkflowRecord['status']) =>
      set((state) => ({
        workflowRecords: state.workflowRecords.map((workflow) =>
          workflow.id === workflowId ? { ...workflow, status } : workflow
        ),
      })),

    // A field set to null clears it (a finished run has no active job); a
    // field left undefined keeps its current value.
    setWorkflowRuntimeState: (workflowId: string, patch: Partial<WorkflowRuntimeState>) =>
      set((state) => {
        const current = state.workflowRuntimeById[workflowId] ?? createDefaultWorkflowRuntimeState();
        const changes = Object.fromEntries(
          Object.entries(patch).filter(([, value]) => value !== undefined),
        ) as Partial<WorkflowRuntimeState>;
        return {
          workflowRuntimeById: {
            ...state.workflowRuntimeById,
            [workflowId]: { ...current, ...changes },
          },
        };
      }),

    recordWorkflowRun: (workflowId: string, run: WorkflowRunInput) =>
      set((state) => ({
        workflowRecords: state.workflowRecords.map((workflow) => {
          if (workflow.id !== workflowId) return workflow;

          const storedRun: WorkflowRunRecord = {
            id: run.id ?? `run-${crypto.randomUUID()}`,
            status: run.status,
            summary: run.summary,
            createdAt: run.createdAt ?? new Date().toISOString(),
            ...(run.outputAssetId ? { outputAssetId: run.outputAssetId } : {}),
          };
          const existingRuns = workflow.runHistory.filter((entry) => entry.id !== storedRun.id);

          return {
            ...workflow,
            runOutputSummary: storedRun.summary,
            runHistory: [storedRun, ...existingRuns].slice(0, 10),
          };
        }),
      })),

    addWorkflowNode: (
      workflowId: string,
      node: Omit<WorkflowGraphNode, 'id'>
    ): WorkflowGraphNode | null => {
      const workflow = get().workflowRecords.find((record) => record.id === workflowId);
      if (!workflow) return null;

      const storedNode: WorkflowGraphNode = {
        ...node,
        id: `node-${crypto.randomUUID()}`,
        inputs: Object.fromEntries(
          Object.entries(node.inputs).map(([inputName, input]) => [inputName, { ...input }])
        ),
        position: { ...node.position },
        size: node.size ? { ...node.size } : undefined,
        metadata: node.metadata ? { ...node.metadata } : undefined,
      };

      set((state) => ({
        workflowRecords: state.workflowRecords.map((record) => {
          if (record.id !== workflowId) return record;

          return {
            ...record,
            graph: {
              ...record.graph,
              nodes: {
                ...record.graph.nodes,
                [storedNode.id]: storedNode,
              },
            },
          };
        }),
      }));

      return storedNode;
    },

    moveWorkflowNode: (
      workflowId: string,
      nodeId: string,
      position: WorkflowGraphNode['position']
    ): void => {
      const workflow = get().workflowRecords.find((record) => record.id === workflowId);
      if (!workflow?.graph.nodes[nodeId]) return;

      set((state) => ({
        workflowRecords: state.workflowRecords.map((w) => {
          if (w.id !== workflowId) return w;
          const node = w.graph.nodes[nodeId];
          if (!node) return w;

          return {
            ...w,
            graph: {
              ...w.graph,
              nodes: {
                ...w.graph.nodes,
                [nodeId]: {
                  ...node,
                  position: { ...position },
                },
              },
            },
          };
        }),
      }));
    },

    updateWorkflowNode: (
      workflowId: string,
      nodeId: string,
      updates: Partial<Omit<WorkflowGraphNode, 'id'>>
    ): void => {
      const workflow = get().workflowRecords.find((record) => record.id === workflowId);
      if (!workflow?.graph.nodes[nodeId]) return;

      set((state) => ({
        workflowRecords: state.workflowRecords.map((w) => {
          if (w.id !== workflowId) return w;
          const node = w.graph.nodes[nodeId];
          if (!node) return w;

          return {
            ...w,
            graph: {
              ...w.graph,
              nodes: {
                ...w.graph.nodes,
                [nodeId]: {
                  ...node,
                  ...updates,
                  inputs: updates.inputs
                    ? Object.fromEntries(
                        Object.entries(updates.inputs).map(([inputName, input]) => [
                          inputName,
                          { ...input },
                        ])
                      )
                    : node.inputs,
                  position: updates.position ? { ...updates.position } : node.position,
                  size: updates.size ? { ...updates.size } : node.size,
                  metadata: updates.metadata ? { ...updates.metadata } : node.metadata,
                },
              },
            },
          };
        }),
      }));
    },

    deleteWorkflowNode: (workflowId: string, nodeId: string): void => {
      const workflow = get().workflowRecords.find((record) => record.id === workflowId);
      if (!workflow?.graph.nodes[nodeId]) return;

      set((state) => ({
        workflowRecords: state.workflowRecords.map((w) => {
          if (w.id !== workflowId) return w;

          const { [nodeId]: _deletedNode, ...nodes } = w.graph.nodes;
          const cleanedNodes = Object.fromEntries(
            Object.entries(nodes).map(([id, node]) => [
              id,
              {
                ...node,
                inputs: Object.fromEntries(
                  Object.entries(node.inputs).filter(([, input]) =>
                    input.kind === 'link' ? input.nodeId !== nodeId : true
                  )
                ),
              },
            ])
          );

          return {
            ...w,
            graph: {
              ...w.graph,
              nodes: cleanedNodes,
              edges: w.graph.edges.filter(
                (edge) => edge.sourceNodeId !== nodeId && edge.targetNodeId !== nodeId
              ),
            },
          };
        }),
      }));
    },

    connectWorkflowNodes: (
      workflowId: string,
      edge: Omit<WorkflowGraphEdge, 'id'>
    ): WorkflowGraphEdge | null => {
      const workflow = get().workflowRecords.find((record) => record.id === workflowId);
      if (!workflow) return null;
      // Typed wiring: the output's type must be the type the input takes, and
      // the link must not be a self link or a loop (the editor shows why).
      if (!checkWorkflowConnection(workflow.graph, edge).ok) return null;

      const storedEdge: WorkflowGraphEdge = {
        ...edge,
        id: createWorkflowEdgeId(edge),
      };

      set((state) => ({
        workflowRecords: state.workflowRecords.map((record) => {
          if (record.id !== workflowId) return record;
          const targetNode = record.graph.nodes[edge.targetNodeId];

          return {
            ...record,
            graph: {
              ...record.graph,
              nodes: {
                ...record.graph.nodes,
                [edge.targetNodeId]: {
                  ...targetNode,
                  inputs: {
                    ...targetNode.inputs,
                    [edge.targetInput]: {
                      kind: 'link',
                      nodeId: edge.sourceNodeId,
                      output: edge.sourceOutput,
                    },
                  },
                },
              },
              edges: [
                ...record.graph.edges.filter(
                  (item) =>
                    item.targetNodeId !== edge.targetNodeId ||
                    item.targetInput !== edge.targetInput
                ),
                storedEdge,
              ],
            },
          };
        }),
      }));

      return storedEdge;
    },

    disconnectWorkflowInput: (workflowId: string, nodeId: string, inputName: string): void =>
      set((state) => ({
        workflowRecords: state.workflowRecords.map((workflow) => {
          if (workflow.id !== workflowId) return workflow;
          const node = workflow.graph.nodes[nodeId];
          if (node?.inputs[inputName]?.kind !== 'link') return workflow;
          const inputs = { ...node.inputs };
          delete inputs[inputName];
          return {
            ...workflow,
            graph: {
              ...workflow.graph,
              nodes: { ...workflow.graph.nodes, [nodeId]: { ...node, inputs } },
              edges: workflow.graph.edges.filter(
                (edge) => edge.targetNodeId !== nodeId || edge.targetInput !== inputName,
              ),
            },
          };
        }),
      })),

    deleteWorkflowEdge: (workflowId: string, edgeId: string): void =>
      set((state) => ({
        workflowRecords: state.workflowRecords.map((workflow) => {
          if (workflow.id !== workflowId) return workflow;
          const edge = workflow.graph.edges.find((item) => item.id === edgeId);
          if (!edge) return workflow;
          const targetNode = workflow.graph.nodes[edge.targetNodeId];
          const targetInput = targetNode?.inputs[edge.targetInput];
          const shouldDeleteInput =
            targetInput?.kind === 'link' &&
            targetInput.nodeId === edge.sourceNodeId &&
            targetInput.output === edge.sourceOutput;

          return {
            ...workflow,
            graph: {
              ...workflow.graph,
              nodes:
                targetNode && shouldDeleteInput
                  ? {
                      ...workflow.graph.nodes,
                      [targetNode.id]: {
                        ...targetNode,
                        inputs: Object.fromEntries(
                          Object.entries(targetNode.inputs).filter(
                            ([inputName]) => inputName !== edge.targetInput
                          )
                        ),
                      },
                    }
                  : workflow.graph.nodes,
              edges: workflow.graph.edges.filter((item) => item.id !== edgeId),
            },
          };
        }),
      })),

    setWorkflowGraphViewport: (
      workflowId: string,
      viewport: NonNullable<WorkflowGraph['viewport']>
    ): void =>
      set((state) => ({
        workflowRecords: state.workflowRecords.map((workflow) =>
          workflow.id === workflowId
            ? {
                ...workflow,
                graph: {
                  ...workflow.graph,
                  viewport: { ...viewport },
                },
              }
            : workflow
        ),
      })),
  };
}
