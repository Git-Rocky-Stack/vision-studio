import { readFileSync } from 'fs';
import path from 'path';

const mainPy = readFileSync(path.resolve(__dirname, '../../../backend/main.py'), 'utf8');
const limitMatch =
  /@app\.get\("\/api\/jobs\/\{job_id\}"[^\n]*\)\r?\n@limiter\.limit\("(\d+)\/minute"\)/.exec(mainPy);
if (!limitMatch) throw new Error('GET /api/jobs/{job_id} rate limit not found in backend/main.py');

/** Status reads per job the backend answers each minute; more are refused with a 429. */
export const JOB_STATUS_READS_PER_MINUTE = Number(limitMatch[1]);

const RUN_MS = 3 * 60_000;

/**
 * A job status source that refuses reads past the backend's per-minute limit.
 * The job runs for three minutes and its progress moves on every read, which is
 * the case that polls fastest. Use with fake timers.
 */
export function makeRateLimitedStatus(completed: Record<string, unknown>) {
  const startedAt = Date.now();
  let windowStart = startedAt;
  let reads = 0;
  let refused = 0;
  const getStatus = async () => {
    const now = Date.now();
    if (now - windowStart >= 60_000) {
      windowStart += Math.floor((now - windowStart) / 60_000) * 60_000;
      reads = 0;
    }
    reads += 1;
    if (reads > JOB_STATUS_READS_PER_MINUTE) {
      refused += 1;
      throw new Error('Rate limit exceeded');
    }
    if (now - startedAt >= RUN_MS) return { ...completed, status: 'completed', progress: 100 };
    return { ...completed, status: 'processing', progress: ((now - startedAt) / RUN_MS) * 99, result: undefined };
  };
  return { getStatus, refused: () => refused, runMs: RUN_MS };
}
