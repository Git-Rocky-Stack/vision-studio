import { createHostedJobStore, type HostedJob, type HostedJobStore, type HostedJobStoreOptions } from './hostedJobStore';

/** Hugging Face still-image jobs (M6); the store itself is the shared hosted job store. */

export type HuggingFaceImageJob = HostedJob & {
  type: 'image';
  result?: {
    images?: string[];
    seed?: number;
    provider?: 'huggingface';
    model?: string | null;
  };
};

export type HuggingFaceImageJobStore = HostedJobStore<HuggingFaceImageJob>;

export function createHuggingFaceImageJobStore(options: HostedJobStoreOptions): HuggingFaceImageJobStore {
  return createHostedJobStore<HuggingFaceImageJob>(options);
}
