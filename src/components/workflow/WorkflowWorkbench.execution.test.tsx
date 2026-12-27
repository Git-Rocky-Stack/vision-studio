import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { ElectronAPI, JobStatus } from '@/types/electron';
import { runWorkflowExecution } from '@/features/workflow/runWorkflowExecution';
import { OPENROUTER_LORA_UNSUPPORTED_MESSAGE } from '../../../shared/hostedLoraRouting';
import { WorkflowWorkbench } from './WorkflowWorkbench';

describe('WorkflowWorkbench execution', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState((state) => ({
      ...state,
      systemInfo: {
        ...state.systemInfo,
        backendConnected: true,
      },
      generationDraft: {
        generationType: 'image',
        prompt: 'workflow prompt from draft',
        negativePrompt: 'workflow negative',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        model: 'flux-dev',
        scheduler: 'Euler a',
        seed: 42,
      },
    }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'electron');
  });

  it('shows the resolved request summary and routes a completed workflow run to Viewer', async () => {
    const user = userEvent.setup();
    const completedStatus: JobStatus = {
      job_id: 'job-1',
      status: 'completed',
      type: 'image',
      created_at: '2026-04-22T20:00:00.000Z',
      completed_at: '2026-04-22T20:00:05.000Z',
      progress: 100,
      result: {
        images: ['/outputs/job-1/image-1.png'],
        seed: 1,
      },
    };
    const { generateImageMock, getStatusMock, notifyMock } = installElectronMock([completedStatus]);

    render(<WorkflowWorkbench />);

    await user.click(screen.getByRole('button', { name: 'Validate' }));

    expect(await screen.findByText('workflow prompt from draft')).toBeInTheDocument();
    // The built-in Model Loader names no checkpoint, so a local run takes the
    // hand-off draft's model; the sampler is the graph's own pair, mapped.
    expect(screen.getByText('flux-dev')).toBeInTheDocument();
    expect(screen.getByText('Sampler Euler a')).toBeInTheDocument();
    expect(
      useAppStore.getState().workflowRuntimeById['image-generation-baseline']?.lastResolvedRequest
    ).toMatchObject({
      prompt: 'workflow prompt from draft',
      negativePrompt: 'workflow negative',
      model: 'flux-dev',
      scheduler: 'Euler a',
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 7.5,
      seed: 1,
    });

    await user.click(screen.getByRole('button', { name: 'Run workflow' }));

    await waitFor(() => {
      expect(generateImageMock).toHaveBeenCalledWith({
        prompt: 'workflow prompt from draft',
        negative_prompt: 'workflow negative',
        model: 'flux-dev',
        width: 1024,
        height: 1024,
        steps: 25,
        cfg_scale: 7.5,
        seed: 1,
        scheduler: 'Euler a',
        acceleration_settings: {
          master_enable: true,
          sdpa: 'auto',
          channels_last: 'auto',
          compile: 'auto',
          quantization: 'auto',
          attention_slicing: 'auto',
          tensorrt: 'auto',
        },
      });
    });

    await waitFor(() => {
      const state = useAppStore.getState();
      expect(state.centerView).toBe('viewer');
      expect(state.activeViewerItemId).toBe('asset-job-1::/outputs/job-1/image-1.png');
    });

    expect(getStatusMock).toHaveBeenCalledWith('job-1');
    expect(notifyMock).toHaveBeenCalledWith(
      'generation_complete',
      expect.objectContaining({
        title: 'Workflow Ready',
      })
    );
  });

  it('records and shows a ComfyUI run result the same way as a local run', async () => {
    const user = userEvent.setup();
    const completedStatus: JobStatus = {
      job_id: 'comfy-job-1',
      status: 'completed',
      type: 'image',
      created_at: '2026-04-22T20:00:00.000Z',
      completed_at: '2026-04-22T20:00:05.000Z',
      progress: 100,
      result: { images: ['/outputs/comfy-job-1/output_001.png'] },
    };
    const { runGraphMock, getStatusMock, notifyMock } = installElectronMock([completedStatus]);
    setBaselineCheckpoint('flux1-dev.safetensors');

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Run on ComfyUI' }));

    await waitFor(() => {
      expect(useAppStore.getState().workflowRecords[0].runHistory[0]).toMatchObject({
        status: 'complete',
        summary: 'Generated 1 image',
        outputAssetId: 'comfy-job-1::/outputs/comfy-job-1/output_001.png',
      });
    });
    expect(runGraphMock).toHaveBeenCalledWith({
      graph: expect.objectContaining({
        sampler: expect.objectContaining({ class_type: 'KSampler' }),
        // The empty built-in prompt takes the draft's, as a local run does.
        prompt: expect.objectContaining({
          inputs: expect.objectContaining({ text: 'workflow prompt from draft' }),
        }),
        model: expect.objectContaining({ inputs: { ckpt_name: 'flux1-dev.safetensors' } }),
      }),
      generationType: 'image',
    });
    expect(getStatusMock).toHaveBeenCalledWith('comfy-job-1');
    const state = useAppStore.getState();
    expect(state.workflowRecords[0].status).toBe('complete');
    expect(state.workflowRuntimeById['image-generation-baseline']?.activeJobId).toBeNull();
    expect(state.completedJobs.some((job) => job.id === 'comfy-job-1')).toBe(true);
    expect(state.centerView).toBe('viewer');
    expect(state.activeViewerItemId).toBe('asset-comfy-job-1::/outputs/comfy-job-1/output_001.png');
    expect(notifyMock).toHaveBeenCalledWith('generation_complete', expect.objectContaining({ title: 'Workflow Ready' }));
  });

  it('shows and records a ComfyUI run the backend refused', async () => {
    const user = userEvent.setup();
    const { runGraphMock } = installElectronMock([]);
    setBaselineCheckpoint('flux1-dev.safetensors');
    runGraphMock.mockResolvedValue({
      success: false,
      error: 'Running a workflow graph requires a connected ComfyUI server.',
    });

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Run on ComfyUI' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Running a workflow graph requires a connected ComfyUI server.',
      );
    });
    const state = useAppStore.getState();
    expect(state.workflowRecords[0].runHistory[0]).toMatchObject({
      status: 'failed',
      summary: 'Running a workflow graph requires a connected ComfyUI server.',
    });
    expect(state.workflowRecords[0].status).toBe('ready');
  });

  it('refuses Run on ComfyUI, without recording a run, until the Model Loader names a server checkpoint', async () => {
    const user = userEvent.setup();
    const { runGraphMock } = installElectronMock([]);

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Run on ComfyUI' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        "Choose a checkpoint in the Model Loader node: a ComfyUI run loads one of the server's checkpoints.",
      );
    });
    expect(runGraphMock).not.toHaveBeenCalled();
    expect(useAppStore.getState().workflowRecords[0].runHistory).toEqual([]);
  });

  it('Validate reports the hosted LoRA refusal that Run refuses, from the same check', async () => {
    const user = userEvent.setup();
    seedLoraChainOnBaseline();
    const { generateImageMock } = installElectronMock([], { imageGenerationProvider: 'openrouter' });

    render(<WorkflowWorkbench />);

    await user.click(screen.getByRole('button', { name: 'Validate' }));

    const workflowId = 'image-generation-baseline';
    await waitFor(() => {
      expect(useAppStore.getState().workflowRuntimeById[workflowId]?.issues).toContainEqual(
        expect.objectContaining({ severity: 'error', code: 'provider-config', message: OPENROUTER_LORA_UNSUPPORTED_MESSAGE }),
      );
    });
    expect(await screen.findByText(OPENROUTER_LORA_UNSUPPORTED_MESSAGE)).toBeInTheDocument();
    const validatedIssues = useAppStore.getState().workflowRuntimeById[workflowId]?.issues;

    // Run is gated on the same issues; calling the runner directly proves it
    // refuses exactly what Validate reported, no more and no less.
    await runWorkflowExecution({ workflowId, pollIntervalMs: 0 });

    expect(generateImageMock).not.toHaveBeenCalled();
    expect(useAppStore.getState().workflowRuntimeById[workflowId]?.issues).toEqual(validatedIssues);
  });
});

