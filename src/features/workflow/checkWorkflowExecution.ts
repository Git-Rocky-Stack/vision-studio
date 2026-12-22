import type { AppState } from '@/store/appStore.types';
import {
  isHostedStillImageRoute,
  type ProviderRouteState,
} from '@/features/accounts/providerRouting';
import type {
  WorkflowExecutionContext,
  WorkflowExecutionIssue,
  WorkflowExecutionSummary,
  WorkflowGenerationRequest,
  WorkflowRecord,
} from '@/types/workflow';
import {
  OPENROUTER_LORA_UNSUPPORTED_MESSAGE,
  resolveHuggingFaceLoraAdapter,
} from '../../../shared/hostedLoraRouting';
import { resolveWorkflowGenerationRequest } from './resolveWorkflowGenerationRequest';
import { validateWorkflowExecution } from './validateWorkflowExecution';
import { resolveLocalSamplerSettings } from './workflowSamplers';

export interface WorkflowExecutionRoute {
  stillImageRoute: ProviderRouteState;
  backendConnected: boolean;
}

export interface WorkflowExecutionCheck {
  issues: WorkflowExecutionIssue[];
  summary: WorkflowExecutionSummary | null;
  /** The request a run submits; null whenever an error issue blocks the run. */
  request: WorkflowGenerationRequest | null;
}

/** The scene, draft and installed library a workflow run reads from the store. */
export function buildWorkflowExecutionContext(state: AppState): WorkflowExecutionContext {
  const activeProject = state.projects.find((project) => project.id === state.activeProjectId);
  const activeScene = activeProject?.scenes.find((scene) => scene.id === state.activeSceneId);

  return {
    activeScenePrompt: activeScene?.prompt ?? null,
    activeSceneNegativePrompt: activeScene?.negativePrompt ?? null,
    generationDraft: state.generationDraft,
    availableModels: state.availableModels,
  };
}

/**
 * The one pre-run check. Validate shows its issues and Run refuses on them, so
 * Validate reports every problem Run would refuse: graph structure, request
 * resolution, the local sampler mapping and denoise for local routes, the
 * backend for local routes, the hosted route's configuration and the hosted
 * LoRA contract (#42).
 */
export function checkWorkflowExecution(
  workflow: WorkflowRecord,
  context: WorkflowExecutionContext,
  route: WorkflowExecutionRoute,
): WorkflowExecutionCheck {
  const hostedRoute = isHostedStillImageRoute(route.stillImageRoute);
  // A configured hosted route supplies its own model, so a graph with no
  // checkpoint still runs there.
  const hostedModel =
    hostedRoute && !route.stillImageRoute.error && route.stillImageRoute.model
      ? route.stillImageRoute.model
      : undefined;
  const options = { fallbackModel: hostedModel };
  const validation = validateWorkflowExecution(workflow, context, options);
  const resolution = resolveWorkflowGenerationRequest(workflow, context, options);
  const sampled = hostedRoute
    ? { issues: validation.issues, request: resolution.request, summary: validation.summary }
    : applyLocalSampler(workflow, context, validation.issues, resolution.request, validation.summary);
  const routed = applyWorkflowExecutionRoute({
    issues: sampled.issues,
    request: sampled.request,
    summary: sampled.summary,
    stillImageRoute: route.stillImageRoute,
    backendConnected: route.backendConnected,
    availableModels: context.availableModels,
  });
  const blocked =
    routed.issues.some((issue) => issue.severity === 'error') || !routed.summary || !routed.request;

  return {
    issues: routed.issues,
    summary: routed.summary,
    request: blocked ? null : routed.request,
  };
}

/**
 * Local runs: the graph's KSampler sampler pair becomes the request scheduler
 * (the local engine's name for it), and a pair with no local equivalent or a
 * denoise other than 1 is an error. Hosted routes are prompt-only and skip this.
 */
