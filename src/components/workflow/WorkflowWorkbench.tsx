import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Led } from '@/components/hardware';
import { CancelJobButton } from '@/components/jobs/CancelJobButton';
import { Button } from '@/components/ui/Button';
import type { UserAccountSummary } from '@/types/electron';
import type { WorkflowRecord } from '@/types/workflow';
import {
  getActiveUserAccount,
  isHostedStillImageRoute,
  resolveStillImageRoute,
} from '@/features/accounts/providerRouting';
import { exportWorkflowGraphToComfyPrompt, type ComfyPrompt } from '@/features/workflow/comfyExport';
import {
  ComfyImportError,
  importComfyPromptToWorkflowGraph,
  readComfyPrompt,
  type ImportFidelityReport,
} from '@/features/workflow/comfyImport';
import { evaluateGraphSafety } from '@/features/workflow/comfyImportSafety';
import { createWorkflowNodeFromClassType } from '@/features/workflow/nodeDefaults';
import { runWorkflowExecution, runWorkflowOnComfy } from '@/features/workflow/runWorkflowExecution';
import {
  buildWorkflowExecutionContext,
  checkWorkflowExecution,
} from '@/features/workflow/checkWorkflowExecution';
import {
  buildLoraNodeOptions,
  graphCheckpointName,
  resolveCheckpointRecord,
} from '@/features/workflow/workflowLoras';
import {
  buildCheckpointChoices,
  describeServerCheckpoints,
  type ComfyCheckpointList,
} from '@/features/workflow/workflowCheckpoints';
import { uniqueNodeLabel } from '@/features/workflow/workflowConnections';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/appStore';
import { getElectronBridge } from '@/utils/electronBridge';
import { cn } from '@/utils/cn';
import { formatLabel } from '@/utils/formatUtils';
import { WorkflowGraphEditor } from './WorkflowGraphEditor';
import { WorkflowLibraryPanel } from './WorkflowLibraryPanel';

interface WorkflowWorkbenchProps {
  /**
   * Where the workflow library is shown. 'inline' draws it as the workbench's
   * third column. 'docked' means the host already shows it (the Workflows tab's
   * left dock), so the workbench leaves it out and the graph gets the room.
   */
  library?: 'inline' | 'docked';
}

// The side columns take a share of the workbench instead of a fixed 280/320px:
// in the 840px centre of the default window those fixed widths left the graph
// editor a 240px strip.
const GRID_COLUMNS = {
  inline: 'grid-cols-[minmax(180px,min(22%,280px))_minmax(0,1fr)_minmax(180px,min(24%,320px))]',
  docked: 'grid-cols-[minmax(180px,min(26%,280px))_minmax(0,1fr)]',
} as const;

