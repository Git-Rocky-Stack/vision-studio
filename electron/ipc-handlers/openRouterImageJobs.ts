import { createHostedJobStore, type HostedJob, type HostedJobStore, type HostedJobStoreOptions } from './hostedJobStore';

/** OpenRouter still-image jobs; the store itself is the shared hosted job store. */

export type OpenRouterImageJob = HostedJob & {
  type: 'image';
  result?: {
    images?: string[];
    seed?: number;
    provider?: 'openrouter';
    provider_response_id?: string | null;
    provider_message?: string;
    model?: string | null;
    usage?: unknown;
  };
};

export type OpenRouterImageJobStore = HostedJobStore<OpenRouterImageJob>;

export function createOpenRouterImageJobStore(options: HostedJobStoreOptions): OpenRouterImageJobStore {
  return createHostedJobStore<OpenRouterImageJob>(options);
}
