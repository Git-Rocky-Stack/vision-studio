import type {
  WorkflowExecutionContext,
  WorkflowExecutionIssue,
  WorkflowExecutionValidationResult,
  WorkflowGraphNode,
  WorkflowRecord,
} from '@/types/workflow';
import { validateWorkflowGraphForComfyExport } from './comfyExport';
import { LOCAL_EXECUTABLE_NODES } from './nodeDefaults';
import {
  resolveWorkflowGenerationRequest,
  type WorkflowResolveOptions,
} from './resolveWorkflowGenerationRequest';
import { findLinkTypeIssues } from './workflowConnections';

export function validateWorkflowExecution(
  workflow: WorkflowRecord,
  context: WorkflowExecutionContext,
  options: WorkflowResolveOptions = {}
): WorkflowExecutionValidationResult {
  const issues: WorkflowExecutionIssue[] = [];

  try {
    validateWorkflowGraphForComfyExport(workflow.graph);
  } catch (error) {
    issues.push({
      severity: 'error',
      code: 'invalid-graph',
      message: error instanceof Error ? error.message : 'Workflow graph is invalid.',
    });
  }

  for (const node of Object.values(workflow.graph.nodes)) {
    if (!LOCAL_EXECUTABLE_NODES.has(node.classType)) {
      issues.push({
        severity: 'error',
        code: 'unsupported-node',
        message: `${node.classType} is not supported by workflow execution yet.`,
        nodeId: node.id,
      });
    }
  }

  // Typed wiring: a CLIP into a VAE input (or a link to an output the source
  // node lacks) cannot run anywhere, so it is an error for every route.
  issues.push(...findLinkTypeIssues(workflow.graph));

  const samplerNodes = Object.values(workflow.graph.nodes).filter(
    (node) => node.classType === 'KSampler'
  );

  if (samplerNodes.length === 0) {
    issues.push({
      severity: 'error',
      code: 'missing-sampler',
      message: 'Workflow execution requires one KSampler node.',
    });
  }

  if (samplerNodes.length > 1) {
    issues.push({
      severity: 'error',
      code: 'multiple-samplers',
      message: 'Workflow execution supports exactly one KSampler node in this milestone.',
    });
  }

  const samplerNode = samplerNodes[0];
  if (samplerNode) {
    if (!hasConnectedInput(samplerNode, 'positive')) {
      issues.push({
        severity: 'error',
        code: 'missing-prompt',
        message: 'Sampler positive input must be connected to a prompt encoder.',
        nodeId: samplerNode.id,
      });
    }

    if (!hasConnectedInput(samplerNode, 'model')) {
      issues.push({
        severity: 'error',
        code: 'missing-model',
        message: 'Sampler model input must be connected to a checkpoint loader.',
        nodeId: samplerNode.id,
      });
    }
  }

  const resolution = resolveWorkflowGenerationRequest(workflow, context, options);
  issues.push(...resolution.issues);

  return {
    issues: dedupeIssues(issues),
    summary: resolution.issues.some((issue) => issue.severity === 'error')
      ? null
      : resolution.summary,
  };
}

function hasConnectedInput(node: WorkflowGraphNode, inputName: string) {
  const input = node.inputs[inputName];
  return input?.kind === 'link' && Boolean(input.nodeId);
}

function dedupeIssues(issues: WorkflowExecutionIssue[]) {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.code}:${issue.nodeId ?? ''}:${issue.message}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