export function WorkflowWorkbench({ library = 'inline' }: WorkflowWorkbenchProps = {}) {
  const {
    workflowRecords,
    activeWorkflowId,
    createWorkflowFromGraph,
    addWorkflowNode,
    moveWorkflowNode,
    connectWorkflowNodes,
    disconnectWorkflowInput,
    deleteWorkflowNode,
    deleteWorkflowEdge,
    updateWorkflowNode,
    setWorkflowGraphViewport,
    workflowRuntimeById,
    setWorkflowRuntimeState,
    systemInfo,
    availableModels,
  } = useAppStore(
    useShallow((s) => ({
      workflowRecords: s.workflowRecords,
      activeWorkflowId: s.activeWorkflowId,
      createWorkflowFromGraph: s.createWorkflowFromGraph,
      addWorkflowNode: s.addWorkflowNode,
      moveWorkflowNode: s.moveWorkflowNode,
      connectWorkflowNodes: s.connectWorkflowNodes,
      disconnectWorkflowInput: s.disconnectWorkflowInput,
      deleteWorkflowNode: s.deleteWorkflowNode,
      deleteWorkflowEdge: s.deleteWorkflowEdge,
      updateWorkflowNode: s.updateWorkflowNode,
      setWorkflowGraphViewport: s.setWorkflowGraphViewport,
      workflowRuntimeById: s.workflowRuntimeById,
      setWorkflowRuntimeState: s.setWorkflowRuntimeState,
      systemInfo: s.systemInfo,
      availableModels: s.availableModels,
    }))
  );
  const [exportedJson, setExportedJson] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importJson, setImportJson] = useState('');
  const [importReport, setImportReport] = useState<ImportFidelityReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [activeAccount, setActiveAccount] = useState<UserAccountSummary | null>(null);
  const activeWorkflow =
    workflowRecords.find((workflow) => workflow.id === activeWorkflowId) ?? workflowRecords[0];
  const runtime = workflowRuntimeById[activeWorkflow.id] ?? {
    issues: [],
    activeJobId: null,
    lastRunId: null,
    lastFailureMessage: null,
    lastResolvedRequest: null,
  };
  const isRunning = activeWorkflow.status === 'running' || Boolean(runtime.activeJobId);
  const stillImageRoute = resolveStillImageRoute(activeAccount);
  const workflowCanRunWithoutBackend =
    isHostedStillImageRoute(stillImageRoute) && stillImageRoute.configured;
  // #43: LoRA Loader node options from the installed library, compat-flagged
  // against the graph's checkpoint family.
  const workflowLoraOptions = useMemo(() => {
    const checkpointName = graphCheckpointName(activeWorkflow.graph);
    const checkpointFamily = checkpointName
      ? (resolveCheckpointRecord(checkpointName, availableModels)?.base_architecture ?? null)
      : null;
    return buildLoraNodeOptions(availableModels, checkpointFamily);
  }, [activeWorkflow.graph, availableModels]);

  // The Model Loader offers the installed image checkpoints and, when a
  // ComfyUI server is connected, the checkpoints that server lists.
  const [serverCheckpoints, setServerCheckpoints] = useState<ComfyCheckpointList>({ status: 'not-connected' });
  const checkpointRequestRef = useRef(0);
  const refreshServerCheckpoints = useCallback(async () => {
    const request = ++checkpointRequestRef.current;
    const listCheckpoints = getElectronBridge()?.workflow?.listComfyCheckpoints;
    if (!listCheckpoints || !systemInfo.backendConnected) {
      setServerCheckpoints({ status: 'not-connected' });
      return;
    }
    setServerCheckpoints({ status: 'loading' });
    let next: ComfyCheckpointList;
    try {
      const reply = await listCheckpoints();
      next = !reply.success
        ? { status: 'error', message: reply.error || 'The backend did not answer.' }
        : reply.connected
          ? { status: 'connected', names: reply.checkpoints }
          : { status: 'not-connected' };
    } catch (error) {
      next = { status: 'error', message: error instanceof Error ? error.message : 'The backend did not answer.' };
    }
    // A slower earlier answer never replaces a newer one.
    if (request === checkpointRequestRef.current) setServerCheckpoints(next);
  }, [systemInfo.backendConnected]);
  useEffect(() => {
    void refreshServerCheckpoints();
  }, [refreshServerCheckpoints, systemInfo.comfyuiConnected]);
  const checkpointChoices = useMemo(
    () => buildCheckpointChoices(availableModels, serverCheckpoints),
    [availableModels, serverCheckpoints],
  );

  useEffect(() => {
    setExportedJson(null);
    setExportError(null);
  }, [activeWorkflow.id]);

  useEffect(() => {
    // Mount path: outside Electron `window.electron` is undefined despite the
    // type declaring it required (see @/utils/electronBridge), and this threw
    // before first paint. With no bridge there is no account to hydrate, which
    // is the same end state the .catch below already handles.
    const electron = getElectronBridge();
    if (!electron) {
      setActiveAccount(null);
      return;
    }

    let cancelled = false;

    void electron.accounts
      .list()
      .then((snapshot) => {
        if (!cancelled) {
          setActiveAccount(getActiveUserAccount(snapshot));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setActiveAccount(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Export the active graph once per change so the Run-on-ComfyUI gate and click
  // handler share one source; export can throw on an invalid graph, so guard it.
  const activePrompt = useMemo(() => {
    try {
      return exportWorkflowGraphToComfyPrompt(activeWorkflow.graph);
    } catch {
      return null;
    }
  }, [activeWorkflow]);
  const runnableOnComfy = activePrompt ? evaluateGraphSafety(activePrompt).safe : false;

  async function handleRunOnComfy() {
    if (!activePrompt) return;
    // Followed, recorded and opened in Viewer like a local run.
    await runWorkflowOnComfy({ workflowId: activeWorkflow.id });
  }

  function handleExportComfyJson() {
    try {
      setExportedJson(JSON.stringify(exportWorkflowGraphToComfyPrompt(activeWorkflow.graph), null, 2));
      setExportError(null);
    } catch (error) {
      setExportedJson(null);
      setExportError(error instanceof Error ? error.message : 'Unable to export graph.');
    }
  }

  function handleImportGraph() {
    setImportError(null);
    let prompt: ComfyPrompt;
    try {
      prompt = readComfyPrompt(JSON.parse(importJson));
    } catch (error) {
      setImportReport(null);
      setImportError(error instanceof ComfyImportError ? error.message : 'That is not valid JSON.');
      return;
    }
    const knownModelFilenames = availableModels
      .map((model) => model.name ?? model.id ?? '')
      .filter(Boolean);
    const { graph, report } = importComfyPromptToWorkflowGraph(prompt, { knownModelFilenames });
    createWorkflowFromGraph('Imported graph', graph);
    setImportReport(report);
  }

  async function handleValidate() {
    const snapshot = await window.electron.accounts.list().catch(() => null);
    const nextActiveAccount = getActiveUserAccount(snapshot);
    setActiveAccount(nextActiveAccount);
    // The same check Run applies before it submits, so Validate reports every
    // problem Run would refuse.
    const result = checkWorkflowExecution(
      activeWorkflow,
      buildWorkflowExecutionContext(useAppStore.getState()),
      {
        stillImageRoute: resolveStillImageRoute(nextActiveAccount),
        backendConnected: systemInfo.backendConnected,
      },
    );

    setWorkflowRuntimeState(activeWorkflow.id, {
      issues: result.issues,
      lastResolvedRequest: result.summary,
      lastFailureMessage: null,
    });
  }

  async function handleRunWorkflow() {
    await runWorkflowExecution({ workflowId: activeWorkflow.id });
  }

  const statusLabel = isRunning ? 'Running' : formatLabel(activeWorkflow.status);
  const statusLed = isRunning ? 'cue' : WORKFLOW_STATUS_LED[activeWorkflow.status];
  // The listed issues are from the last check and may be fixed by now. Run
  // makes the same check again before it submits.
  const runDisabled =
    (!systemInfo.backendConnected && !workflowCanRunWithoutBackend) ||
    Boolean(stillImageRoute.error);

  return (
    <div className={cn('grid h-full min-h-0 bg-void', GRID_COLUMNS[library])}>
      <aside className="flex min-h-0 flex-col border-r border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <h2 className="type-section">Workflow</h2>
          <p className="mt-1 truncate text-text-primary" title={activeWorkflow.name}>
            {activeWorkflow.name}
          </p>
        </div>

        {/* One column of fields split by hairlines. The Inputs and Execution
            fields used to sit in their own bordered boxes inside the column,
            which read as cards in a card. */}
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
          <dl className="divide-y divide-border">
            <DetailField label="Status">
              <span className="inline-flex items-center gap-2">
                <Led color={statusLed} pulse={isRunning} />
                <span className="mono-label text-text-primary">{statusLabel}</span>
              </span>
            </DetailField>

            <DetailField label="Profile">
              <p className="text-text-primary">{activeWorkflow.profile}</p>
              <p className="mt-1 type-caption">{activeWorkflow.summary}</p>
            </DetailField>

            <DetailField label="Description">
              {activeWorkflow.description ? (
                <p>{activeWorkflow.description}</p>
              ) : (
                <p className="type-caption">No description yet.</p>
              )}
            </DetailField>

            <DetailField label="Tags">
              {activeWorkflow.tags.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {activeWorkflow.tags.map((tag) => (
                    <li
                      key={tag}
                      className="mono-label rounded-md border border-border px-2 py-1 text-text-body"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="type-caption">No tags yet.</p>
              )}
            </DetailField>

            <DetailField label="Notes">
              {activeWorkflow.notes ? (
                <p>{activeWorkflow.notes}</p>
              ) : (
                <p className="type-caption">No notes yet.</p>
              )}
            </DetailField>

            <DetailField label="Inputs">
              <ul className="flex flex-col gap-1">
                {activeWorkflow.inputs.map((input) => (
                  <li key={input} className="text-text-primary">
                    {input}
                  </li>
                ))}
              </ul>
              <p className="mt-1 type-caption">Read from the current workbench context.</p>
            </DetailField>

            <DetailField label="Execution">
              <p className="text-text-primary">{stillImageRoute.providerLabel}</p>
              {isHostedStillImageRoute(stillImageRoute) ? (
                <>
                  <p className="mt-1 type-caption">Account: {activeAccount?.name ?? 'No active account'}</p>
                  <p className="type-caption">Model: {stillImageRoute.model || 'Not set in Settings'}</p>
                </>
              ) : (
                <p className="mt-1 type-caption">
                  Still-image runs use the local backend and installed checkpoints.
                </p>
              )}
              {!systemInfo.backendConnected ? (
                <p className="mt-2 type-caption">
                  {workflowCanRunWithoutBackend
                    ? `Local backend is offline, but ${stillImageRoute.provider === 'huggingface' ? 'HuggingFace' : 'OpenRouter'}-hosted still-image runs remain available.`
                    : 'Local backend is offline. Workflow runs stay blocked until it comes back.'}
                </p>
              ) : null}
            </DetailField>

            <DetailField label="Request">
              {runtime.lastResolvedRequest ? (
                <>
                  <p className="truncate data-mono text-text-primary" title={runtime.lastResolvedRequest.model}>
                    {runtime.lastResolvedRequest.model}
                  </p>
                  <p className="mt-1 data-mono text-text-muted">
                    {runtime.lastResolvedRequest.width} x {runtime.lastResolvedRequest.height}, {runtime.lastResolvedRequest.steps} steps, CFG {runtime.lastResolvedRequest.cfgScale}
                  </p>
                  {runtime.lastResolvedRequest.scheduler ? (
                    <p className="mt-1 data-mono text-text-muted">Sampler {runtime.lastResolvedRequest.scheduler}</p>
                  ) : null}
                  <p className="mt-2 line-clamp-2 type-caption">
                    {runtime.lastResolvedRequest.prompt}
                  </p>
                </>
              ) : (
                <p className="type-caption">Validate the workflow to preview the request it will run.</p>
              )}
            </DetailField>
          </dl>

          {(runtime.issues.length > 0 || runtime.lastFailureMessage) && (
            <div
              role="alert"
              className="mt-1 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-3"
            >
              {runtime.lastFailureMessage ? (
                <p className="type-caption">
                  <span className="text-status-error">{runtime.lastFailureMessage}</span>
                </p>
              ) : null}
              {runtime.issues.length > 0 ? (
                <ul className={cn('space-y-2', runtime.lastFailureMessage ? 'mt-3' : '')}>
                  {runtime.issues.map((issue) => (
                    <li
                      key={`${issue.code}-${issue.nodeId ?? 'global'}-${issue.message}`}
                      className="type-caption"
                    >
                      <span className="text-status-error">{issue.message}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </div>
      </aside>

      {/* min-w-0: without it the header's min-content width pushed the run
          buttons out of this column and over the library beside it. */}
      <main className="flex min-h-0 min-w-0 flex-col">
        {/* Run controls only. The ComfyUI round-trip actions sit together in
            the ComfyUI section under the graph, so this row holds one group
            and never wraps. */}
        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2">
          <h2 className="truncate type-section">Graph</h2>
          <div className="flex flex-shrink-0 items-center gap-2">
            <Button type="button" variant="secondary" size="xs" onClick={handleValidate} disabled={isRunning}>
              Validate
            </Button>
            {runtime.activeJobId ? <CancelJobButton jobId={runtime.activeJobId} label="Cancel run" /> : null}
            <Button
              type="button"
              variant="primary"
              size="xs"
              onClick={handleRunWorkflow}
              disabled={runDisabled}
              isLoading={isRunning}
              loadingLabel="Running"
            >
              Run workflow
            </Button>
          </div>
        </div>

        <WorkflowGraphEditor
          // Remount per workflow: selection, drag previews and the restored
          // pan/zoom all belong to one graph.
          key={activeWorkflow.id}
          graph={activeWorkflow.graph}
          onViewportChange={(viewport) => setWorkflowGraphViewport(activeWorkflow.id, viewport)}
          onMoveNode={(nodeId, position) => moveWorkflowNode(activeWorkflow.id, nodeId, position)}
          onAddNode={(classType) => {
            const node = createWorkflowNodeFromClassType(classType, Object.keys(activeWorkflow.graph.nodes).length);
            // Every node gets its own name, so link options and messages name one node.
            addWorkflowNode(activeWorkflow.id, { ...node, label: uniqueNodeLabel(activeWorkflow.graph, node.label) });
          }}
          onConnectNodes={(edge) => connectWorkflowNodes(activeWorkflow.id, edge)}
          onDisconnectInput={(nodeId, inputName) => disconnectWorkflowInput(activeWorkflow.id, nodeId, inputName)}
          checkpointChoices={checkpointChoices}
          serverCheckpointNote={describeServerCheckpoints(serverCheckpoints)}
          onRefreshServerCheckpoints={() => void refreshServerCheckpoints()}
          onDeleteSelection={(selection) => {
            if (selection.type === 'node') deleteWorkflowNode(activeWorkflow.id, selection.id);
            if (selection.type === 'edge') deleteWorkflowEdge(activeWorkflow.id, selection.id);
          }}
          loraOptions={workflowLoraOptions}
          onUpdateNodeInput={(nodeId, inputName, value) => {
            const node = activeWorkflow.graph.nodes[nodeId];
            if (!node) return;
            updateWorkflowNode(activeWorkflow.id, nodeId, {
              inputs: {
                ...node.inputs,
                [inputName]: { kind: 'literal', value },
              },
            });
          }}
        />

        <section aria-labelledby="comfy-section-heading" className="border-t border-border bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h3 id="comfy-section-heading" className="type-section">
              ComfyUI
            </h3>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={handleRunOnComfy}
                disabled={!runnableOnComfy || isRunning}
              >
                Run on ComfyUI
              </Button>
              <Button type="button" variant="secondary" size="xs" onClick={handleExportComfyJson}>
                Export ComfyUI JSON
              </Button>
            </div>
          </div>

          {exportedJson && (
            <pre
              role="region"
              aria-label="ComfyUI API JSON export"
              className="recessed-well mt-3 max-h-48 overflow-auto rounded-md p-3 data-mono text-text-body"
            >
              {exportedJson}
            </pre>
          )}
          {exportError && (
            <p className="mt-3 type-caption" role="alert">
              <span className="text-status-error">{exportError}</span>
            </p>
          )}

          <div className="mt-3 flex items-end gap-2">
            <label htmlFor="comfy-import" className="sr-only">
              Comfy graph JSON
            </label>
            {/* JSON source is machine data, so it is set in the data face; the
                placeholder is a sentence, so it stays in the sans body face. */}
            <textarea
              id="comfy-import"
              aria-label="Comfy graph JSON"
              value={importJson}
              onChange={(event) => setImportJson(event.target.value)}
              placeholder="Paste a ComfyUI API-format prompt"
              className="h-20 min-w-0 flex-1 rounded-md border border-border bg-canvas px-3 py-2 data-mono text-text-body placeholder:font-sans"
            />
            <Button type="button" variant="secondary" size="xs" onClick={handleImportGraph}>
              Import graph
            </Button>
          </div>
          {importError ? (
            <p role="alert" className="mt-2 type-caption">
              <span className="text-status-error">{importError}</span>
            </p>
          ) : null}
          {importReport ? (
            <div className="mt-3 border-t border-border pt-3">
              <p className="flex items-center gap-2 text-text-primary">
                <Led color={importReport.executable ? 'play' : 'cue'} />
                <span>{importReport.executable ? 'Executable on ComfyUI' : 'Imported, not executable'}</span>
              </p>
              {importReport.opaqueNodes.length > 0 ? (
                <ImportReportList label="Unsupported nodes">
                  {importReport.opaqueNodes.map((node) => (
                    <li key={node.id} className="rounded-md border border-border px-2 py-0.5 data-mono text-text-body">
                      {node.classType}
                    </li>
                  ))}
                </ImportReportList>
              ) : null}
              {importReport.unresolvedModels.length > 0 ? (
                <ImportReportList label="Unresolved models">
                  {importReport.unresolvedModels.map((model) => (
                    <li
                      key={`${model.nodeId}:${model.field}`}
                      className="rounded-md border border-border px-2 py-0.5 data-mono text-text-body"
                    >
                      {model.value}
                    </li>
                  ))}
                </ImportReportList>
              ) : null}
            </div>
          ) : null}
        </section>
      </main>

      {library === 'inline' ? (
        <aside className="flex min-h-0 flex-col border-l border-border">
          <WorkflowLibraryPanel />
        </aside>
      ) : null}
    </div>
  );
}

const WORKFLOW_STATUS_LED: Record<WorkflowRecord['status'], string> = {
  // A draft has not been validated: the LED is unlit.
  draft: 'var(--color-text-muted)',
  ready: 'play',
  running: 'cue',
  complete: 'play',
};

/** One field of the workflow detail column: a mono label over its value. */
function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-3">
      <dt className="mono-label text-text-muted">{label}</dt>
      <dd className="mt-2">{children}</dd>
    </div>
  );
}

function ImportReportList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="mono-label text-text-muted">{label}</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">{children}</ul>
    </div>
  );
}
