import type { WorkflowExecutionIssue, WorkflowGraph, WorkflowGraphEdge } from '@/types/workflow';
import { NODE_REGISTRY } from './nodeDefaults';
import { NODE_INPUT_SLOTS, NODE_OUTPUT_SLOTS, inputSlotType } from './nodeSlots';

/**
 * Typed wiring for the graph editor. Every link input of a first-class node
 * takes one ComfyUI type (NODE_INPUT_SLOTS) and every output is named by its
 * type (NODE_OUTPUT_SLOTS), so a link is valid when the source output's type is
 * the type the target input takes, the two ends differ, and the link would not
 * make a loop.
 */

export type WorkflowConnection = Omit<WorkflowGraphEdge, 'id'>;

export type WorkflowConnectionCheck = { ok: true } | { ok: false; message: string };

export type WorkflowConnectionPlan = { ok: true; edge: WorkflowConnection } | { ok: false; message: string };

export interface WorkflowLinkSource {
  /** Stable select value for this source. */
  value: string;
  nodeId: string;
  output: string;
  label: string;
}

/**
 * The name each node is shown by. Nodes that share a label are numbered in
 * graph order ("Prompt Encode", "Prompt Encode 2") so every option and message
 * names one node.
 */
export function workflowNodeNames(graph: WorkflowGraph): Record<string, string> {
  const taken = new Set(Object.values(graph.nodes).map((node) => baseLabel(node.label, node.classType)));
  const seen = new Set<string>();
  const names: Record<string, string> = {};
  for (const [id, node] of Object.entries(graph.nodes)) {
    const label = baseLabel(node.label, node.classType);
    if (!seen.has(label)) {
      seen.add(label);
      names[id] = label;
      continue;
    }
    let index = 2;
    while (taken.has(`${label} ${index}`) || seen.has(`${label} ${index}`)) index += 1;
    const numbered = `${label} ${index}`;
    seen.add(numbered);
    names[id] = numbered;
  }
  return names;
}

/** A label for an added node that no node in the graph already uses. */
export function uniqueNodeLabel(graph: WorkflowGraph, label: string): string {
  const taken = new Set(Object.values(graph.nodes).map((node) => node.label));
  if (!taken.has(label)) return label;
  let index = 2;
  while (taken.has(`${label} ${index}`)) index += 1;
  return `${label} ${index}`;
}

export function linkSourceValue(nodeId: string, output: string): string {
  return JSON.stringify([nodeId, output]);
}

export function parseLinkSourceValue(value: string): { nodeId: string; output: string } | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string'
    ) {
      return { nodeId: parsed[0], output: parsed[1] };
    }
  } catch {
    // Not a link source value.
  }
  return null;
}

/** The outputs a node offers, in ComfyUI slot order; empty for a terminal or unknown node. */
export function nodeOutputs(graph: WorkflowGraph, nodeId: string): string[] {
  const node = graph.nodes[nodeId];
  return node ? (NODE_OUTPUT_SLOTS[node.classType] ?? []) : [];
}

/** The link-typed inputs a node takes, in ComfyUI order; empty for an unknown node. */
export function nodeLinkInputs(graph: WorkflowGraph, nodeId: string): Array<{ input: string; type: string }> {
  const node = graph.nodes[nodeId];
  const inputs = node ? NODE_INPUT_SLOTS[node.classType] : undefined;
  return inputs ? Object.entries(inputs).map(([input, type]) => ({ input, type })) : [];
}

export function checkWorkflowConnection(graph: WorkflowGraph, edge: WorkflowConnection): WorkflowConnectionCheck {
  const names = workflowNodeNames(graph);
  const source = graph.nodes[edge.sourceNodeId];
  const target = graph.nodes[edge.targetNodeId];
  if (!source || !target) {
    return { ok: false, message: 'That node is no longer in the graph.' };
  }
  if (edge.sourceNodeId === edge.targetNodeId) {
    return { ok: false, message: 'A node cannot connect to itself.' };
  }

  const targetName = names[target.id];
  const sourceName = names[source.id];
  const targetInputs = NODE_INPUT_SLOTS[target.classType];
  if (!targetInputs) {
    return { ok: false, message: `${targetName} is a node type the editor cannot wire.` };
  }
  const takes = inputSlotType(target.classType, edge.targetInput);
  if (!takes) {
    return { ok: false, message: `${targetName} has no ${edge.targetInput} input to link.` };
  }
  const sourceOutputs = NODE_OUTPUT_SLOTS[source.classType];
  if (!sourceOutputs) {
    return { ok: false, message: `${sourceName} is a node type the editor cannot wire.` };
  }
  if (!sourceOutputs.includes(edge.sourceOutput)) {
    return { ok: false, message: `${sourceName} has no ${edge.sourceOutput} output.` };
  }
  if (takes !== edge.sourceOutput) {
    return {
      ok: false,
      message: `The ${edge.targetInput} input on ${targetName} takes ${takes}, not ${edge.sourceOutput}.`,
    };
  }
  if (dependsOn(graph, source.id, target.id)) {
    return {
      ok: false,
      message: `That link would make a loop: ${sourceName} already takes its input from ${targetName}.`,
    };
  }
  return { ok: true };
}

