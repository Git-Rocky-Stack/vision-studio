/**
 * Retry wrapper around calls to the local Python backend.
 *
 * Backend-down (ECONNREFUSED) is short-circuited to a friendly,
 * actionable message because the user has to physically restart the
 * backend process -- no number of retries will help. A 4xx answer is the
 * backend's decision about the request (invalid, not found, conflict, rate
 * limited) and is never retried either: the same request gets the same
 * answer, and a retried 429 only spends more of the limit. Other errors
 * (timeout, 5xx, occasional connection reset) are retried up to
 * `attempts` times with a fixed `delayMs` between attempts.
 *
 * Errors raised on the backend-down path carry `code: 'BACKEND_DOWN'`
 * so callers can branch on them (e.g., to suggest opening Settings).
 */

export const BACKEND_DOWN_MESSAGE =
  'The AI backend is not running. Please restart the app or start the backend manually from Settings.';

/**
 * Raised (never retried) when a token-bearing request is attempted before the
 * backend proved its identity (K1 handshake); see backendIdentityGate.ts.
 */
export const BACKEND_UNVERIFIED_CODE = 'BACKEND_UNVERIFIED';
export const BACKEND_UNVERIFIED_MESSAGE =
  'The AI backend is still starting (its identity has not been verified yet). Try again in a moment.';

export function isBackendUnverifiedError(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === BACKEND_UNVERIFIED_CODE;
}

/**
 * True for a 4xx answer other than 408 (Request Timeout, which is transient):
 * the backend received the request and refused it.
 */
export function isBackendRefusal(error: unknown): boolean {
  const status = (error as { response?: { status?: unknown } } | null | undefined)?.response?.status;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408;
}

export function isBackendDownError(error: unknown): boolean {
  const candidate = error as { message?: unknown; code?: unknown } | null | undefined;
  const msg = typeof candidate?.message === 'string' ? candidate.message : '';
  return msg.includes('ECONNREFUSED') || candidate?.code === 'ECONNREFUSED';
}

/**
 * Attempt count for calls that CREATE work on the backend (generation, edit,
 * export, conversion submits). A timed-out or 5xx submit may already have
 * enqueued its job, so a retry would run - and write output for - the same
 * request twice. Those calls fail once and let the user decide.
 */
export const SUBMIT_ONCE = 1;

export async function requestBackend<T>(
  request: () => Promise<T>,
  attempts: number = 3,
  delayMs: number = 1000,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      lastError = error;
      if (isBackendUnverifiedError(error) || isBackendRefusal(error)) {
        throw error;
      }
      if (isBackendDownError(error)) {
        const friendly = new Error(BACKEND_DOWN_MESSAGE);
        (friendly as { code?: string }).code = 'BACKEND_DOWN';
        throw friendly;
      }
      if (attempt === attempts) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

/**
 * Log-safe one-line description of a failed backend call: the message plus
 * the HTTP status when there is one. Never log the raw AxiosError - its
 * config.headers carry the backend auth token and any forwarded HF / CivitAI
 * token.
 */
export function describeBackendError(error: unknown): string {
  const candidate = error as { message?: unknown; response?: { status?: unknown } } | null;
  const message = typeof candidate?.message === 'string' && candidate.message ? candidate.message : 'Unknown error';
  const status = candidate?.response?.status;
  return typeof status === 'number' ? `${message} (HTTP ${status})` : message;
}
