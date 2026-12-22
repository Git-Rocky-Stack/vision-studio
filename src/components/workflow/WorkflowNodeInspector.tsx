import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { fieldClass } from '@/components/ui/field';
import type { WorkflowGraph, WorkflowGraphEdge, WorkflowGraphNode } from '@/types/workflow';
import {
  findUnknownCheckpoint,
  type CheckpointChoice,
  type CheckpointChoices,
} from '@/features/workflow/workflowCheckpoints';
import {
  linkSourceValue,
  listLinkSources,
  nodeLinkInputs,
  parseLinkSourceValue,
  workflowNodeNames,
} from '@/features/workflow/workflowConnections';
import type { WorkflowLoraOption } from '@/features/workflow/workflowLoras';
import { numberFieldFor, validateNodeLiteral } from '@/features/workflow/workflowNodeFields';
import {
  COMFY_SAMPLER_NAMES,
  COMFY_SCHEDULER_NAMES,
  localSchedulerFor,
} from '@/features/workflow/workflowSamplers';

export type NodeInputWriter = (nodeId: string, inputName: string, value: string | number) => void;

/**
 * The value fields of the selected node: the literals a run reads, each held
 * to the rule the backend or ComfyUI applies (workflowNodeFields). A value
 * that breaks the rule shows why under its field and is not written.
 */
export function NodeValueFields({
  node,
  onUpdateNodeInput,
  loraOptions,
  checkpointChoices,
  serverCheckpointNote,
  onRefreshServerCheckpoints,
}: {
  node: WorkflowGraphNode;
  onUpdateNodeInput?: NodeInputWriter;
  loraOptions: WorkflowLoraOption[];
  checkpointChoices: CheckpointChoices;
  serverCheckpointNote?: string;
  onRefreshServerCheckpoints?: () => void;
}) {
  const write = (inputName: string, value: string | number) => onUpdateNodeInput?.(node.id, inputName, value);

  switch (node.classType) {
    case 'CLIPTextEncode':
      return (
        <InspectorGroup legend="Values">
          <NodeTextField
            key={`${node.id}-text`}
            node={node}
            input="text"
            label="Prompt text"
            multiline
            helper="Left empty, a run uses the active scene's text, then the hand-off draft's."
            onWrite={write}
          />
        </InspectorGroup>
      );
    case 'CheckpointLoaderSimple':
      return (
        <InspectorGroup legend="Values">
          <CheckpointField
            node={node}
            choices={checkpointChoices}
            serverNote={serverCheckpointNote}
            onRefresh={onRefreshServerCheckpoints}
            onWrite={write}
          />
        </InspectorGroup>
      );
    case 'KSampler':
      return (
        <InspectorGroup legend="Values">
          <div className="grid gap-3 md:grid-cols-2">
            <NodeNumberField
              key={`${node.id}-seed`}
              node={node}
              input="seed"
              helper="-1 picks a new random seed for each run."
              onWrite={write}
            />
            <NodeNumberField key={`${node.id}-steps`} node={node} input="steps" onWrite={write} />
            <NodeNumberField key={`${node.id}-cfg`} node={node} input="cfg" onWrite={write} />
            <NodeNumberField
              key={`${node.id}-denoise`}
              node={node}
              input="denoise"
              helper="Run workflow needs 1. Run on ComfyUI uses it as set."
              onWrite={write}
            />
            <NameSelectField
              node={node}
              input="sampler_name"
              label="Sampler name"
              names={COMFY_SAMPLER_NAMES}
              onWrite={write}
            />
            <NameSelectField
              node={node}
              input="scheduler"
              label="Scheduler"
              names={COMFY_SCHEDULER_NAMES}
              onWrite={write}
            />
          </div>
          <p className="mt-2 type-caption">{describeLocalSampler(node)}</p>
        </InspectorGroup>
      );
    case 'EmptyLatentImage':
      return (
        <InspectorGroup legend="Values">
          <div className="grid gap-3 md:grid-cols-3">
            <NodeNumberField key={`${node.id}-width`} node={node} input="width" onWrite={write} />
            <NodeNumberField key={`${node.id}-height`} node={node} input="height" onWrite={write} />
            <NodeNumberField
              key={`${node.id}-batch`}
              node={node}
              input="batch_size"
              helper="Run workflow makes one image and needs 1."
              onWrite={write}
            />
          </div>
        </InspectorGroup>
      );
    case 'SaveImage':
      return (
        <InspectorGroup legend="Values">
          <NodeTextField
            key={`${node.id}-prefix`}
            node={node}
            input="filename_prefix"
            label="Filename prefix"
            helper="Run on ComfyUI names its saved images with this prefix. Run workflow saves to the app's output folder."
            onWrite={write}
          />
        </InspectorGroup>
      );
    case 'LoraLoader':
      return (
        <InspectorGroup legend="Values">
          <LoraLoaderFields node={node} loraOptions={loraOptions} onWrite={write} />
        </InspectorGroup>
      );
    default:
      return null;
  }
}

