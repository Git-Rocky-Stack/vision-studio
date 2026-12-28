import type { StoreApi, UseBoundStore } from 'zustand';

import type { AppState } from '@/store/appStore.types';
import { viewerItemIdForAsset } from '@/features/assets/assetRecords';
import { useAppStore } from '@/store/appStore';
import type { JobStatus, GenerationParams, UserAccountsSnapshot } from '@/types/electron';
import type { WorkflowExecutionSummary } from '@/types/workflow';
import type { ComfyCheckpointsResult, RunGraphResult } from '../../../shared/ipcTypes';
import {
  getActiveUserAccount,
  isHostedStillImageRoute,
  resolveStillImageRoute,
} from '@/features/accounts/providerRouting';
import { toAccelerationRequestPayload } from '@/features/generation/accelerationRequest';
import { collectRunNotices } from '@/features/generation/runNotices';
import { buildWorkflowExecutionContext, checkWorkflowExecution } from './checkWorkflowExecution';
import type { ComfyPrompt } from './comfyExport';
import { COMFY_NOT_CONNECTED_MESSAGE, prepareComfyRunPrompt } from './comfyRun';
import { DEFAULT_POLL_INTERVAL_MS, delay as delayWithAbort, watchJob } from '@/features/jobs/watchJob';

type WorkflowStore = UseBoundStore<StoreApi<AppState>>;

/**
 * The run follows its job until the backend reports a terminal status (#J1);
 * it ends early only when the backend stops answering (error budget) or the
 * job stops reporting progress for the watch's stall window.
 */
export const WORKFLOW_JOB_LOST_MESSAGE =
  'Lost connection to the AI backend while the workflow job was running. Please retry.';
export const WORKFLOW_JOB_STALLED_MESSAGE =
  'The workflow job stopped reporting progress and was given up on. Please retry.';

interface WorkflowExecutionElectronApi {
  app: {
    getPath: (name: 'userData') => Promise<string>;
  };
  settings: {
    get: () => Promise<{
      defaultOutputPath: string;
    }>;
  };
  accounts: {
    list: () => Promise<UserAccountsSnapshot>;
  };
  generation: {
    generateImage: (params: GenerationParams) => Promise<{ success: boolean; jobId?: string; error?: string }>;
    getStatus: (jobId: string) => Promise<JobStatus>;
    cancel: (jobId: string) => Promise<{ success: boolean; error?: string }>;
  };
  notifications: {
    notify: (
      type: 'generation_complete' | 'generation_failed',
      payload: { title: string; body: string }
    ) => Promise<{ success: boolean; skipped?: boolean }>;
  };
}

interface RunWorkflowExecutionOptions {
  workflowId: string;
  electron?: WorkflowExecutionElectronApi;
  store?: WorkflowStore;
  pollIntervalMs?: number;
  /**
   * Optional AbortSignal. When fired, polling stops promptly and the run is
   * recorded as a failure with a cancellation message. Pre-aborted signals
   * bail before any HTTP submission.
   */
  signal?: AbortSignal;
}

export async function runWorkflowExecution({
  workflowId,
  electron = window.electron,
  store = useAppStore,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  signal,
}: RunWorkflowExecutionOptions) {
  const state = store.getState();
  const workflow = state.workflowRecords.find((entry) => entry.id === workflowId);
  if (!workflow) {
    return;
  }

  // Pre-aborted signal: skip everything and record the cancellation so the
  // workflow runtime reflects the user's intent immediately.
  if (signal?.aborted) {
    state.setWorkflowRuntimeState(workflowId, {
      activeJobId: null,
      lastFailureMessage: 'Workflow execution was cancelled.',
    });
    return;
  }

  const accountSnapshot = await electron.accounts.list().catch(() => null);
  const stillImageRoute = resolveStillImageRoute(getActiveUserAccount(accountSnapshot));

  const context = buildWorkflowExecutionContext(state);
  // The same check Validate runs, so Run never refuses something Validate passed.
  const check = checkWorkflowExecution(workflow, context, {
    stillImageRoute,
    backendConnected: state.systemInfo.backendConnected,
  });

  state.setWorkflowRuntimeState(workflowId, {
    issues: check.issues,
    lastResolvedRequest: check.summary,
    lastFailureMessage: null,
  });

  if (!check.request) {
    state.setWorkflowStatus(workflowId, 'ready');
    return;
  }
  // The scheduler (local routes) is the graph's sampler pair, mapped in the
  // shared check; hosted routes are prompt-only and carry none.
  const request = isHostedStillImageRoute(stillImageRoute)
    ? check.request
    : { ...check.request, acceleration_settings: toAccelerationRequestPayload(state.accelerationSettings) };
  const summary = check.summary;

  await followWorkflowRun({
    workflowId,
    electron,
    store,
    pollIntervalMs,
    signal,
    queuedSummary: 'Queued workflow run.',
    completionBody: summary?.prompt.slice(0, 120) || 'Workflow completed successfully.',
    lastResolvedRequest: summary,
    submit: async () => {
      const submitResult = await electron.generation.generateImage(request);
      if (!submitResult.success || !submitResult.jobId) {
        throw new Error(submitResult.error || 'Workflow execution failed to start.');
      }
      return { jobId: submitResult.jobId, params: request };
    },
  });
}

