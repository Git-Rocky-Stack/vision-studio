import { pruneFinishedJobs, type JobRetentionOptions } from './hostedJobRetention';
import { isTerminalJobStatus, type OpenRouterImageJobStatus } from './openRouterImageRouting';

/**
 * In-process store for hosted (OpenRouter / Hugging Face) jobs.
 *
 * The Python backend keeps its own job store; hosted jobs never reach it, so
 * the IPC layer answers get-status and cancel from this Map without a network
 * round-trip. Every mutation broadcasts `generation:progress` through the
 * injected `emit`, so tests observe events without a BrowserWindow.
 *
 * A finished job is final: once a job is completed, failed or cancelled,
 * `patch` leaves it unchanged. A runner that was still awaiting an account
 * key or a provider response when the user cancelled therefore cannot flip
 * the job back to processing or completed.
 *
 * `getStatus` strips the in-flight AbortController so the payload survives
 * structuredClone across the IPC boundary.
 */

export type HostedJob = {
  job_id: string;
  status: OpenRouterImageJobStatus;
  progress: number;
  created_at: string;
  completed_at?: string;
  error?: string;
  result?: object;
  params?: Record<string, unknown>;
  abortController?: AbortController;
};

export type HostedJobSnapshot<J extends HostedJob> = Omit<J, 'abortController'>;
export type HostedJobEmit = (channel: string, payload: unknown) => void;

export type HostedJobStore<J extends HostedJob> = {
  get(jobId: string): J | null;
  getStatus(jobId: string): HostedJobSnapshot<J> | null;
  set(job: J): J;
  /** Merge into a live job. A finished job is returned unchanged. */
  patch(jobId: string, patch: Partial<J>): J | null;
  /** Abort and mark cancelled; false when the job is unknown. */
  cancel(jobId: string): boolean;
  /** Jobs not yet completed, failed or cancelled (the quit guard counts them). */
  countActive(): number;
};

export type HostedJobStoreOptions = {
  emit: HostedJobEmit;
  /** Finished-job retention (default 24h); see hostedJobRetention.ts. */
  retention?: JobRetentionOptions;
};

function snapshot<J extends HostedJob>(job: J): HostedJobSnapshot<J> {
  const { abortController: _abortController, ...rest } = job;
  return rest;
}

export function createHostedJobStore<J extends HostedJob>({
  emit,
  retention,
}: HostedJobStoreOptions): HostedJobStore<J> {
  const jobs = new Map<string, J>();

  function emitProgress(job: J) {
    emit('generation:progress', {
      type: 'job_update',
      job_id: job.job_id,
      status: job.status,
      progress: job.progress,
    });
  }

  function patch(jobId: string, changes: Partial<J>): J | null {
    const current = jobs.get(jobId);
    if (!current) {
      return null;
    }
    if (isTerminalJobStatus(current.status)) {
      return current;
    }
    const nextJob: J = {
      ...current,
      ...changes,
      result: changes.result ? { ...current.result, ...changes.result } : current.result,
    };
    jobs.set(jobId, nextJob);
    emitProgress(nextJob);
    return nextJob;
  }

  return {
    get(jobId) {
      return jobs.get(jobId) ?? null;
    },
    getStatus(jobId) {
      const job = jobs.get(jobId);
      return job ? snapshot(job) : null;
    },
    set(job) {
      pruneFinishedJobs(jobs, retention);
      jobs.set(job.job_id, job);
      emitProgress(job);
      return job;
    },
    patch,
    countActive() {
      let active = 0;
      for (const job of jobs.values()) {
        if (!isTerminalJobStatus(job.status)) active += 1;
      }
      return active;
    },
    cancel(jobId) {
      const current = jobs.get(jobId);
      if (!current) {
        return false;
      }
      if (!isTerminalJobStatus(current.status)) {
        current.abortController?.abort();
        patch(jobId, {
          status: 'cancelled',
          completed_at: new Date().toISOString(),
          abortController: undefined,
        } as Partial<J>);
      }
      return true;
    },
  };
}