/** Splice an installed flux LoRA between the baseline checkpoint and sampler. */
function seedLoraChainOnBaseline() {
  useAppStore.setState({
    availableModels: [
      {
        id: 'flux-ink',
        name: 'Flux Ink',
        artifact_type: 'lora',
        capability: 'image',
        base_architecture: 'flux',
        source: 'local',
        repo_id: null,
        revision: null,
        aux_repo_id: null,
        size: '200 MB',
        status: 'ready',
        tier: 'verified',
        quality: 'balanced',
        runtime: 'local',
        hardware_class: 'creator',
        vram: '0 GB',
        description: '',
        license: null,
        gated: false,
        locations: ['C:/models/loras/flux-ink.safetensors'],
      },
    ] as unknown as ReturnType<typeof useAppStore.getState>['availableModels'],
  });
  const state = useAppStore.getState();
  const workflow = state.workflowRecords[0];
  const loraNode = state.addWorkflowNode(workflow.id, {
    classType: 'LoraLoader',
    label: 'LoRA Loader',
    position: { x: 200, y: 300 },
    inputs: {
      model: { kind: 'link', nodeId: 'model', output: 'MODEL' },
      lora_name: { kind: 'literal', value: 'flux-ink.safetensors' },
      strength_model: { kind: 'literal', value: 1 },
    },
  });
  if (!loraNode) throw new Error('failed to seed LoraLoader node');
  state.connectWorkflowNodes(workflow.id, {
    sourceNodeId: loraNode.id,
    sourceOutput: 'MODEL',
    targetNodeId: 'sampler',
    targetInput: 'model',
  });
}

