import { canonicalizePath, pathFlavorFor } from './pathSafety';

/**
 * One-time grants for paths the user chose in a native picker.
 *
 * Some handlers must never act on an arbitrary renderer-chosen path:
 * `assets:import-files` reads a source file (a UNC path alone makes Windows
 * authenticate to the remote host with the user's NTLM credentials), and the
 * output-folder setting decides where assets:delete and export may act. Such
 * a path is accepted only after the main process itself produced it - from
 * the native picker - and only once, within a short window. UNC / device
 * paths are never granted.
 */

export const PATH_GRANT_TTL_MS = 10 * 60 * 1000;

export interface PathGrants {
  /** Grant each importable path; returns the canonical paths actually granted. */
  grant: (paths: readonly string[]) => string[];
  /** Consume a grant: true once per granted path, then false. */
  consume: (path: string) => boolean;
}

export function createPathGrants({
  ttlMs = PATH_GRANT_TTL_MS,
  now = Date.now,
  platform = process.platform,
}: {
  ttlMs?: number;
  now?: () => number;
  platform?: NodeJS.Platform;
} = {}): PathGrants {
  const grants = new Map<string, number>();

  function keyOf(rawPath: string): string | null {
    const canonical = canonicalizePath(rawPath, platform);
    if (!canonical) {
      return null;
    }
    return pathFlavorFor(canonical, platform) === 'win32' ? canonical.toLowerCase() : canonical;
  }

  function prune() {
    const current = now();
    for (const [key, expiresAt] of grants) {
      if (expiresAt <= current) {
        grants.delete(key);
      }
    }
  }

  return {
    grant(paths) {
      prune();
      const granted: string[] = [];
      const expiresAt = now() + ttlMs;
      for (const rawPath of paths) {
        const key = typeof rawPath === 'string' ? keyOf(rawPath) : null;
        if (key) {
          grants.set(key, expiresAt);
          granted.push(canonicalizePath(rawPath, platform) as string);
        }
      }
      return granted;
    },
    consume(rawPath) {
      prune();
      const key = typeof rawPath === 'string' ? keyOf(rawPath) : null;
      if (!key || !grants.has(key)) {
        return false;
      }
      grants.delete(key);
      return true;
    },
  };
}
