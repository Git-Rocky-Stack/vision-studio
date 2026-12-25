import type { UserAccountSummary, UserAccountsSnapshot } from '@/types/electron';

export type HostedProvider = 'local' | 'openrouter' | 'huggingface';
/** A provider that runs off this device, on the user's own key. */
export type OffDeviceProvider = Exclude<HostedProvider, 'local'>;

export const PROVIDER_NAMES: Record<OffDeviceProvider, string> = {
  openrouter: 'OpenRouter',
  huggingface: 'HuggingFace',
};

export interface ProviderRouteState {
  activeAccount: UserAccountSummary | null;
  provider: HostedProvider;
  providerLabel: string;
  model: string;
  configured: boolean;
  supportsOffline: boolean;
  error: string | null;
}

export function getActiveUserAccount(snapshot?: UserAccountsSnapshot | null) {
  if (!snapshot) {
    return null;
  }

  const accounts = Array.isArray(snapshot.accounts) ? snapshot.accounts : [];

  return accounts.find((account) => account.id === snapshot.activeAccountId) ?? accounts[0] ?? null;
}

/**
 * A hosted still-image route (OpenRouter or HuggingFace) runs entirely off-device
 * and does NOT require the local backend. Consumers use this to decide whether a
 * backend-offline state blocks generation and whether to override the request
 * model with the account's hosted model. Local routes return false.
 */
export function isHostedStillImageRoute(route: ProviderRouteState): boolean {
  return route.provider !== 'local';
}

/**
 * A hosted video route (HuggingFace text-to-video) runs entirely off-device and
 * does NOT require the local backend. The timeline runner uses this to decide
 * whether a backend-offline state blocks video generation and whether to
 * override the request model with the account's hosted video model. Local
 * routes return false. OpenRouter has no video capability, so it never reaches
 * a hosted video route.
 */
export function isHostedVideoRoute(route: ProviderRouteState): boolean {
  return route.provider !== 'local';
}

export function resolveStillImageRoute(
  activeAccount: UserAccountSummary | null,
  /** A one-run choice (over-budget fallback) that wins over the account's saved route. */
  providerOverride: HostedProvider | null = null,
): ProviderRouteState {
  const provider = providerOverride ?? activeAccount?.preferences.imageGenerationProvider ?? 'local';

  if (provider === 'huggingface') {
    const huggingFaceModel = activeAccount?.preferences.huggingFaceImageModel.trim() ?? '';
    const tokenStored = Boolean(activeAccount?.huggingFace?.tokenStored);
    if (!tokenStored) {
      return {
        activeAccount,
        provider,
        providerLabel: 'HuggingFace Still Image Route',
        model: huggingFaceModel,
        configured: false,
        supportsOffline: true,
        error: 'HuggingFace is selected for still images, but no token is stored for the active account.',
      };
    }
    if (!huggingFaceModel) {
      return {
        activeAccount,
        provider,
        providerLabel: 'HuggingFace Still Image Route',
        model: huggingFaceModel,
        configured: false,
        supportsOffline: true,
        error: 'Select a HuggingFace image model for the active account before generating.',
      };
    }
    return {
      activeAccount,
      provider,
      providerLabel: 'HuggingFace Still Image Route',
      model: huggingFaceModel,
      configured: true,
      supportsOffline: true,
      error: null,
    };
  }

  const model = activeAccount?.preferences.openRouterImageModel.trim() ?? '';

  if (provider !== 'openrouter') {
    return {
      activeAccount,
      provider: 'local',
      providerLabel: 'Local Backend',
      model,
      configured: true,
      supportsOffline: false,
      error: null,
    };
  }

  if (!activeAccount?.openRouter.apiKeyStored) {
    return {
      activeAccount,
      provider,
      providerLabel: 'OpenRouter Still Image Route',
      model,
      configured: false,
      supportsOffline: false,
      error: 'OpenRouter is selected for still images, but no API key is stored for the active account.',
    };
  }

  if (!model) {
    return {
      activeAccount,
      provider,
      providerLabel: 'OpenRouter Still Image Route',
      model,
      configured: false,
      supportsOffline: false,
      error: 'Select an OpenRouter still-image model for the active account before generating.',
    };
  }

  return {
    activeAccount,
    provider,
    providerLabel: 'OpenRouter Still Image Route',
    model,
    configured: true,
    supportsOffline: true,
    error: null,
  };
}

