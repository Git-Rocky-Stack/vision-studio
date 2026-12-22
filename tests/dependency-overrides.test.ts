import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, resolve } from 'path';

const ROOT = resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));

/**
 * GHSA-2883-xcg3-v3hh (HIGH) lands on js-yaml 4.0.0 - 4.3.1: `maxTotalMergeKeys`
 * does not bound CPU for empty merge sources, so a crafted document can pin the
 * parsing thread. js-yaml shipped the 4.x patch as 4.3.2 (2026-08-26, dist-tag
 * `v4-legacy`); the advisory's range is `>=4.0.0 <4.3.2`. `electron-updater`,
 * the one shipped package that pulls it, declares `js-yaml: ^4.1.0` as of 6.8.9
 * (the latest stable; 7.x is alpha) - and 4.3.2 satisfies that range, so a
 * plain install already resolves the shipped path outside the advisory.
 *
 * The override is therefore not a substitution - it is a floor. It is scoped to
 * `electron-updater` and set to `^4.3.2`, which stops a future resolution from
 * drifting back below the patch while keeping the shipped path on the 4.x line
 * the package actually declares. Because the root tree is on 4.3.2 too,
 * electron-updater dedupes onto it and there is one js-yaml in the tree.
 *
 * This file is what keeps that honest: an override is a claim about what the
 * install actually resolves, and nothing else in the build would notice if it
 * stopped being true.
 *
 * electron-updater parses the update feed it fetches over the network
 * (`out/providers/Provider.js:97`), so this is the parser standing between a
 * hostile feed and the updater - which is exactly why the advisory matters here
 * and why the substitution has to be proven, not assumed.
 */

/** The advisory's affected range, inclusive. */
const VULNERABLE_FROM = [4, 0, 0];
const VULNERABLE_THROUGH = [4, 3, 1];

const parseVersion = (v: string): number[] => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v);
  if (!m) throw new Error(`unparseable version: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

const cmp = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const inVulnerableRange = (v: string) => {
  const parsed = parseVersion(v);
  return cmp(parsed, VULNERABLE_FROM) >= 0 && cmp(parsed, VULNERABLE_THROUGH) <= 0;
};

/** Resolve js-yaml exactly the way electron-updater's own `require()` will. */
function jsYamlAsElectronUpdaterSeesIt() {
  const updaterDir = dirname(
    createRequire(resolve(ROOT, 'package.json')).resolve('electron-updater/package.json'),
  );
  const req = createRequire(resolve(updaterDir, 'package.json'));
  const entry = req.resolve('js-yaml');
  const version = JSON.parse(
    readFileSync(req.resolve('js-yaml/package.json'), 'utf8'),
  ).version as string;
  return { module: req(entry) as { load: (s: string) => unknown }, version };
}

describe('the js-yaml override on the shipped update path', () => {
  it('is declared, and scoped to electron-updater rather than the whole tree', () => {
    // Scoping is still deliberate: the override exists to guarantee the floor on
    // the path that parses a network-fetched feed, not to pin the whole tree.
    // A bare top-level override would also bind app-builder-lib and the rest of
    // the electron-builder packaging toolchain, which nothing here exercises.
    expect(pkg.overrides?.['js-yaml'], 'the override must not be global').toBeUndefined();
    expect(pkg.overrides?.['electron-updater']?.['js-yaml']).toBeDefined();
  });

  it('resolves electron-updater to a js-yaml outside the advisory range', () => {
    const { version } = jsYamlAsElectronUpdaterSeesIt();
    // Asserted against the installed tree, not the declaration: an override
    // that failed to apply still reads correctly in package.json.
    expect(
      inVulnerableRange(version),
      `electron-updater resolves js-yaml@${version}, inside GHSA-2883-xcg3-v3hh (4.0.0 - 4.3.1)`,
    ).toBe(false);
  });

  it('still parses an update feed through the API electron-updater calls', () => {
    // `load` is the only js-yaml export electron-updater uses, at all three of
    // its call sites (AppUpdater.js:486, providers/Provider.js:97,
    // providers/PrivateGitHubProvider.js:34). If the resolved version dropped or
    // changed it, auto-update would break at runtime in a shipped build and no
    // other test in this repo would fail.
    const { module: yaml } = jsYamlAsElectronUpdaterSeesIt();
    expect(typeof yaml.load).toBe('function');

    // The real shape electron-builder writes and electron-updater reads back.
    const feed = [
      'version: 3.4.0',
      'files:',
      '  - url: Vision-Studio-3.4.0-Setup.exe',
      '    sha512: Zm9vYmFyYmF6',
      '    size: 1048576',
      'path: Vision-Studio-3.4.0-Setup.exe',
      'sha512: Zm9vYmFyYmF6',
      'packages:',
      '  x64:',
      '    size: 2743554644',
      '    path: vision-studio-3.4.0-x64.nsis.7z',
      "releaseDate: '2026-09-13T00:00:00.000Z'",
      '',
    ].join('\n');

    const parsed = yaml.load(feed) as {
      version: string;
      path: string;
      files: { url: string; size: number }[];
      packages: { x64: { size: number; path: string } };
      releaseDate: string;
    };

    expect(parsed.version).toBe('3.4.0');
    expect(parsed.path).toBe('Vision-Studio-3.4.0-Setup.exe');
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0].url).toBe('Vision-Studio-3.4.0-Setup.exe');
    // Numeric scalars must come back as numbers - electron-updater compares
    // these against on-disk byte counts, and a string would compare unequal.
    expect(parsed.files[0].size).toBe(1048576);
    expect(parsed.packages.x64.size).toBe(2743554644);
    // Quoted timestamps stay strings; electron-updater re-parses them itself.
    expect(parsed.releaseDate).toBe('2026-09-13T00:00:00.000Z');
  });

  it('leaves no js-yaml in the tree inside the advisory range', () => {
    // This assertion used to be `parseVersion(v).length === 3`, which is true of
    // every semver string and stayed green with the advisory range broken. It
    // proved nothing. Now the override is a 4.x floor rather than a 5.x
    // substitution, electron-updater dedupes onto the root copy, so the
    // packaging toolchain and the shipped path share one js-yaml and a single
    // range check covers both.
    const req = createRequire(resolve(ROOT, 'package.json'));
    const rootJsYaml = JSON.parse(
      readFileSync(req.resolve('js-yaml/package.json'), 'utf8'),
    ).version as string;
    expect(
      inVulnerableRange(rootJsYaml),
      `the root tree resolves js-yaml@${rootJsYaml}, inside GHSA-2883-xcg3-v3hh (4.0.0 - 4.3.1)`,
    ).toBe(false);
  });
});

/**
 * The two selector overrides (docs/dependency-security.md, "Shipped: the semver
 * override"): each rewrites only the copies inside an advisory range. Asserted
 * against package-lock.json, the tree CI and release builds install, and
 * against the copy electron-updater actually loads.
 */
const lock = JSON.parse(readFileSync(resolve(ROOT, 'package-lock.json'), 'utf8')) as {
  packages: Record<string, { version?: string }>;
};

/** Every version of `name` the lockfile installs, keyed by install path. */
function lockedVersions(name: string): [string, string][] {
  return Object.entries(lock.packages)
    .filter(([path, entry]) => (path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`)) && entry.version)
    .map(([path, entry]) => [path, entry.version as string]);
}

