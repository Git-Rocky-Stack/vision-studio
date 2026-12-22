import { useEffect, useId, useRef } from 'react';
import type { ProvisionModel } from '@/types/model';
import { cn } from '@/utils/cn';
import { formatBytes } from '@/utils/formatUtils';
import { Button } from '@/components/ui/Button';
import type { DiskCheck } from './diskCheck';
import { DiskCheckLine } from './DiskCheckLine';
import { NonCommercialNotice } from './NonCommercialNotice';
import {
  groupByTier,
  isInstallable,
  modelRemainingBytes,
  nonCommercialModels,
  type SelectionSummary,
} from './provisionSelection';

const LOCKED_STATUS_LABEL: Partial<Record<ProvisionModel['status'], string>> = {
  ready: 'Installed',
  queued: 'Queued',
  downloading: 'Downloading',
  verifying: 'Verifying',
  paused: 'Paused, resume below',
  error: 'Failed, retry below',
};

interface GroupCheckboxProps {
  id: string;
  label: string;
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

/** "Select all in group" box; `indeterminate` is a DOM property, not an attribute. */
function GroupCheckbox({ id, label, checked, indeterminate, disabled, onChange }: GroupCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      id={id}
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      className="h-4 w-4 flex-shrink-0 accent-accent-primary disabled:cursor-not-allowed"
    />
  );
}

interface ProvisionCustomPickerProps {
  id: string;
  models: ProvisionModel[];
  selected: ReadonlySet<string>;
  onSelectedChange: (next: Set<string>) => void;
  summary: SelectionSummary;
  disk: DiskCheck;
  busy: boolean;
  onInstall: () => void;
  onClose: () => void;
}

/**
 * K3 "Custom" checklist: the auto-set grouped by tier with per-model sizes,
 * a select-all per group and a live running total. Installed or in-flight
 * models are shown for context but cannot be toggled. Hidden runtime
 * artifacts (the AI Director embedder) are not listed (groupByTier); they
 * install with any pick and their bytes are already in `summary`. A model
 * whose license allows non-commercial use only is tagged and explained, with
 * a link to its license.
 */
export function ProvisionCustomPicker({
  id,
  models,
  selected,
  onSelectedChange,
  summary,
  disk,
  busy,
  onInstall,
  onClose,
}: ProvisionCustomPickerProps) {
  const baseId = useId();
  const groups = groupByTier(models);
  const blocked = disk.level === 'insufficient';

  const setMany = (ids: string[], include: boolean) => {
    const next = new Set(selected);
    for (const modelId of ids) {
      if (include) next.add(modelId);
      else next.delete(modelId);
    }
    onSelectedChange(next);
  };

  return (
    <section
      id={id}
      data-testid="provision-custom"
      aria-label="Choose models to install"
      className="recessed-well mt-6 rounded-md p-4"
    >
      <div className="flex flex-col gap-4">
        {groups.map((group) => {
          const installable = group.models.filter(isInstallable);
          const chosen = installable.filter((m) => selected.has(m.id));
          const groupBytes = installable.reduce((total, m) => total + modelRemainingBytes(m), 0);
          // Nothing left to pick is not the same as installed: a failed model
          // cannot be picked here either (Retry failed handles it).
          const readyCount = group.models.filter((m) => m.status === 'ready').length;
          const lockedLabel =
            readyCount === group.models.length
              ? 'Installed'
              : `${readyCount} of ${group.models.length} installed`;
          const groupLabelId = `${baseId}-${group.tier}-label`;
          return (
            <fieldset key={group.tier} aria-labelledby={groupLabelId} className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <GroupCheckbox
                  id={`${baseId}-${group.tier}-all`}
                  label={`Select all ${group.label.toLowerCase()} models`}
                  checked={installable.length > 0 && chosen.length === installable.length}
                  indeterminate={chosen.length > 0 && chosen.length < installable.length}
                  disabled={installable.length === 0 || busy}
                  onChange={(checked) => setMany(installable.map((m) => m.id), checked)}
                />
                <div className="min-w-0 flex-1">
                  <p id={groupLabelId} className="mono-label text-text-primary">
                    {group.label}
                  </p>
                  <p className="type-caption">{group.description}</p>
                  {nonCommercialModels(group.models).map((model) => (
                    <p
                      key={model.id}
                      data-testid={`provision-custom-non-commercial-${model.id}`}
                      className="mt-1 type-caption"
                    >
                      <NonCommercialNotice model={model} />
                    </p>
                  ))}
                </div>
                <span
                  data-testid={`provision-group-status-${group.tier}`}
                  className={cn(
                    'flex-shrink-0 text-text-muted',
                    installable.length > 0 ? 'data-mono' : 'mono-label',
                  )}
                >
                  {installable.length > 0 ? formatBytes(groupBytes) : lockedLabel}
                </span>
              </div>
              <ul className="flex flex-col gap-1 pl-7">
                {group.models.map((model) => {
                  const toggleable = isInstallable(model);
                  const inputId = `${baseId}-model-${model.id}`;
                  return (
                    <li key={model.id} className="flex min-h-8 items-center gap-3">
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={toggleable ? selected.has(model.id) : model.status === 'ready'}
                        disabled={!toggleable || busy}
                        onChange={(event) => setMany([model.id], event.target.checked)}
                        className="h-4 w-4 flex-shrink-0 accent-accent-primary disabled:cursor-not-allowed"
                      />
                      <label
                        htmlFor={inputId}
                        className={cn(
                          'min-w-0 flex-1 truncate',
                          toggleable ? 'cursor-pointer text-text-primary' : 'text-text-muted',
                        )}
                        title={model.name}
                      >
                        {model.name}
                        {model.gated ? <span className="ml-2 mono-label text-status-warning">Gated</span> : null}
                        {model.non_commercial ? (
                          <span className="ml-2 mono-label text-status-warning">Non-commercial</span>
                        ) : null}
                      </label>
                      <span
                        className={cn(
                          'flex-shrink-0 text-text-muted',
                          toggleable ? 'data-mono' : 'mono-label',
                        )}
                      >
                        {toggleable ? formatBytes(modelRemainingBytes(model)) : LOCKED_STATUS_LABEL[model.status]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p data-testid="provision-custom-total" aria-live="polite" className="mono-label text-text-primary">
            {summary.count === 0
              ? 'No models selected'
              : `${summary.count} ${summary.count === 1 ? 'model' : 'models'} selected, ${formatBytes(summary.bytes)}`}
          </p>
          {summary.count > 0 ? <DiskCheckLine disk={disk} /> : null}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="lg" onClick={onClose}>
            Back
          </Button>
          <Button
            type="button"
            variant="primary"
            size="lg"
            data-testid="provision-install-custom"
            onClick={onInstall}
            disabled={summary.count === 0 || blocked || busy}
          >
            {summary.count === 0 ? 'Install selected' : `Install selected (${formatBytes(summary.bytes)})`}
          </Button>
        </div>
      </div>
    </section>
  );
}
