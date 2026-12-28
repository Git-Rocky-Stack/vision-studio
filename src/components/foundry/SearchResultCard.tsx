import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button } from '@/components/ui/Button';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { Led } from '@/components/hardware';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import type { SearchResult, ConsentKind } from '@/types/model';
import { SecurityBadges } from './SecurityBadges';
import { ConsentDialog } from './ConsentDialog';

interface SearchResultCardProps {
  result: SearchResult;
}

/** Compact count formatting: 12345 -> "12.3k", 1500000 -> "1.5M". */
function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

const TIER_CLASS: Record<SearchResult['tier'], string> = {
  verified: 'border-status-success/40 text-status-success',
  compatible: 'border-border-hover text-text-body',
  experimental: 'border-status-warning/40 text-status-warning',
};

/**
 * One hub search hit with the acquire flow. A clean result downloads directly;
 * a pickle result is gated behind the security ConsentDialog and only downloads
 * once consent is granted. A trust_remote_code result is refused outright, as
 * the backend refuses it (remote-code-unsupported): no loader runs repo code
 * and no consent changes that, so none is asked for. A started job with a
 * gate_url (license acceptance required) surfaces an "Accept license" action
 * that opens the gate page externally; otherwise the live job status is
 * reflected inline. A failed job offers Retry and a cancelled one Acquire: a
 * license is accepted in the browser, where the app cannot see it.
 */
export function SearchResultCard({ result }: SearchResultCardProps) {
  const { enqueueDownload, grantConsent } = useAppStore(
    useShallow((s) => ({
      enqueueDownload: s.enqueueDownload,
      grantConsent: s.grantConsent,
    })),
  );
  const latest = useAppStore((s) => s.downloads[result.id] ?? null);
  const job = latest?.status === 'cancelled' ? null : latest;

  const [consentOpen, setConsentOpen] = useState(false);

  const refused = result.trust_remote_code === true;
  const consentKind: ConsentKind | null = !refused && result.format === 'pickle' ? 'pickle' : null;

  const startAcquire = () => {
    if (consentKind) {
      setConsentOpen(true);
      return;
    }
    void enqueueDownload(result.id);
  };

  const confirmConsent = async () => {
    setConsentOpen(false);
    if (!consentKind) return;
    const outcome = await grantConsent(result.id, consentKind, true);
    // Only proceed if the grant persisted; a {success:false} envelope means the
    // backend rejected it, so we must not start the download.
    if (outcome && typeof outcome === 'object' && 'success' in outcome && outcome.success === false) {
      return;
    }
    void enqueueDownload(result.id);
  };

  const openGate = () => {
    if (job?.gate_url) void window.electron?.app?.openExternal(job.gate_url);
  };

  const retry = (
    <Button type="button" variant="secondary" size="sm" onClick={() => void enqueueDownload(result.id)}>
      Retry
    </Button>
  );

  const renderAction = () => {
    if (job?.gate_url) {
      return (
        <span className="inline-flex items-center gap-2">
          <Button type="button" variant="primary" size="sm" onClick={openGate}>
            Accept license
          </Button>
          {job.status === 'error' && retry}
        </span>
      );
    }
    if (job) {
      if (job.status === 'ready') {
        return (
          <span className="inline-flex items-center gap-2">
            <Led color="play" />
            <span className="mono-label text-status-success">Installed</span>
          </span>
        );
      }
      if (job.status === 'error') {
        return (
          <span className="inline-flex items-center gap-2">
            <Led color="rec" />
            <span className="mono-label text-status-error">Failed</span>
            {retry}
          </span>
        );
      }
      // queued / downloading / verifying: still moving. Paused is waiting on
      // the user, so its LED holds still.
      if (job.status === 'paused') {
        return (
          <span className="inline-flex items-center gap-2">
            <Led color="cue" />
            <span className="mono-label text-text-muted">Paused</span>
          </span>
        );
      }
      const label =
        job.status === 'downloading'
          ? `Downloading ${Math.round(job.progress * 100)}%`
          : job.status.charAt(0).toUpperCase() + job.status.slice(1);
      return <BusyIndicator label={label} />;
    }
    if (refused) {
      return <span className="mono-label text-text-muted">Unsupported</span>;
    }
    return (
      <Button type="button" variant="primary" size="sm" onClick={startAcquire}>
        Acquire
      </Button>
    );
  };

  return (
    <div className="raised-panel flex flex-1 flex-col gap-3 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="type-section truncate" title={result.name}>
            {result.name}
          </h3>
          {result.author && (
            <p className="data-mono truncate text-text-muted" title={result.author}>
              {result.author}
            </p>
          )}
        </div>
        <span
          className={cn(
            'mono-label flex-shrink-0 rounded border px-1.5 py-0.5',
            TIER_CLASS[result.tier],
          )}
          title={result.tier_reason}
        >
          {result.tier}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-text-muted">
        <span className="mono-label">{result.capability}</span>
        <span className="data-mono">{formatCount(result.downloads)} downloads</span>
        <span className="data-mono">{formatCount(result.likes)} likes</span>
        <span className="data-mono">{result.size}</span>
      </div>

      <SecurityBadges record={result} />

      {refused && (
        <p data-testid="search-result-refusal" className="type-caption">
          This model needs code from its repository to load. Vision Studio never runs repository
          code, so it can't be downloaded or run.
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        {result.license ? (
          <span className="data-mono truncate text-text-muted" title={result.license}>
            {result.license}
          </span>
        ) : (
          <span />
        )}
        {renderAction()}
      </div>

      <ConsentDialog
        open={consentOpen}
        modelName={result.name}
        onConfirm={confirmConsent}
        onCancel={() => setConsentOpen(false)}
      />
    </div>
  );
}
