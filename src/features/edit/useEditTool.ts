import { useCallback, useRef, useState } from 'react';

import { takeEditSource, type EditSource } from './editSource';
import {
  runEditTool,
  type EditOperation,
  type EditToolParams,
  type EditToolResult,
} from './runEditTool';
import {
  runGuidedEditTool,
  type GuidedEditInput,
  type GuidedEditOperation,
} from './runGuidedEditTool';

export const RESULT_IN_ASSETS_NOTICE =
  'The canvas changed while this ran, so it was left as it is. The result is in Assets.';

export type AnyEditOperation = EditOperation | GuidedEditOperation;

/**
 * Panel-facing lifecycle for one edit-tool run at a time (#34): progress,
 * honest error/notice feedback, and cancel via AbortSignal. Re-entrant run()
 * calls while a job is in flight are no-ops. PR2 adds runGuided() for the
 * guided-pass tools; both entries share the same single-flight state. A tool
 * works on the picture as the canvas shows it (takeEditSource), so changes
 * not saved yet are part of the result.
 */
export function useEditTool() {
  const [isRunning, setIsRunning] = useState(false);
  const [runningOperation, setRunningOperation] = useState<AnyEditOperation | null>(null);
  const [progress, setProgress] = useState(0);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const track = useCallback(
    async (
      operation: AnyEditOperation,
      invoke: (signal: AbortSignal, source: EditSource) => Promise<EditToolResult>,
    ): Promise<EditToolResult> => {
      if (abortRef.current) {
        return { ok: false };
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);
      setRunningOperation(operation);
      setProgress(0);
      setJobId(null);
      setError(null);
      setNotice(null);
      try {
        const result = await invoke(controller.signal, await takeEditSource());
        if (!result.ok && result.error) {
          setError(result.error);
        }
        const notices = [result.notice, result.output && !result.output.canvas ? RESULT_IN_ASSETS_NOTICE : undefined];
        setNotice(notices.filter(Boolean).join(' ') || null);
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The edit failed.';
        setError(message);
        return { ok: false, error: message };
      } finally {
        abortRef.current = null;
        setIsRunning(false);
        setRunningOperation(null);
        setJobId(null);
      }
    },
    [],
  );

  const run = useCallback(
    (operation: EditOperation, params: EditToolParams) =>
      track(operation, (signal, source) =>
        runEditTool(
          operation,
          { ...params, source_path: source.path },
          { source, signal, onProgress: setProgress, onJobStarted: setJobId },
        ),
      ),
    [track],
  );

  const runGuided = useCallback(
    (operation: GuidedEditOperation, input: GuidedEditInput) =>
      track(operation, (signal, source) =>
        runGuidedEditTool(
          operation,
          { ...input, source_path: source.path },
          { source, signal, onProgress: setProgress, onJobStarted: setJobId },
        ),
      ),
    [track],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const clearFeedback = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  return {
    run,
    runGuided,
    cancel,
    isRunning,
    runningOperation,
    progress,
    /** The running job, for its Cancel button; null until it is submitted. */
    jobId,
    error,
    notice,
    clearFeedback,
  };
}
