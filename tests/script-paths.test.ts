import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');

/**
 * Everything that starts a build by hand. Build-Windows.ps1 ran
 * `scripts/build-windows.js` long after that file had become a `.cjs`, so it
 * failed on its last step and nothing said so.
 */
const ENTRY_POINTS = [
  'package.json',
  'Build-Windows.ps1',
  'setup-python.bat',
  'README.md',
  'CONTRIBUTING.md',
  'WINDOWS_BUILD.md',
  'DEPLOYMENT.md',
  'BUNDLING.md',
  'docs/code-signing.md',
  'docs/ARCHITECTURE.md',
];

describe('build scripts named by an entry point', () => {
  it.each(ENTRY_POINTS)('%s names only scripts that exist', (file) => {
    const text = readFileSync(resolve(ROOT, file), 'utf8').replace(/\\/g, '/');
    const named = new Set(text.match(/\bscripts\/[\w-]+\.(?:cjs|mjs|js|ps1|py|sh|iss)\b/g) ?? []);
    expect([...named].filter((path) => !existsSync(resolve(ROOT, path)))).toEqual([]);
  });
});