function setBaselineCheckpoint(value: string) {
  const state = useAppStore.getState();
  const node = state.workflowRecords[0].graph.nodes.model;
  state.updateWorkflowNode('image-generation-baseline', 'model', {
    inputs: { ...node.inputs, ckpt_name: { kind: 'literal', value } },
  });
}

function installElectronMock(
  statuses: JobStatus[],
  { imageGenerationProvider = 'local' }: { imageGenerationProvider?: 'local' | 'openrouter' } = {},
) {
  const openRouter = imageGenerationProvider === 'openrouter';
  const fallbackStatus = statuses[statuses.length - 1];
  const generateImageMock = vi.fn().mockResolvedValue({ success: true, jobId: 'job-1' });
  const getStatusMock = vi.fn().mockImplementation(async () => {
    const nextStatus = statuses.shift() ?? fallbackStatus;
    if (!nextStatus) {
      throw new Error('No mocked workflow job status was provided.');
    }
    return nextStatus;
  });
  const notifyMock = vi.fn().mockResolvedValue({ success: true });
  const runGraphMock = vi
    .fn()
    .mockResolvedValue({ success: true, job_id: 'comfy-job-1', status: 'pending', message: '' });
  const listComfyCheckpointsMock = vi
    .fn()
    .mockResolvedValue({ success: true, connected: true, checkpoints: ['flux1-dev.safetensors'] });

  window.electron = {
    app: {
      getPath: vi.fn().mockResolvedValue('C:/Users/User/AppData/Roaming/VisionStudio'),
    },
    settings: {
      get: vi.fn().mockResolvedValue({
        theme: 'system',
        autoSave: true,
        defaultOutputPath: '',
        backendAutostart: true,
        notifyOnGenerationComplete: true,
        notifyOnGenerationFailed: true,
        notifyOnModelDownloads: true,
      }),
    },
    accounts: {
      list: vi.fn().mockResolvedValue({
        activeAccountId: 'account-primary',
        accounts: [
          {
            id: 'account-primary',
            name: 'Primary',
            createdAt: '2026-04-24T00:00:00.000Z',
            updatedAt: '2026-04-24T00:00:00.000Z',
            preferences: {
              promptEnhancementProvider: 'local',
              openRouterModel: '',
              imageGenerationProvider,
              openRouterImageModel: openRouter ? 'google/gemini-2.5-flash-image' : '',
              huggingFaceImageModel: '',
            },
            openRouter: {
              apiKeyStored: openRouter,
              keyLabel: openRouter ? 'Primary Key' : null,
              lastValidatedAt: null,
            },
          },
        ],
      }),
    },
    generation: {
      generateImage: generateImageMock,
      getStatus: getStatusMock,
      cancel: vi.fn().mockResolvedValue({ success: true }),
    },
    workflow: {
      runGraph: runGraphMock,
      listComfyCheckpoints: listComfyCheckpointsMock,
    },
    notifications: {
      notify: notifyMock,
    },
  } as unknown as ElectronAPI;

  return {
    generateImageMock,
    getStatusMock,
    notifyMock,
    runGraphMock,
  };
}
