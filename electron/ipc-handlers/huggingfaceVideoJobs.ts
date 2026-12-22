import { createHostedJobStore, type HostedJob, type HostedJobStore, type HostedJobStoreOptions } from './hostedJobStore';

/**
 * Hugging Face text-to-video jobs (M6 PR2); the store itself is the shared
 * hosted job store. The result carries one video path under `result.video`,
 * matching JobStatus.
 */

export type HuggingFaceVideoJob = HostedJob & {
  type: 'video';
  result?: {
    video?: string;
    seed?: number;
    provider?: 'huggingface';
    model?: string | null;
  };
};

export type HuggingFaceVideoJobStore = HostedJobStore<HuggingFaceVideoJob>;

export function createHuggingFaceVideoJobStore(options: HostedJobStoreOptions): HuggingFaceVideoJobStore {
  return createHostedJobStore<HuggingFaceVideoJob>(options);
}
