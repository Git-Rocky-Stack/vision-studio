import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button } from '@/components/ui/Button';
import { useAppStore } from '@/store/appStore';
import {
  hasLiveProvisionJob,
  isProvisionReverifying,
  libraryModelCounts,
} from '@/store/slices/provisioningSlice';
import { cn } from '@/utils/cn';
import { formatBytes } from '@/utils/formatUtils';
import { diskCheck } from '@/components/provisioning/diskCheck';
import { DiskCheckLine } from '@/components/provisioning/DiskCheckLine';
import { NonCommercialNotice } from '@/components/provisioning/NonCommercialNotice';
import { nonCommercialModels } from '@/components/provisioning/provisionSelection';
import type { ProvisionStatus } from '@/types/model';

/** The Verify and repair sentence for a finished or failed pass, else null. */
function reverifyResult(status: ProvisionStatus): string | null {
  const reverify = status.reverify;
  if (reverify?.state === 'error') {
    return `Verify and repair could not finish: ${reverify.error ?? 'unknown error'}`;
  }
  if (reverify?.state !== 'done') return null;
  if (reverify.corrupt.length === 0) {
    return 'Verify and repair found no damaged files.';
  }
  const names = reverify.corrupt.map(
    (id) => status.models.find((m) => m.id === id)?.name ?? id,
  );
  const pronoun = names.length === 1 ? 'it' : 'them';
  return `Verify and repair found damaged files in ${names.join(', ')} and queued ${pronoun} to download again.`;
}

/**
 * #34 installer PR3: set-level provisioning state inside the Foundry - the
 * durable re-entry point after the first-run screen is dismissed, and the
 * home of the verify-and-repair path (spec 6 idempotence and recovery).
 * Renders nothing until a valid backend snapshot exists (cold backend safe).
 * Install remaining runs the same disk pre-flight as the first-run screen
 * (diskCheck): blocked with the reason when the rest does not fit, warned when
 * tight. A model whose license allows non-commercial use only is named, with
 * a link to its license.
 */
