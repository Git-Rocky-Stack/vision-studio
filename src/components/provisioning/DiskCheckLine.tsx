import { cn } from '@/utils/cn';
import { Led } from '@/components/hardware';
import type { DiskCheck } from './diskCheck';

const DISK_LED: Record<DiskCheck['level'], 'play' | 'cue' | 'rec' | 'jog'> = {
  ok: 'play',
  tight: 'cue',
  insufficient: 'rec',
  unknown: 'jog',
};

const DISK_TONE: Record<DiskCheck['level'], string> = {
  ok: 'text-text-body',
  tight: 'text-status-warning',
  insufficient: 'text-status-error',
  unknown: 'text-text-muted',
};

/** The disk pre-flight verdict: an LED for the level, then the sentence. */
export function DiskCheckLine({
  disk,
  className,
  testId,
}: {
  disk: DiskCheck;
  className?: string;
  testId?: string;
}) {
  return (
    <p data-testid={testId} className={cn('flex items-center gap-2 type-caption', DISK_TONE[disk.level], className)}>
      <Led color={DISK_LED[disk.level]} />
      {disk.message}
    </p>
  );
}