interface RunWorkflowOnComfyOptions extends Omit<RunWorkflowExecutionOptions, 'electron'> {
  electron?: WorkflowExecutionElectronApi & {
    workflow: {
      runGraph: (params: { graph: ComfyPrompt; generationType: 'image' }) => Promise<RunGraphResult>;
      listComfyCheckpoints: () => Promise<ComfyCheckpointsResult>;
    };
  };
}

/**
 * Run the workflow's graph on the connected ComfyUI server. Before anything is
 * queued, the server's checkpoint list is read and the prompt is prepared
 * (prepareComfyRunPrompt): every Model Loader must name one of the server's
 * checkpoints, and empty prompt texts take the scene, then the draft, as a
 * local run does. A refusal is shown without recording a run. The backend
 * answers with a job id on the same job manager as a local run, so the run is
 * followed, recorded in the run history and opened in Viewer exactly like a
 * local run (runWorkflowExecution).
 */
export async function runWorkflowOnComfy({
  workflowId,
  electron = window.electron,
  store = useAppStore,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  signal,
}: RunWorkflowOnComfyOptions) {
  const state = store.getState();
  const workflow = state.workflowRecords.find((entry) => entry.id === workflowId);
  if (!workflow) {
    return;
  }
  if (signal?.aborted) {
    state.setWorkflowRuntimeState(workflowId, {
      activeJobId: null,
      lastFailureMessage: 'Workflow execution was cancelled.',
    });
    return;
  }

  const refuse = (message: string) => state.setWorkflowRuntimeState(workflowId, { lastFailureMessage: message });

  let checkpoints: ComfyCheckpointsResult;
  try {
    checkpoints = await electron.workflow.listComfyCheckpoints();
  } catch (error) {
    refuse(error instanceof Error ? error.message : 'Could not read the ComfyUI checkpoint list.');
    return;
  }
  if (!checkpoints.success) {
    refuse(checkpoints.error || 'Could not read the ComfyUI checkpoint list.');
    return;
  }
  if (!checkpoints.connected) {
    refuse(COMFY_NOT_CONNECTED_MESSAGE);
    return;
  }

  const prepared = prepareComfyRunPrompt(
    workflow,
    buildWorkflowExecutionContext(store.getState()),
    checkpoints.checkpoints,
  );
  if (!prepared.ok) {
    refuse(prepared.message);
    return;
  }
  const graph = prepared.prompt;

  await followWorkflowRun({
    workflowId,
    electron,
    store,
    pollIntervalMs,
    signal,
    queuedSummary: 'Queued ComfyUI run.',
    completionBody: 'The ComfyUI run finished.',
    submit: async () => {
      const submitResult = await electron.workflow.runGraph({ graph, generationType: 'image' });
      if (!submitResult.success) {
        throw new Error(submitResult.error || 'ComfyUI did not accept the graph.');
      }
      return { jobId: submitResult.job_id, params: { engine: 'comfyui' } };
    },
  });
}

/**
 * Submit one workflow job and follow it to the end: the run is queued in the
 * run history, its job is watched, and a finished run lands its output in the
 * asset library and Viewer. Every failure is recorded on the run and shown.
 */
