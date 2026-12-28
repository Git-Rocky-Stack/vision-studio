import { useAppStore } from '@/store/appStore';
import type { AppState, GenerationJob } from '@/store/appStore.types';
import { reportActionError } from '@/features/notices';
import { createJobWatcher, type JobCancelResult, type JobOrigin } from './jobWatcher';

/**
 * The renderer's single job watcher, bound to the app store and the desktop
 * bridge. Panels submit through it and read the job back from the store.
 */
export const appJobWatcher = createJobWatcher({
  store: useAppStore,
  electron: () => (typeof window === 'undefined' ? null : (window as Partial<Window>).electron ?? null),
});

/** Cancels a job from any runner, and says so when it could not be cancelled. */
export async function cancelRunningJob(jobId: string): Promise<JobCancelResult> {
  const result = await appJobWatcher.cancel(jobId);
  if (!result.success) reportActionError(`Could not cancel: ${result.error}`);
  return result;
}

/** A job by id, wherever it currently lives (running or finished). */
export function selectJobById(state: AppState, jobId: string | null): GenerationJob | null {
  if (!jobId) return null;
  return (
    state.activeJobs.find((job) => job.id === jobId) ??
    state.completedJobs.find((job) => job.id === jobId) ??
    null
  );
}

const isRunning = (job: GenerationJob) => job.status === 'pending' || job.status === 'processing';

/** Generate's own runs, and the clips it makes through the timeline runner. */
function isSubmittedBy(job: GenerationJob, origin: JobOrigin): boolean {
  if (job.params.origin === origin) return true;
  return origin === 'generate' && job.params.source === 'timeline' && job.params.timelineOperation === 'generate';
}

/** The running job of one timeline clip, whichever action started it. */
export function selectRunningClipJobId(state: AppState, clipId: string | null | undefined): string | null {
  if (!clipId) return null;
  return (
    state.activeJobs.find(
      (job) => job.params.source === 'timeline' && job.params.timelineClipId === clipId && isRunning(job),
    )?.id ?? null
  );
}

/**
 * The newest still-running job a panel submitted, so a panel that remounts
 * (navigation away and back) picks its in-flight run up again.
 */
export function selectLatestRunningJob(state: AppState, origin: JobOrigin): GenerationJob | null {
  for (let index = state.activeJobs.length - 1; index >= 0; index -= 1) {
    const job = state.activeJobs[index];
    if (isSubmittedBy(job, origin) && isRunning(job)) {
      return job;
    }
  }
  return null;
}

/** Subscribes to one job record; null until the id is known. */
export function useTrackedJob(jobId: string | null): GenerationJob | null {
  return useAppStore((state) => selectJobById(state, jobId));
}
