export type WorkbenchView = 'canvas' | 'viewer' | 'workflow' | 'launchpad';

export type WorkflowStepState = 'ready' | 'pending' | 'complete';

export interface WorkflowStepRecord {
  id: string;
  label: string;
  detail: string;
  state: WorkflowStepState;
}

export interface WorkflowRunRecord {
  id: string;
  status: 'queued' | 'running' | 'complete' | 'failed';
  summary: string;
  createdAt: string;
  outputAssetId?: string;
}

export type WorkflowRunInput = Omit<WorkflowRunRecord, 'id' | 'createdAt'> &
  Partial<Pick<WorkflowRunRecord, 'id' | 'createdAt'>>;

export interface WorkflowExecutionIssue {
  severity: 'error' | 'warning';
  code:
    | 'invalid-graph'
    | 'unsupported-node'
    | 'missing-sampler'
    | 'multiple-samplers'
    | 'missing-prompt'
    | 'missing-model'
    | 'invalid-sampler-value'
    | 'backend-unavailable'
    | 'provider-config'
    // #43 LoRA Loader node resolution:
    | 'missing-lora'
    | 'unknown-lora'
    | 'incompatible-lora'
    | 'invalid-lora-strength'
    // Typed wiring: a link whose output type the input does not take.
    | 'invalid-link'
    // A prompt longer than the backend accepts.
    | 'invalid-prompt'
    // Local runs: a ComfyUI sampler pair or denoise the local engine cannot honour.
    | 'unsupported-sampler'
    | 'unsupported-denoise';
  message: string;
  nodeId?: string;
}

export interface WorkflowExecutionSummary {
  prompt: string;
  negativePrompt: string;
  model: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  seed?: number;
  /** Local runs: the local engine sampler the graph's sampler pair maps to. */
  scheduler?: string;
}

export interface WorkflowGenerationRequest {
  prompt: string;
  negative_prompt: string;
  model: string;
  width: number;
  height: number;
  steps: number;
  cfg_scale: number;
  seed?: number;
  /**
   * Local runs only: the local engine sampler mapped from the graph's KSampler
   * sampler_name and scheduler pair. Hosted routes never carry it.
   */
  scheduler?: string;
  /** #43: LoRA Loader chain selections mapped to installed records, checkpoint-first. */
  loras?: Array<{ id: string; weight: number }>;
  /**
   * #42: Hub repo id for HuggingFace adapter-by-model-id dispatch, attached by
   * the workflow route step when the chain satisfies the narrow hosted
   * contract (exactly one flux Hub-hosted LoRA at strength 1.0).
   */
  __huggingFaceLoraAdapter?: string;
}

export interface WorkflowRuntimeState {
  issues: WorkflowExecutionIssue[];
  activeJobId: string | null;
  lastRunId: string | null;
  lastFailureMessage: string | null;
  lastResolvedRequest: WorkflowExecutionSummary | null;
}

export interface WorkflowExecutionContext {
  activeScenePrompt: string | null;
  activeSceneNegativePrompt: string | null;
  generationDraft: {
    prompt: string;
    negativePrompt: string;
    model: string;
    width: number;
    height: number;
    steps: number;
    cfgScale: number;
    scheduler: string;
    seed: number;
    generationType: 'image' | 'video';
  } | null;
  /**
   * Installed-library projection. The optional fields beyond id/name feed the
   * #43 LoRA Loader resolution (record mapping + base-arch compatibility) and
   * the #42 hosted LoRA check (repo_id).
   */
  availableModels: Array<{
    id?: string;
    name?: string;
    artifact_type?: string;
    base_architecture?: string;
    locations?: string[];
    availability?: string;
    repo_id?: string | null;
  }>;
}

export interface WorkflowExecutionValidationResult {
  issues: WorkflowExecutionIssue[];
  summary: WorkflowExecutionSummary | null;
}

export interface WorkflowGraph {
  nodes: Record<string, WorkflowGraphNode>;
  edges: WorkflowGraphEdge[];
  viewport?: { x: number; y: number; zoom: number };
}

export interface WorkflowGraphNode {
  id: string;
  classType: string;
  label: string;
  inputs: Record<string, WorkflowGraphInput>;
  position: { x: number; y: number };
  size?: { width: number; height: number };
  metadata?: {
    state?: WorkflowStepState;
    description?: string;
  };
}

export type WorkflowGraphInput =
  | { kind: 'literal'; value: string | number | boolean | null }
  | { kind: 'link'; nodeId: string; output: string };

export interface WorkflowGraphEdge {
  id: string;
  sourceNodeId: string;
  sourceOutput: string;
  targetNodeId: string;
  targetInput: string;
}

export interface WorkflowRecord {
  id: string;
  name: string;
  status: 'draft' | 'ready' | 'running' | 'complete';
  description: string;
  tags: string[];
  notes: string;
  profile: string;
  summary: string;
  settings: {
    width: number;
    height: number;
    steps: number;
    cfgScale: number;
  };
  inputs: string[];
  steps: WorkflowStepRecord[];
  graph: WorkflowGraph;
  runOutputSummary: string | null;
  runHistory: WorkflowRunRecord[];
}
