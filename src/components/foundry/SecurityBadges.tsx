import { cn } from '@/utils/cn';

/** The security-relevant flags shared by ModelRecord and SearchResult. */
export interface SecurityFlags {
  format?: 'safetensors' | 'pickle' | 'diffusers' | null;
  trust_remote_code?: boolean;
  gated?: boolean;
  nsfw?: boolean;
  /** foundry/licenses.py category of the effective license (installed records only). */
  license_category?: string;
}

interface SecurityBadgesProps {
  record: SecurityFlags;
}

const TONE_CLASS: Record<'warning' | 'info' | 'safe', string> = {
  warning: 'border-status-warning/40 text-status-warning',
  info: 'border-border-hover text-text-body',
  safe: 'border-border text-text-muted',
};

function Badge({
  tone,
  label,
  testId,
  title,
}: {
  tone: 'warning' | 'info' | 'safe';
  label: string;
  testId: string;
  title?: string;
}) {
  return (
    <span
      data-testid={testId}
      title={title}
      className={cn('mono-label inline-flex items-center rounded border px-1.5 py-0.5', TONE_CLASS[tone])}
    >
      {label}
    </span>
  );
}

/**
 * Security/trust badges for a model or search hit: pickle and trust-remote-code
 * are warnings (load-time code execution), gated is informational (license
 * acceptance required), nsfw is a warning, and a clean safetensors model gets a
 * reassuring tag. A non-commercial license is informational too: license
 * terms, like gated, not a load-time risk.
 */
export function SecurityBadges({ record }: SecurityBadgesProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {record.format === 'pickle' && (
        <Badge tone="warning" label="Pickle" testId="badge-pickle" />
      )}
      {record.trust_remote_code && (
        <Badge tone="warning" label="Remote code" testId="badge-trust-remote-code" />
      )}
      {record.gated && <Badge tone="info" label="Gated" testId="badge-gated" />}
      {record.license_category === 'non-commercial' && (
        <Badge
          tone="info"
          label="Non-commercial"
          testId="badge-non-commercial"
          title="Non-commercial use only under this model's license"
        />
      )}
      {record.nsfw && <Badge tone="warning" label="NSFW" testId="badge-nsfw" />}
      {record.format === 'safetensors' && (
        <Badge tone="safe" label="Safetensors" testId="badge-safetensors" />
      )}
    </div>
  );
}
