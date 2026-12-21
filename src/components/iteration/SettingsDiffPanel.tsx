import { memo } from 'react';
import { cn } from '@/utils/cn';
import type { SettingsDiff } from '@/types/iteration';

interface SettingsDiffPanelProps {
  diff: SettingsDiff;
  className?: string;
}

export const SettingsDiffPanel = memo(function SettingsDiffPanel({
  diff,
  className,
}: SettingsDiffPanelProps) {
  const entries = Object.entries(diff).filter(([, v]) => v !== undefined);

  if (entries.length === 0) return null;

  return (
    <div className={cn('recessed-well p-2', className)}>
      <h4 className="mono-label mb-1.5 text-text-muted">Settings Changes</h4>
      {/* Each row is the setting and the value it changed to. */}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1">
        {entries.map(([key, value]) => {
          const shown = typeof value === 'number' ? String(value) : String(value ?? '');
          return (
            <div key={key} className="contents">
              <dt className="mono-label text-text-muted">{key}</dt>
              <dd className="data-mono truncate text-text-primary" title={shown}>
                {shown}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
});