/**
 * The selected node's typed link inputs. Each select lists the other nodes'
 * outputs of the type the input takes (never one that would make a loop);
 * choosing another replaces the link and Not connected removes it.
 */
export function NodeLinkFields({
  graph,
  node,
  onConnectNodes,
  onDisconnectInput,
}: {
  graph: WorkflowGraph;
  node: WorkflowGraphNode;
  onConnectNodes: (edge: Omit<WorkflowGraphEdge, 'id'>) => void;
  onDisconnectInput?: (nodeId: string, inputName: string) => void;
}) {
  const inputs = nodeLinkInputs(graph, node.id);
  if (inputs.length === 0) return null;
  const names = workflowNodeNames(graph);

  return (
    <InspectorGroup legend="Links">
      <div className="grid gap-3 md:grid-cols-2">
        {inputs.map(({ input, type }) => {
          const current = node.inputs[input];
          const currentValue = current?.kind === 'link' ? linkSourceValue(current.nodeId, current.output) : '';
          const sources = listLinkSources(graph, node.id, input);
          const currentMissing =
            current?.kind === 'link' && !sources.some((source) => source.value === currentValue);
          return (
            <LinkSelect
              key={input}
              input={input}
              type={type}
              value={currentValue}
              onChange={(value) => {
                if (!value) {
                  onDisconnectInput?.(node.id, input);
                  return;
                }
                const source = parseLinkSourceValue(value);
                if (!source) return;
                onConnectNodes({
                  sourceNodeId: source.nodeId,
                  sourceOutput: source.output,
                  targetNodeId: node.id,
                  targetInput: input,
                });
              }}
            >
              <option value="">Not connected</option>
              {currentMissing && current?.kind === 'link' ? (
                <option value={currentValue} disabled>
                  {`${names[current.nodeId] ?? current.nodeId} ${current.output} (does not fit)`}
                </option>
              ) : null}
              {sources.map((source) => (
                <option key={source.value} value={source.value}>
                  {source.label}
                </option>
              ))}
            </LinkSelect>
          );
        })}
      </div>
    </InspectorGroup>
  );
}

function LinkSelect({
  input,
  type,
  value,
  onChange,
  children,
}: {
  input: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="mono-label text-text-body">
          {`${input} input`}
        </label>
        <span className="data-mono text-text-muted">{type}</span>
      </span>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={fieldClass('md', 'w-full')}
      >
        {children}
      </select>
    </div>
  );
}

/** One group of inspector fields under a hairline, named by a mono legend. */
function InspectorGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="mt-3 min-w-0 border-t border-border pt-3">
      <legend className="mono-label text-text-muted">{legend}</legend>
      <div className="mt-2">{children}</div>
    </fieldset>
  );
}

function literalOf(node: WorkflowGraphNode, input: string): string | number | boolean | null | undefined {
  const value = node.inputs[input];
  return value?.kind === 'literal' ? value.value : undefined;
}

/**
 * A number literal. What the user types is kept as typed; only a value the
 * rule accepts is written, so a half-typed or out-of-range number never
 * reaches the graph.
 */
function NodeNumberField({
  node,
  input,
  helper,
  onWrite,
}: {
  node: WorkflowGraphNode;
  input: string;
  helper?: string;
  onWrite: (input: string, value: number) => void;
}) {
  const field = numberFieldFor(node.classType, input);
  const current = literalOf(node, input);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!field) return null;

  return (
    <Input
      type="number"
      label={field.label}
      min={field.min}
      max={field.max}
      step={field.step}
      value={draft ?? (current === undefined || current === null ? '' : String(current))}
      helper={helper}
      error={error ?? undefined}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const value = text.trim() === '' ? Number.NaN : Number(text);
        const problem = validateNodeLiteral(node.classType, input, value);
        setError(problem);
        if (!problem) onWrite(input, value);
      }}
      onBlur={() => {
        if (!error) setDraft(null);
      }}
    />
  );
}

function NodeTextField({
  node,
  input,
  label,
  helper,
  multiline = false,
  onWrite,
}: {
  node: WorkflowGraphNode;
  input: string;
  label: string;
  helper?: string;
  multiline?: boolean;
  onWrite: (input: string, value: string) => void;
}) {
  const current = literalOf(node, input);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = draft ?? (typeof current === 'string' ? current : '');
  const handleChange = (text: string) => {
    setDraft(text);
    const problem = validateNodeLiteral(node.classType, input, text);
    setError(problem);
    if (!problem) onWrite(input, text);
  };
  const handleBlur = () => {
    if (!error) setDraft(null);
  };

  return multiline ? (
    <Textarea
      label={label}
      rows={4}
      value={value}
      helper={helper}
      error={error ?? undefined}
      onChange={(event) => handleChange(event.target.value)}
      onBlur={handleBlur}
    />
  ) : (
    <Input
      label={label}
      value={value}
      helper={helper}
      error={error ?? undefined}
      className="data-mono"
      onChange={(event) => handleChange(event.target.value)}
      onBlur={handleBlur}
    />
  );
}