async function followWorkflowRun({
  workflowId,
  electron,
  store,
  pollIntervalMs,
  signal,
  queuedSummary,
  completionBody,
  lastResolvedRequest,
  submit,
}: {
  workflowId: string;
  electron: WorkflowExecutionElectronApi;
  store: WorkflowStore;
  pollIntervalMs: number;
  signal?: AbortSignal;
  queuedSummary: string;
  completionBody: string;
  lastResolvedRequest?: WorkflowExecutionSummary | null;
  submit: () => Promise<{ jobId: string; params: object }>;
}) {
  const state = store.getState();
  const runId = `run-${crypto.randomUUID()}`;
  state.setWorkflowStatus(workflowId, 'running');
  state.setWorkflowRuntimeState(workflowId, {
    activeJobId: null,
    lastRunId: runId,
    lastFailureMessage: null,
    lastResolvedRequest,
  });
  state.recordWorkflowRun(workflowId, {
    id: runId,
    status: 'queued',
    summary: queuedSummary,
  });

  try {
    const appSettings = await electron.settings.get();
    const userDataPath = await electron.app.getPath('userData');
    const outputRoot = resolveOutputRoot(appSettings.defaultOutputPath, userDataPath);

    const { jobId, params: jobParams } = await submit();
    state.addJob({
      id: jobId,
      type: 'image',
      status: 'pending',
      progress: 0,
      params: {
        ...jobParams,
        output_root: outputRoot,
        workflowId,
        source: 'workflow',
      },
      createdAt: new Date(),
    });
    state.setWorkflowRuntimeState(workflowId, { activeJobId: jobId });

    // The shared job watch (#J1): push first, polling as the fallback, a
    // status error budget and a stall guard instead of a wall-clock ceiling.
    const watch = await watchJob({
      jobId,
      getStatus: (id) => electron.generation.getStatus(id),
      signal,
      pollIntervalMs,
      onUpdate: (update) => {
        state.updateJob(jobId, { status: update.status, progress: update.progress });
      },
    });

    if (watch.kind === 'aborted') {
      throw new Error('Workflow execution was cancelled.');
    }
    if (watch.kind === 'lost') {
      throw new Error(WORKFLOW_JOB_LOST_MESSAGE);
    }
    if (watch.kind === 'stalled') {
      throw new Error(WORKFLOW_JOB_STALLED_MESSAGE);
    }
    const finalStatus: JobStatus = watch.status;

    if (finalStatus.status === 'completed') {
      const completedAt = finalStatus.completed_at ? new Date(finalStatus.completed_at) : new Date();

      state.updateJob(jobId, {
        status: 'completed',
        progress: finalStatus.progress ?? 100,
        result: finalStatus.result,
        error: finalStatus.error,
        completedAt,
      });

      const job = store.getState().completedJobs.find((entry) => entry.id === jobId);
      const params = {
        ...(job?.params ?? {}),
        output_root: outputRoot,
      };

      state.syncAssetsFromJobStatus({
        ...finalStatus,
        params,
      });

      const outputAssetId = getOutputAssetId(finalStatus);
      if (outputAssetId) {
        state.setActiveViewerItemId(viewerItemIdForAsset(outputAssetId));
        state.setCenterView('viewer');
      }

      // Swallow notify errors so a failing toast layer cannot turn a
      // successful run into a thrown rejection at the end of the function.
      await electron.notifications
        .notify('generation_complete', {
          title: 'Workflow Ready',
          body: completionBody,
        })
        .catch(() => undefined);

      state.recordWorkflowRun(workflowId, {
        id: runId,
        status: 'complete',
        summary: buildCompletionSummary(finalStatus, store.getState().availableModels),
        ...(outputAssetId ? { outputAssetId } : {}),
      });
      state.setWorkflowStatus(workflowId, 'complete');
      state.setWorkflowRuntimeState(workflowId, {
        activeJobId: null,
        lastFailureMessage: null,
      });
      return;
    }

    if (finalStatus.status === 'cancelled') {
      state.updateJob(jobId, {
        status: 'cancelled',
        completedAt: finalStatus.completed_at ? new Date(finalStatus.completed_at) : new Date(),
      });
      state.recordWorkflowRun(workflowId, { id: runId, status: 'failed', summary: 'Cancelled.' });
      state.setWorkflowStatus(workflowId, 'ready');
      state.setWorkflowRuntimeState(workflowId, { activeJobId: null, lastFailureMessage: null });
      return;
    }
    throw new Error(finalStatus.error || 'Workflow generation failed.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Workflow execution failed.';
    const activeJobId = store.getState().workflowRuntimeById[workflowId]?.activeJobId;
    if (activeJobId) {
      // Tell the backend to stop work when the renderer aborted mid-poll;
      // otherwise the job keeps running and consumes GPU until it completes
      // on its own. Swallow cancel errors so the original failure surfaces.
      if (signal?.aborted) {
        await electron.generation.cancel(activeJobId).catch(() => undefined);
      }
      state.updateJob(activeJobId, {
        status: 'failed',
        error: message,
        completedAt: new Date(),
      });
    }
    state.recordWorkflowRun(workflowId, {
      id: runId,
      status: 'failed',
      summary: message,
    });
    state.setWorkflowStatus(workflowId, 'ready');
    state.setWorkflowRuntimeState(workflowId, {
      activeJobId: null,
      lastFailureMessage: message,
    });

    // Swallow notify errors so a failing toast layer cannot replace the
    // real failureMessage on its way out of this function.
    await electron.notifications
      .notify('generation_failed', {
        title: 'Workflow Failed',
        body: message,
      })
      .catch(() => undefined);
  }
}

export function resolveOutputRoot(defaultOutputPath: string, userDataPath: string) {
  return (defaultOutputPath || `${userDataPath.replace(/\\/g, '/')}/outputs`).replace(/\\/g, '/');
}

export function getOutputAssetId(status: JobStatus) {
  const outputPath =
    status.type === 'video' ? status.result?.video : status.result?.images?.[0];

  return outputPath ? `${status.job_id}::${outputPath}` : null;
}

/** What a finished run made, then anything it had to leave out. */
export function buildCompletionSummary(
  status: JobStatus,
  models: ReadonlyArray<{ id: string; name: string }> = [],
) {
  const notices = collectRunNotices(status.result, models);
  const outcome = describeOutput(status);
  return notices.length > 0 ? [`${outcome}.`, ...notices].join(' ') : outcome;
}

function describeOutput(status: JobStatus) {
  const imageCount = status.result?.images?.length ?? 0;
  if (imageCount > 0) {
    return `Generated ${imageCount} image${imageCount === 1 ? '' : 's'}`;
  }

  if (status.result?.video) {
    return 'Generated 1 video';
  }

  return 'Workflow completed successfully.';
}

/** Abort-aware delay; kept here for the modules that import it from this file. */
export const delay = delayWithAbort;
