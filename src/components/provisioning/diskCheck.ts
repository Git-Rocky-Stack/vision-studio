import { formatBytes } from '@/utils/formatUtils';

/** Free-space headroom below which the pre-flight warns instead of passing. */
const TIGHT_HEADROOM = 1.1;

export interface DiskCheck {
  level: 'unknown' | 'ok' | 'tight' | 'insufficient';
  message: string;
}

/**
 * Pure pre-flight verdict for the models volume (spec 6: warn with exact GB).
 * Shared by every install button - the first-run screen's choices and the
 * Model Library card's Install remaining - so they block and warn alike.
 * `freeBytes` is the hardware profile's disk_free_bytes for the models volume.
 */
export function diskCheck(freeBytes: number | null, remainingBytes: number): DiskCheck {
  if (freeBytes === null || !Number.isFinite(freeBytes) || freeBytes <= 0) {
    return {
      level: 'unknown',
      message: 'Disk check unavailable. Free space is still verified per download.',
    };
  }
  const free = formatBytes(freeBytes);
  const needed = formatBytes(remainingBytes);
  if (freeBytes < remainingBytes) {
    return {
      level: 'insufficient',
      message: `Not enough disk space: ${needed} needed, only ${free} free. Free up space, then re-check.`,
    };
  }
  if (freeBytes < remainingBytes * TIGHT_HEADROOM) {
    return { level: 'tight', message: `Space is tight: ${needed} needed, ${free} free.` };
  }
  return { level: 'ok', message: `Disk check: ${free} free, enough for the remaining ${needed}.` };
}
