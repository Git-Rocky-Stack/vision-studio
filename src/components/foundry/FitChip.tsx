import { Led } from '@/components/hardware';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import type { RuntimePlan } from '@/types/model';
import { foundryFit } from './foundryFit';

interface FitChipProps {
  /** Resolved runtime plan, or null when none has been requested yet. */
  plan: RuntimePlan | null;
  /** Show the busy LED while a runtime plan is in flight. */
  loading?: boolean;
}

/**
 * Compact hardware-fit chip: a busy LED while resolving, otherwise an LED whose
 * tone reflects the real fit verdict plus the readiness label. Renders nothing
 * when there is no plan and not loading.
 */
export function FitChip({ plan, loading = false }: FitChipProps) {
  if (loading) {
    return (
      <span className="inline-flex items-center" data-testid="fit-chip-loading">
        <BusyIndicator label="Checking fit" />
      </span>
    );
  }

  if (!plan) return null;

  const { tone, label } = foundryFit(plan);
  return (
    <span className="inline-flex min-w-0 items-center gap-2" data-testid="fit-chip">
      {tone ? <Led color={tone} size={6} /> : null}
      <span className="type-caption">{label}</span>
    </span>
  );
}