/**
 * Resolve the video generation route for the active account. HuggingFace
 * text-to-video runs off-device (no local backend); every other selection
 * (local, or OpenRouter which has no video capability) resolves to the local
 * backend. Error strings match the main-process generate-video guard exactly so
 * the renderer preflight and the authoritative main guard agree.
 */
export function resolveVideoRoute(
  activeAccount: UserAccountSummary | null,
  /** A one-run choice that wins over the account's saved route. */
  providerOverride: HostedProvider | null = null,
): ProviderRouteState {
  const provider = providerOverride ?? activeAccount?.preferences.videoGenerationProvider ?? 'local';

  if (provider === 'huggingface') {
    const huggingFaceVideoModel = activeAccount?.preferences.huggingFaceVideoModel?.trim() ?? '';
    const tokenStored = Boolean(activeAccount?.huggingFace?.tokenStored);
    if (!tokenStored) {
      return {
        activeAccount,
        provider,
        providerLabel: 'HuggingFace Video Route',
        model: huggingFaceVideoModel,
        configured: false,
        supportsOffline: true,
        error: 'HuggingFace is selected for video, but no token is stored for the active account.',
      };
    }
    if (!huggingFaceVideoModel) {
      return {
        activeAccount,
        provider,
        providerLabel: 'HuggingFace Video Route',
        model: huggingFaceVideoModel,
        configured: false,
        supportsOffline: true,
        error: 'Select a HuggingFace video model for the active account before generating.',
      };
    }
    return {
      activeAccount,
      provider,
      providerLabel: 'HuggingFace Video Route',
      model: huggingFaceVideoModel,
      configured: true,
      supportsOffline: true,
      error: null,
    };
  }

  return {
    activeAccount,
    provider: 'local',
    providerLabel: 'Local Backend',
    model: '',
    configured: true,
    supportsOffline: false,
    error: null,
  };
}

export function resolvePromptEnhancementRoute(
  activeAccount: UserAccountSummary | null,
): ProviderRouteState {
  const provider = activeAccount?.preferences.promptEnhancementProvider ?? 'local';
  const model = activeAccount?.preferences.openRouterModel.trim() ?? '';

  if (provider === 'huggingface') {
    const huggingFaceModel = activeAccount?.preferences.huggingFaceModel?.trim() ?? '';
    const tokenStored = Boolean(activeAccount?.huggingFace?.tokenStored);
    return {
      activeAccount,
      provider,
      providerLabel: 'HuggingFace Prompt Route',
      model: huggingFaceModel,
      configured: tokenStored,
      supportsOffline: false,
      error: tokenStored
        ? null
        : 'HuggingFace is selected for prompt enhancement, but no token is stored for the active account.',
    };
  }

  if (provider !== 'openrouter') {
    return {
      activeAccount,
      provider: 'local',
      providerLabel: 'Local Prompt Tools',
      model,
      configured: true,
      supportsOffline: false,
      error: null,
    };
  }

  if (!activeAccount?.openRouter.apiKeyStored) {
    return {
      activeAccount,
      provider,
      providerLabel: 'OpenRouter Prompt Route',
      model,
      configured: false,
      supportsOffline: false,
      error: 'OpenRouter is selected for prompt enhancement, but no API key is stored for the active account.',
    };
  }

  return {
    activeAccount,
    provider,
    providerLabel: 'OpenRouter Prompt Route',
    model,
    configured: true,
    supportsOffline: false,
    error: null,
  };
}