export function ProvisioningCard() {
  const {
    provisionStatus, provisionBusy, provisionActionError, startProvisioning,
    pauseProvisioning, resumeProvisioning, reverifyProvisioning,
    openFirstRunProvisioning, refreshProvisionStatus, hardwareProfile, loadHardwareProfile,
  } = useAppStore(
    useShallow((s) => ({
      provisionStatus: s.provisionStatus,
      provisionBusy: s.provisionBusy,
      provisionActionError: s.provisionActionError,
      startProvisioning: s.startProvisioning,
      pauseProvisioning: s.pauseProvisioning,
      resumeProvisioning: s.resumeProvisioning,
      reverifyProvisioning: s.reverifyProvisioning,
      openFirstRunProvisioning: s.openFirstRunProvisioning,
      refreshProvisionStatus: s.refreshProvisionStatus,
      // The Foundry page loads the profile; it owns disk_free_bytes for the
      // models volume.
      hardwareProfile: s.hardwareProfile,
      loadHardwareProfile: s.loadHardwareProfile,
    })),
  );

  useEffect(() => {
    void refreshProvisionStatus();
  }, [refreshProvisionStatus]);

  if (!provisionStatus) return null;

  const live = hasLiveProvisionJob(provisionStatus);
  const paused = !live && provisionStatus.models.some((m) => m.status === 'paused');
  const pct = Math.max(0, Math.min(100, Math.round(provisionStatus.overall_progress * 100)));
  const counts = libraryModelCounts(provisionStatus);
  const reverifying = isProvisionReverifying(provisionStatus);
  const reverify = provisionStatus.reverify;
  const reverifyPct =
    reverify && reverify.total_bytes > 0
      ? Math.max(0, Math.min(100, Math.round((reverify.checked_bytes / reverify.total_bytes) * 100)))
      : 0;
  const reverifyMessage = reverifying
    ? `Checking installed models against their pinned hashes: ${formatBytes(reverify?.checked_bytes ?? 0)} of ${formatBytes(reverify?.total_bytes ?? 0)} checked.`
    : reverifyResult(provisionStatus);
  const attributionShown = provisionStatus.models.some(
    (m) => m.attribution && m.status === 'ready',
  );
  const installOffered = !provisionStatus.complete && !live && !paused;
  const disk = diskCheck(hardwareProfile?.disk_free_bytes ?? null, provisionStatus.remaining_bytes);
  const diskBlocked = disk.level === 'insufficient';
  const nonCommercial = nonCommercialModels(provisionStatus.models);

  return (
    <section data-testid="provisioning-card" className="raised-panel mt-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="type-section">Model Library</h2>
          <p className="mt-1 text-text-body">
            {provisionStatus.complete
              ? `All ${counts.total} models installed`
              : `${counts.ready} of ${counts.total} models installed, ${formatBytes(provisionStatus.remaining_bytes)} remaining`}
          </p>
          {attributionShown && (
            <p className="mt-1 type-caption">{provisionStatus.attribution}</p>
          )}
          {nonCommercial.map((model) => (
            <p
              key={model.id}
              data-testid={`provision-non-commercial-${model.id}`}
              className="mt-1 type-caption"
            >
              <NonCommercialNotice model={model} />
            </p>
          ))}
        </div>
        <div className="flex flex-shrink-0 flex-wrap items-center gap-2">
          {installOffered && (
            <>
              <Button
                type="button"
                variant="primary"
                size="sm"
                data-testid="provisioning-card-install"
                onClick={() => void startProvisioning()}
                disabled={provisionBusy || diskBlocked}
              >
                Install remaining
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="provisioning-card-open"
                onClick={openFirstRunProvisioning}
              >
                Open setup screen
              </Button>
            </>
          )}
          {live && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="provisioning-card-pause"
              onClick={() => void pauseProvisioning()}
              disabled={provisionBusy}
            >
              Pause
            </Button>
          )}
          {paused && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="provisioning-card-resume"
              onClick={() => void resumeProvisioning()}
              disabled={provisionBusy}
            >
              Resume
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="provisioning-card-verify"
            onClick={() => void reverifyProvisioning()}
            disabled={provisionBusy || live || reverifying}
            title="Re-check installed models against their pinned hashes and download again any that fail. Models you have not installed are left alone."
          >
            Verify and repair
          </Button>
        </div>
      </div>
      {installOffered && (disk.level === 'insufficient' || disk.level === 'tight') && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <DiskCheckLine disk={disk} testId="provisioning-card-disk" />
          {diskBlocked && (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              data-testid="provisioning-card-disk-recheck"
              onClick={() => {
                void loadHardwareProfile();
                void refreshProvisionStatus();
              }}
            >
              Re-check
            </Button>
          )}
        </div>
      )}
      {reverifying && (
        <div
          className="recessed-well mt-3 h-1.5 w-full overflow-hidden rounded-full"
          role="progressbar"
          aria-valuenow={reverifyPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Verify and repair progress"
        >
          <div
            className="h-full rounded-full bg-accent-primary transition-[width] duration-300"
            style={{ width: `${reverifyPct}%` }}
          />
        </div>
      )}
      {reverifyMessage && (
        <p
          data-testid="provisioning-card-reverify"
          aria-live="polite"
          className={cn('mt-2 type-caption', reverify?.state === 'error' && 'text-status-error')}
        >
          {reverifyMessage}
        </p>
      )}
      {(live || paused) && (
        <div
          className="recessed-well mt-3 h-1.5 w-full overflow-hidden rounded-full"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Model library provisioning progress"
        >
          <div
            className="h-full rounded-full bg-accent-primary transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      {provisionActionError && (
        <p className="mt-2 type-caption text-status-error" role="alert">{provisionActionError}</p>
      )}
    </section>
  );
}