/**
 * Start connection from a node's output, then pick the target node: the link
 * lands on the target input that takes the output's type (the registry's
 * default for that type first, then a free input, then the first one).
 */
export function planWorkflowConnection(
  graph: WorkflowGraph,
  sourceNodeId: string,
  sourceOutput: string,
  targetNodeId: string,
): WorkflowConnectionPlan {
  const source = graph.nodes[sourceNodeId];
  const target = graph.nodes[targetNodeId];
  if (!source || !target) {
    return { ok: false, message: 'That node is no longer in the graph.' };
  }
  if (sourceNodeId === targetNodeId) {
    return { ok: false, message: 'A node cannot connect to itself.' };
  }
  const names = workflowNodeNames(graph);
  if (!NODE_INPUT_SLOTS[target.classType]) {
    return { ok: false, message: `${names[targetNodeId]} is a node type the editor cannot wire.` };
  }
  const compatible = nodeLinkInputs(graph, targetNodeId)
    .filter((entry) => entry.type === sourceOutput)
    .map((entry) => entry.input);
  if (compatible.length === 0) {
    return {
      ok: false,
      message: `${names[targetNodeId]} has no ${sourceOutput} input, so ${names[sourceNodeId]} ${sourceOutput} cannot connect to it.`,
    };
  }
  const preferred = NODE_REGISTRY[target.classType]?.connectionMap?.[sourceOutput];
  const free = compatible.find((input) => target.inputs[input]?.kind !== 'link');
  const targetInput = preferred && compatible.includes(preferred) ? preferred : (free ?? compatible[0]);
  const edge: WorkflowConnection = { sourceNodeId, sourceOutput, targetNodeId, targetInput };
  const check = checkWorkflowConnection(graph, edge);
  return check.ok ? { ok: true, edge } : check;
}

/** Every other node output that may feed the input: same type, no loop. */
export function listLinkSources(graph: WorkflowGraph, targetNodeId: string, targetInput: string): WorkflowLinkSource[] {
  const target = graph.nodes[targetNodeId];
  const takes = target ? inputSlotType(target.classType, targetInput) : null;
  if (!target || !takes) return [];
  const names = workflowNodeNames(graph);
  const options: WorkflowLinkSource[] = [];
  for (const node of Object.values(graph.nodes)) {
    if (node.id === targetNodeId) continue;
    for (const output of NODE_OUTPUT_SLOTS[node.classType] ?? []) {
      if (output !== takes) continue;
      const check = checkWorkflowConnection(graph, {
        sourceNodeId: node.id,
        sourceOutput: output,
        targetNodeId,
        targetInput,
      });
      if (check.ok) {
        options.push({
          value: linkSourceValue(node.id, output),
          nodeId: node.id,
          output,
          label: `${names[node.id]} ${output}`,
        });
      }
    }
  }
  return options;
}

/**
 * The links an imported or hand-edited graph carries that do not type-check:
 * an output the source node does not have, or an output of the wrong type.
 * Links into or out of node types the editor does not know are left alone.
 */
export function findLinkTypeIssues(graph: WorkflowGraph): WorkflowExecutionIssue[] {
  const names = workflowNodeNames(graph);
  const issues: WorkflowExecutionIssue[] = [];
  for (const node of Object.values(graph.nodes)) {
    for (const [inputName, input] of Object.entries(node.inputs)) {
      if (input.kind !== 'link') continue;
      const takes = inputSlotType(node.classType, inputName);
      const source = graph.nodes[input.nodeId];
      const sourceOutputs = source ? NODE_OUTPUT_SLOTS[source.classType] : undefined;
      if (!takes || !source || !sourceOutputs) continue;
      const linkedTo = `${names[source.id]} ${input.output}`;
      if (!sourceOutputs.includes(input.output)) {
        issues.push({
          severity: 'error',
          code: 'invalid-link',
          message: `${names[node.id]} ${inputName} is linked to ${linkedTo}, but ${names[source.id]} has no ${input.output} output.`,
          nodeId: node.id,
        });
      } else if (input.output !== takes) {
        issues.push({
          severity: 'error',
          code: 'invalid-link',
          message: `${names[node.id]} ${inputName} takes ${takes}, but it is linked to ${linkedTo}.`,
          nodeId: node.id,
        });
      }
    }
  }
  return issues;
}

function baseLabel(label: string, classType: string): string {
  const trimmed = label.trim();
  return trimmed || classType;
}

/** True when `nodeId` takes input, directly or further upstream, from `ancestorId`. */
function dependsOn(graph: WorkflowGraph, nodeId: string, ancestorId: string): boolean {
  const visited = new Set<string>();
  const stack = [nodeId];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === ancestorId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const upstream of upstreamNodeIds(graph, current)) stack.push(upstream);
  }
  return false;
}

function upstreamNodeIds(graph: WorkflowGraph, nodeId: string): string[] {
  const ids = new Set<string>();
  for (const input of Object.values(graph.nodes[nodeId]?.inputs ?? {})) {
    if (input.kind === 'link') ids.add(input.nodeId);
  }
  for (const edge of graph.edges) {
    if (edge.targetNodeId === nodeId) ids.add(edge.sourceNodeId);
  }
  return [...ids];
}