function applyLocalSampler(
  workflow: WorkflowRecord,
  context: WorkflowExecutionContext,
  issues: WorkflowExecutionIssue[],
  request: WorkflowGenerationRequest | null,
  summary: WorkflowExecutionSummary | null,
) {
  const sampler = resolveLocalSamplerSettings(workflow, context);
  let nextIssues = issues;
  for (const issue of sampler.issues) nextIssues = appendWorkflowIssue(nextIssues, issue);
  if (!sampler.scheduler) {
    return { issues: nextIssues, request, summary };
  }
  return {
    issues: nextIssues,
    request: request ? { ...request, scheduler: sampler.scheduler } : null,
    summary: summary ? { ...summary, scheduler: sampler.scheduler } : null,
  };
}

function applyWorkflowExecutionRoute({
  issues,
  request,
  summary,
  stillImageRoute,
  backendConnected,
  availableModels,
}: {
  issues: WorkflowExecutionIssue[];
  request: WorkflowGenerationRequest | null;
  summary: WorkflowExecutionSummary | null;
  stillImageRoute: ProviderRouteState;
  backendConnected: boolean;
  availableModels: WorkflowExecutionContext['availableModels'];
}) {
  let nextIssues = [...issues];
  let nextRequest = request;
  let nextSummary = summary;

  // Only local routes need the backend. Hosted routes (OpenRouter, HuggingFace)
  // run off-device, so a backend-offline state must not block them.
  const hostedRoute = isHostedStillImageRoute(stillImageRoute);

  if (!backendConnected && !hostedRoute) {
    nextIssues = appendWorkflowIssue(nextIssues, {
      severity: 'error',
      code: 'backend-unavailable',
      message: 'The AI backend is not running.',
    });
  }

  if (hostedRoute) {
    if (nextRequest?.loras?.length) {
      if (stillImageRoute.provider === 'openrouter') {
        // #42: OpenRouter's documented image API has no adapter key - the
        // LoRA decline is permanent (M6 gate).
        nextIssues = appendWorkflowIssue(nextIssues, {
          severity: 'error',
          code: 'provider-config',
          message: OPENROUTER_LORA_UNSUPPORTED_MESSAGE,
        });
      } else {
        // #42: HuggingFace runs the narrow adapter-by-model-id slice -
        // exactly one flux Hub-hosted LoRA at strength 1.0 - and everything
        // else declines with the specific unmet condition.
        const decision = resolveHuggingFaceLoraAdapter(nextRequest.loras, availableModels);
        if (decision.ok) {
          nextRequest = {
            ...nextRequest,
            __huggingFaceLoraAdapter: decision.adapterRepoId,
          };
        } else {
          nextIssues = appendWorkflowIssue(nextIssues, {
            severity: 'error',
            code: 'provider-config',
            message: decision.reason,
          });
        }
      }
    }
    if (stillImageRoute.error) {
      // Misconfigured hosted route: surface the config error instead of
      // letting an unresolved/local model id reach the hosted dispatcher.
      nextIssues = appendWorkflowIssue(nextIssues, {
        severity: 'error',
        code: 'provider-config',
        message: stillImageRoute.error,
      });
    } else if (stillImageRoute.model) {
      // Override the request model with the account's hosted model so the main
      // handler does not forward a local checkpoint id into the hosted route.
      if (nextRequest) {
        nextRequest = {
          ...nextRequest,
          model: stillImageRoute.model,
        };
      }
      if (nextSummary) {
        nextSummary = {
          ...nextSummary,
          model: stillImageRoute.model,
        };
      }
    }
  }

  return {
    issues: nextIssues,
    request: nextRequest,
    summary: nextSummary,
  };
}

function appendWorkflowIssue(issues: WorkflowExecutionIssue[], issue: WorkflowExecutionIssue) {
  const exists = issues.some(
    (entry) =>
      entry.code === issue.code &&
      entry.message === issue.message &&
      entry.nodeId === issue.nodeId,
  );
  return exists ? issues : [...issues, issue];
}