/** A ComfyUI name list (sampler or scheduler); a value outside it is kept and shown as set. */
function NameSelectField({
  node,
  input,
  label,
  names,
  onWrite,
}: {
  node: WorkflowGraphNode;
  input: string;
  label: string;
  names: readonly string[];
  onWrite: (input: string, value: string) => void;
}) {
  const id = useId();
  const current = literalOf(node, input);
  const value = typeof current === 'string' ? current : '';
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="mono-label text-text-body">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onWrite(input, event.target.value)}
        className={fieldClass('md', 'w-full data-mono')}
      >
        {value === '' ? (
          <option value="" disabled>
            Not set
          </option>
        ) : null}
        {value && !names.includes(value) ? <option value={value}>{value}</option> : null}
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

function describeLocalSampler(node: WorkflowGraphNode): string {
  const samplerName = literalOf(node, 'sampler_name');
  const scheduler = literalOf(node, 'scheduler');
  if (typeof samplerName !== 'string' || !samplerName || typeof scheduler !== 'string' || !scheduler) {
    return 'Set both the sampler name and the scheduler.';
  }
  const local = localSchedulerFor(samplerName, scheduler);
  return local
    ? `Run workflow uses ${local}.`
    : `Run workflow has no local sampler for ${samplerName} with ${scheduler}. Run on ComfyUI uses it as set.`;
}

function CheckpointField({
  node,
  choices,
  serverNote,
  onRefresh,
  onWrite,
}: {
  node: WorkflowGraphNode;
  choices: CheckpointChoices;
  serverNote?: string;
  onRefresh?: () => void;
  onWrite: (input: string, value: string) => void;
}) {
  const id = useId();
  const current = literalOf(node, 'ckpt_name');
  const value = typeof current === 'string' ? current.trim() : '';
  const unknown = findUnknownCheckpoint(choices, value);
  const renderOption = (choice: CheckpointChoice) => (
    <option key={choice.value} value={choice.value} disabled={choice.disabled}>
      {choice.label}
    </option>
  );

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="mono-label text-text-body">
        Checkpoint
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onWrite('ckpt_name', event.target.value)}
        className={fieldClass('md', 'w-full data-mono')}
      >
        <option value="">Choose a checkpoint</option>
        {unknown ? renderOption(unknown) : null}
        {choices.installed.length > 0 ? (
          <optgroup label="Installed">{choices.installed.map(renderOption)}</optgroup>
        ) : null}
        {choices.server.length > 0 ? (
          <optgroup label="ComfyUI server">{choices.server.map(renderOption)}</optgroup>
        ) : null}
      </select>
      <p className="type-caption">
        Run workflow loads an installed checkpoint; Run on ComfyUI loads one of the connected server&apos;s
        checkpoints.
      </p>
      {serverNote || onRefresh ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {serverNote ? <p className="type-caption">{serverNote}</p> : <span />}
          {onRefresh ? (
            <Button type="button" variant="ghost" size="xs" aria-label="Refresh server checkpoints" onClick={onRefresh}>
              Refresh list
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * LoRA Loader fields (#43): selection from the installed-LoRA library
 * (base-arch-incompatible entries stay visible but disabled) plus the model
 * strength that maps onto the stack weight at execution.
 */
function LoraLoaderFields({
  node,
  loraOptions,
  onWrite,
}: {
  node: WorkflowGraphNode;
  loraOptions: WorkflowLoraOption[];
  onWrite: (input: string, value: string | number) => void;
}) {
  const selectId = useId();
  const strengthId = useId();
  const currentLoraName = literalOf(node, 'lora_name');
  const strength = literalOf(node, 'strength_model');

  if (loraOptions.length === 0) {
    return <p className="type-caption">No LoRAs installed. Pull one from the Foundry library to use this node.</p>;
  }

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={selectId} className="mono-label text-text-body">
          LoRA
        </label>
        <select
          id={selectId}
          aria-label="LoRA selection"
          value={typeof currentLoraName === 'string' ? currentLoraName : ''}
          onChange={(event) => onWrite('lora_name', event.target.value)}
          className={fieldClass('md', 'w-full')}
        >
          <option value="">Select a LoRA</option>
          {loraOptions.map((option) => (
            <option key={option.value} value={option.value} disabled={!option.compatible}>
              {option.compatible ? option.label : `${option.label} (incompatible base)`}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={strengthId} className="mono-label text-text-body">
          Model strength
        </label>
        <input
          id={strengthId}
          aria-label="LoRA model strength"
          type="number"
          min={0}
          max={2}
          step={0.05}
          value={typeof strength === 'number' ? strength : 1}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (Number.isFinite(value)) onWrite('strength_model', value);
          }}
          className={fieldClass('md', 'w-full data-mono')}
        />
      </div>
    </div>
  );
}
