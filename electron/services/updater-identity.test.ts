import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const run = promisify(execFile);
/** What v4.0.5 and older left in the data folder of an installed copy. */
const OLD_NUMBER = '1c7bb8d0-5f3e-5a5c-9d0b-3a3f6a1f0c11';

interface Sent {
  url: string;
  headers: Record<string, string>;
}

/**
 * What the real electron-updater sends, and what it writes. Left alone it makes a number for each
 * copy of the app, keeps it in `.updaterId`, and sends it with every check. A version of the
 * package that no longer lets the app replace that number, or that sends anything new, fails here.
 */
describe('what an update tells about the copy that asks', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'vision-studio-updater-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  /** Two checks and a download, by a copy that has a data folder of its own. */
  async function update(system: string, copy: string, leftover?: string) {
    const own = join(folder, copy);
    const numberFile = join(own, 'user-data', '.updaterId');
    mkdirSync(join(own, 'user-data'), { recursive: true });
    if (leftover) writeFileSync(numberFile, leftover);
    const { stdout } = await run(process.execPath, [
      '--experimental-strip-types',
      '--no-warnings',
      fileURLToPath(new URL('../../tests/support/updater-requests.mts', import.meta.url)),
      new URL('./updater.ts', import.meta.url).href,
      system,
      own,
    ]);
    const { checks, checked, download, requests } = JSON.parse(stdout) as {
      checks: { state: string }[];
      checked: number;
      download: { state: string };
      requests: Sent[];
    };
    return {
      states: [...checks, download].map(({ state }) => state),
      check: requests.slice(0, checked),
      download: requests.slice(checked),
      numberFile: existsSync(numberFile) ? readFileSync(numberFile, 'utf8') : null,
    };
  }

  /** Every header there is, once. */
  const headers = (sent: Sent[]) => {
    const lines = sent.flatMap((request) =>
      Object.entries(request.headers).map(([name, value]) => `${name}: ${value}`.toLowerCase()),
    );
    return [...new Set(lines)].sort();
  };
  /** The address without the time the package adds so that no cache answers. */
  const urls = (sent: Sent[]) => sent.map(({ url }) => url.replace(/\?noCache=\w+$/, ''));

  it.each([
    {
      system: 'win32',
      feed: 'https://updates.vision-studio-x.com/win/latest.yml',
      files: ['Vision-Studio-9.9.9-Setup.exe', 'vision-studio-9.9.9-x64.nsis.7z'],
    },
    {
      system: 'linux',
      feed: expect.stringMatching(/^https:\/\/updates\.vision-studio-x\.com\/linux\/latest-linux(-\w+)?\.yml$/),
      files: ['Vision-Studio-9.9.9-x86_64.AppImage'],
    },
  ])('is the same for every copy on $system', async ({ system, feed, files }) => {
    const [first, second] = await Promise.all([
      update(system, 'first'),
      update(system, 'second', OLD_NUMBER),
    ]);

    expect(first.states).toEqual(['available', 'available', 'downloaded']);
    expect(second.states).toEqual(first.states);

    expect(urls(first.check)).toEqual([feed, feed]);
    for (const copy of [first, second]) {
      expect(headers(copy.check)).toEqual([
        'cache-control: no-cache',
        'user-agent: electron-builder',
        'x-user-staging-id: 00000000-0000-0000-0000-000000000000',
      ]);
      expect(urls(copy.download).map((url) => url.split('/').pop()).sort()).toEqual([...files].sort());
      expect(headers(copy.download)).toEqual([
        'accept: */*',
        'cache-control: no-cache',
        'user-agent: electron-builder',
      ]);
    }

    // No number is made, and one that is there is neither read nor changed.
    expect(first.numberFile).toBeNull();
    expect(second.numberFile).toBe(OLD_NUMBER);
  });
});
