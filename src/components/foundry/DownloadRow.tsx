import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/appStore';
import { Led } from '@/components/hardware';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { cn } from '@/utils/cn';
import { formatEta, formatSpeed } from '@/utils/formatUtils';
import type { DownloadJob } from '@/types/model';

interface DownloadRowProps {
  job: DownloadJob;
  modelName: string;
}

/** One word control on the row; same cap as every compact toolbar word. */
const ROW_ACTION_CLASS =
  'mono-label h-7 rounded-md px-2 text-text-body transition hover:bg-elevated hover:text-text-primary';

const ACTIVE_STATUSES = new Set<DownloadJob['status']>([
  'queued',
  'downloading',
  'verifying',
  'paused',
]);

/**
 * One active (or recently finished) download with its live progress and
 * controls. Pause is offered while transferring, Resume while paused, Retry
 * after a failure, and Cancel while the job is in any non-terminal state - all
 * keyed by job.model_id. A license-gated job (gate_url present) surfaces an "Accept
 * license" action that opens the gate page externally.
 */
export function DownloadRow({ job, modelName }: DownloadRowProps) {
  const { enqueueDownload, pauseDownload, resumeDownload, cancelDownload } = useAppStore(
    useShallow((s) => ({
      enqueueDownload: s.enqueueDownload,
      pauseDownload: s.pauseDownload,
      resumeDownload: s.resumeDownload,
      cancelDownload: s.cancelDownload,
    })),
  );

  const openGate = () => {
    if (job.gate_url) void window.electron?.app?.openExternal(job.gate_url);
  };

  const progress = Math.max(0, Math.min(100, Math.round(job.progress * 100)));
  const speed = job.status === 'downloading' ? formatSpeed(job.speed) : '';
  const eta = job.status === 'downloading' ? formatEta(job.eta) : '';
  const isActive = ACTIVE_STATUSES.has(job.status);

  return (
    <div className="recessed-well flex flex-col gap-2 rounded-md p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {job.status === 'ready' ? (
            <Led color="play" />
          ) : job.status === 'error' ? (
            <Led color="rec" />
          ) : job.status === 'paused' ? (
            <Led color="cue" />
          ) : (
            // The status word under the bar already says what is running.
            <BusyIndicator label={job.status === 'downloading' ? 'Downloading' : 'Working'} labelHidden />
          )}
          <span className="type-section truncate" title={modelName}>
            {modelName}
          </span>
        </div>

        <div className="flex flex-shrink-0 items-center gap-1">
          {job.gate_url && (
            <button
              type="button"
              onClick={openGate}
              className="mono-label h-7 rounded-md border border-accent-primary-border px-2 text-accent-primary hover:bg-accent-primary-muted"
            >
              Accept license
            </button>
          )}
          {job.status === 'downloading' && (
            <button
              type="button"
              aria-label="Pause download"
              onClick={() => pauseDownload(job.model_id)}
              className={ROW_ACTION_CLASS}
            >
              Pause
            </button>
          )}
          {job.status === 'paused' && (
            <button
              type="button"
              aria-label="Resume download"
              onClick={() => resumeDownload(job.model_id)}
              className={ROW_ACTION_CLASS}
            >
              Resume
            </button>
          )}
          {job.status === 'error' && (
            <button
              type="button"
              aria-label="Retry download"
              onClick={() => enqueueDownload(job.model_id)}
              className={ROW_ACTION_CLASS}
            >
              Retry
            </button>
          )}
          {isActive && (
            <button
              type="button"
              aria-label="Cancel download"
              onClick={() => cancelDownload(job.model_id)}
              className={cn(ROW_ACTION_CLASS, 'hover:bg-status-error/10 hover:text-status-error')}
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Progress track */}
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${modelName} download progress`}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width,background-color] duration-300',
            job.status === 'error' ? 'bg-status-error' : 'bg-accent-primary',
          )}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-text-muted">
        {job.status === 'error' ? (
          <span className="min-w-0 truncate type-caption text-status-error" title={job.error ?? undefined}>
            {job.error ?? 'Failed'}
          </span>
        ) : (
          <span className="mono-label">{job.status}</span>
        )}
        <span className="data-mono flex flex-shrink-0 items-center gap-2">
          {speed && <span>{speed}</span>}
          {eta && <span>{eta}</span>}
          <span>{progress}%</span>
        </span>
      </div>
    </div>
  );
}
