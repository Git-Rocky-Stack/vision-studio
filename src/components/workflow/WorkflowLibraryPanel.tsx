import { useShallow } from 'zustand/react/shallow';

import { Led } from '@/components/hardware';
import { EmptyState } from '@/components/ui/EmptyState';
import { segmentClass } from '@/components/ui/segment';
import { useAppStore } from '@/store/appStore';
import type { WorkflowRunRecord } from '@/types/workflow';
import { cn } from '@/utils/cn';
import { formatLabel, formatTimestamp } from '@/utils/formatUtils';

interface WorkflowLibraryPanelProps {
  /**
   * True when the panel is the Workflows tab's left dock rather than a column
   * inside the workbench. A docked panel is the first thing on the page, so it
   * carries the page heading and its sections sit one level higher.
   */
  docked?: boolean;
  className?: string;
}

/**
 * The saved workflows and the run output of the active one.
 *
 * Everything here is read from the store, so the same panel can sit inside the
 * workbench (Generate tab, where the left dock holds the Generate settings) or
 * in the left dock (Workflows tab) and stay in step with the graph editor.
 */
export function WorkflowLibraryPanel({ docked = false, className }: WorkflowLibraryPanelProps) {
  const { workflowRecords, activeWorkflowId, setActiveWorkflow, workflowRuntimeById } = useAppStore(
    useShallow((s) => ({
      workflowRecords: s.workflowRecords,
      activeWorkflowId: s.activeWorkflowId,
      setActiveWorkflow: s.setActiveWorkflow,
      workflowRuntimeById: s.workflowRuntimeById,
    })),
  );

  const activeWorkflow =
    workflowRecords.find((workflow) => workflow.id === activeWorkflowId) ?? workflowRecords[0];
  const activeJobId = workflowRuntimeById[activeWorkflow.id]?.activeJobId ?? null;
  const isRunning = activeWorkflow.status === 'running' || Boolean(activeJobId);
  const hasRunOutput = activeWorkflow.runHistory.length > 0 || isRunning;
  const SectionHeading = docked ? 'h2' : 'h3';

  return (
    <div className={cn('flex h-full min-h-0 flex-col bg-surface', className)}>
      {docked ? <h1 className="sr-only">Workflows</h1> : null}

      <section className="flex min-h-0 flex-1 flex-col border-b border-border">
        <div className="border-b border-border px-4 py-3">
          <SectionHeading className="type-section">Workflow Library</SectionHeading>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <div className="flex flex-col gap-1">
            {workflowRecords.map((workflow) => {
              const isActive = workflow.id === activeWorkflow.id;

              return (
                <button
                  key={workflow.id}
                  type="button"
                  aria-pressed={isActive}
                  title={workflow.name}
                  onClick={() => setActiveWorkflow(workflow.id)}
                  className={segmentClass(isActive, 'w-full justify-start text-left')}
                >
                  <span className="min-w-0 truncate">{workflow.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-border px-4 py-3">
          <SectionHeading className="type-section">Run Output</SectionHeading>
        </div>
        <div
          className={cn(
            'min-h-0 flex-1',
            hasRunOutput ? 'overflow-auto p-3' : 'flex items-center justify-center px-4 text-center',
          )}
        >
          {hasRunOutput ? (
            // Runs read as one hairline-split list, not a stack of boxes.
            <div className="flex flex-col divide-y divide-border">
              {isRunning ? (
                <div className="pb-3">
                  <p className="flex items-center gap-2 text-text-primary">
                    <Led color="cue" pulse />
                    <span className="min-w-0">Workflow run in progress</span>
                  </p>
                  {activeJobId ? <p className="mt-1 data-mono text-text-muted">Job {activeJobId}</p> : null}
                </div>
              ) : null}
              {activeWorkflow.runHistory.length > 0 ? (
                <ul aria-label="Workflow run history" className={cn('flex flex-col divide-y divide-border', isRunning && 'pt-1')}>
                  {activeWorkflow.runHistory.map((run) => (
                    <li key={run.id} className="py-3 first:pt-0">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-text-primary">{run.summary}</p>
                        <span className="inline-flex shrink-0 items-center gap-2">
                          <Led color={RUN_STATUS_LED[run.status]} pulse={run.status === 'running'} />
                          <span className="mono-label text-text-body">{formatLabel(run.status)}</span>
                        </span>
                      </div>
                      <time dateTime={run.createdAt} className="mt-1 block data-mono text-text-muted">
                        {formatTimestamp(run.createdAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <EmptyState size="compact" title="No run output yet" description="Run the selected workflow to see its output here." />
          )}
        </div>
      </section>
    </div>
  );
}

const RUN_STATUS_LED: Record<WorkflowRunRecord['status'], string> = {
  queued: 'cue',
  running: 'cue',
  complete: 'play',
  failed: 'rec',
};
