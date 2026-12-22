import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { reportActionError } from '@/features/notices';
import { useAppStore } from '@/store/appStore';
import type { ModelRecord, RuntimePlan } from '@/types/model';
import { SecurityBadges } from './SecurityBadges';
import { FitChip } from './FitChip';

/** Mirrors backend foundry.index_service.APP_ROOT_ID: files the app itself manages. */
const APP_LIBRARY_ROOT_ID = '__app__';

/**
 * A model indexed from a library folder the user linked. Its files belong to
 * the user, so the backend never deletes them: the folder is removed instead.
 */
function isUserLibraryModel(model: ModelRecord): boolean {
  return (
    model.source === 'linked' &&
    Boolean(model.library_root_id) &&
    model.library_root_id !== APP_LIBRARY_ROOT_ID
  );
}

function failureText(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

interface InstalledModelCardProps {
  model: ModelRecord;
}

/** Neutral capability/runtime/quality/hardware chip. */
function MetaChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="mono-label rounded border border-border px-1.5 py-0.5 text-text-muted">
      {children}
    </span>
  );
}

/**
 * One installed model with its metadata, security posture, and lifecycle
 * actions. Remove (not offered for a model linked from a user library folder)
 * confirms through the shared ConfirmDialog before calling models.delete and
 * reloading the catalog; Convert (offered only for pickle checkpoints) calls
 * convertModel. Either action reports a refusal as a notice. "Check fit"
 * resolves the runtime plan on demand and renders the shared FitChip so the
 * verdict matches Generate.
 */
export function InstalledModelCard({ model }: InstalledModelCardProps) {
  const { convertModel, resolveRuntime, loadModels } = useAppStore(
    useShallow((s) => ({
      convertModel: s.convertModel,
      resolveRuntime: s.resolveRuntime,
      loadModels: s.loadModels,
    })),
  );

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [converting, setConverting] = useState(false);
  const [fitPlan, setFitPlan] = useState<RuntimePlan | null>(null);
  const [fitLoading, setFitLoading] = useState(false);
  const [fitError, setFitError] = useState<string | null>(null);

  const confirmDelete = async () => {
    setBusy(true);
    try {
      const result = await window.electron.models.delete(model.id);
      if (result?.success === false) {
        reportActionError(
          `Could not remove "${model.name}": ${result.error ?? 'the backend refused.'}`,
        );
        return;
      }
      await loadModels();
    } catch (error) {
      reportActionError(`Could not remove "${model.name}": ${failureText(error)}`);
    } finally {
      setBusy(false);
      setDeleteOpen(false);
    }
  };

  const handleConvert = async () => {
    setConverting(true);
    try {
      const result = await convertModel(model.id);
      if (result?.success === false) {
        const reason = typeof result.error === 'string' ? result.error : 'the backend refused.';
        reportActionError(`Could not convert "${model.name}": ${reason}`);
        return;
      }
      await loadModels();
    } catch (error) {
      reportActionError(`Could not convert "${model.name}": ${failureText(error)}`);
    } finally {
      setConverting(false);
    }
  };

  const checkFit = async () => {
    setFitLoading(true);
    setFitError(null);
    try {
      const plan = await resolveRuntime(model.id);
      setFitPlan(plan);
    } catch (error) {
      setFitError(error instanceof Error ? error.message : 'Preflight failed');
    } finally {
      setFitLoading(false);
    }
  };

  const isPickle = model.format === 'pickle';
  const userLibraryModel = isUserLibraryModel(model);

  return (
    <div className="raised-panel flex flex-col gap-3 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="type-section truncate" title={model.name}>
            {model.name}
          </h3>
          <p className="data-mono flex gap-3 text-text-muted">
            <span className="truncate">{model.base_architecture}</span>
            <span className="flex-shrink-0">{model.size}</span>
          </p>
        </div>
        {!userLibraryModel && (
          <button
            type="button"
            aria-label="Remove model"
            disabled={busy}
            onClick={() => setDeleteOpen(true)}
            className="mono-label h-7 flex-shrink-0 rounded-md px-2 text-text-body hover:bg-status-error/10 hover:text-status-error disabled:opacity-40"
          >
            Remove
          </button>
        )}
      </div>

      {userLibraryModel && (
        <p className="type-caption text-text-muted">
          Linked from one of your library roots. Remove that root below to drop it.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <MetaChip>{model.capability}</MetaChip>
        <MetaChip>{model.runtime}</MetaChip>
        <MetaChip>{model.quality}</MetaChip>
        <MetaChip>{model.hardware_class}</MetaChip>
        {model.vram && <MetaChip>{model.vram} VRAM</MetaChip>}
      </div>

      <SecurityBadges record={model} />

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {fitLoading || fitPlan ? (
          <FitChip plan={fitPlan} loading={fitLoading} />
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={checkFit}>
            Check fit
          </Button>
        )}
        {fitError && <span className="type-caption text-status-error">{fitError}</span>}
        {isPickle && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            isLoading={converting}
            loadingLabel="Converting"
            onClick={handleConvert}
            title="Convert this pickle checkpoint to the safer safetensors format"
          >
            Convert
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Remove model"
        message={`Remove "${model.name}"? Its files are deleted from disk.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