type Range = { from: number[]; below: number[] };
const within = (v: string, { from, below }: Range) => {
  const parsed = parseVersion(v);
  return cmp(parsed, from) >= 0 && cmp(parsed, below) < 0;
};

/** GHSA-rfgr-cjwv-66j6, ReDoS in range parsing: 5.x < 5.7.3, 6.x < 6.3.2, 7.x < 7.8.6. */
const SEMVER_VULNERABLE: Range[] = [
  { from: [5, 0, 0], below: [5, 7, 3] },
  { from: [6, 0, 0], below: [6, 3, 2] },
  { from: [7, 0, 0], below: [7, 8, 6] },
];
/** GHSA-g3hv-75wg-m249, globparts amplification DoS: >= 7.0.0 < 11.0.1. */
const MINIMATCH_VULNERABLE: Range[] = [{ from: [7, 0, 0], below: [11, 0, 1] }];

const vulnerable = (v: string, ranges: Range[]) => ranges.some((range) => within(v, range));

describe('the semver and minimatch overrides', () => {
  it('flags versions inside each advisory range (the check itself can fail)', () => {
    expect(vulnerable('7.7.3', SEMVER_VULNERABLE)).toBe(true);
    expect(vulnerable('6.3.1', SEMVER_VULNERABLE)).toBe(true);
    expect(vulnerable('7.8.6', SEMVER_VULNERABLE)).toBe(false);
    expect(vulnerable('11.0.0', MINIMATCH_VULNERABLE)).toBe(true);
    expect(vulnerable('3.1.5', MINIMATCH_VULNERABLE)).toBe(false);
  });

  it('are declared as selector overrides that floor at the fixed release', () => {
    expect(pkg.overrides?.['semver@>=7.0.0 <7.8.6']).toBe('^7.8.6');
    expect(pkg.overrides?.['minimatch@>=7.0.0 <11.0.1']).toBe('^11.0.8');
  });

  it('leave no semver in the lockfile inside GHSA-rfgr-cjwv-66j6', () => {
    const versions = lockedVersions('semver');
    expect(versions.length).toBeGreaterThan(0);
    const bad = versions.filter(([, v]) => vulnerable(v, SEMVER_VULNERABLE));
    expect(bad, `vulnerable semver copies: ${JSON.stringify(bad)}`).toEqual([]);
  });

  it('leave no minimatch in the lockfile inside GHSA-g3hv-75wg-m249', () => {
    const versions = lockedVersions('minimatch');
    expect(versions.length).toBeGreaterThan(0);
    const bad = versions.filter(([, v]) => vulnerable(v, MINIMATCH_VULNERABLE));
    expect(bad, `vulnerable minimatch copies: ${JSON.stringify(bad)}`).toEqual([]);
  });

  it('give electron-updater, the shipped consumer, a fixed semver', () => {
    const updaterDir = dirname(
      createRequire(resolve(ROOT, 'package.json')).resolve('electron-updater/package.json'),
    );
    const req = createRequire(resolve(updaterDir, 'package.json'));
    const version = JSON.parse(readFileSync(req.resolve('semver/package.json'), 'utf8')).version as string;
    expect(vulnerable(version, SEMVER_VULNERABLE), `electron-updater loads semver@${version}`).toBe(false);
  });
});
