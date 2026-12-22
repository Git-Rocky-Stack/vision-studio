# Dependency Security Policy & Audit Exceptions

_Last reviewed: 2026-12-21_

Vision Studio ships as a packaged Electron desktop app. The dependency-security
bar is therefore split into two tiers, because a vulnerability in a build-time
tool that never reaches a user's machine is categorically different from a
vulnerability in code we bundle and ship.

## Policy

1. **Shipped (production) dependencies must be audit-clean.**
   The production dependency tree is gated in CI by:

   ```bash
   npm audit --omit=dev --audit-level=high
   ```

   This audits only the packages that are bundled into the delivered app
   (everything under `dependencies` in `package.json`). It must exit `0`. Any
   new high or critical advisory affecting a shipped package fails the PR
   gate's **Dependency Audit (shipped)** job. Run it locally with
   `npm run audit:prod`.

2. **Dev / build-time advisories are tracked, documented exceptions.**
   Advisories that exist only in `devDependencies` (test, lint, and packaging
   tooling) do not block release, but every one is enumerated below with a
   justification and a remediation path. The full audit is available via
   `npm run audit:full` (`npm audit --audit-level=moderate`); no CI job runs
   it, and it exits non-zero while the exceptions below stand.

3. **Every Python lock must be audit-clean.**
   The PR gate's **Backend Tests** job installs `pip-audit==2.10.1` and audits
   the hash-locked runtime and dev locks of all three platforms, plus the PyPI
   torch lock, failing on any known vulnerability:

   ```bash
   for lock in runtime-linux runtime-windows runtime-macos \
               dev-linux dev-windows dev-macos torch-macos-pypi; do
     pip-audit -r "backend/requirements/$lock.txt" --no-deps --disable-pip \
       --ignore-vuln GHSA-rr9w-vmjp-9cg9
   done
   ```

   Every `--ignore-vuln` is an exception and is listed below. The security
   floors live in `backend/requirements/runtime.in`, each naming the advisory
   it clears; they are raised, never lowered, and the locks are re-resolved
   with `node build-backend.cjs --lock` (needs `uv`). pip-audit looks each
   pin up by name and version, so the Linux runner audits the Windows and
   macOS locks too. The CUDA and CPU torch locks and the TensorRT locks pin
   local versions (`2.14.1+cu132`) that PyPI cannot look up, so they are not
   in the loop; `torch-macos-pypi.txt` pins the same torch and torchvision
   releases and stands in for them.

## Tooling

### Dependabot (`.github/dependabot.yml`)

| Ecosystem | Schedule | Grouping | Ignored |
| --- | --- | --- | --- |
| `github-actions` | weekly | one `actions` group for every action. Each `uses:` is pinned to a commit SHA with its tag in a trailing comment, and Dependabot bumps both | none |
| `npm` (root) | weekly, at most 5 open PRs | `minor-and-patch` groups every minor and patch update into one PR; majors arrive as separate PRs | `@types/node` >= 25 (the typings track the Node inside Electron 45, which is Node 24); `typescript` >= 6.1 (typescript-eslint 8 peers on `typescript <6.1`) |

There is no `pip` entry: Dependabot does not watch the Python locks. They change
only when someone edits `runtime.in` (or the torch pins in `build-backend.cjs`)
and re-runs `node build-backend.cjs --lock`.

### npm overrides (`package.json`)

| Override | Why |
| --- | --- |
| `"electron-updater": { "js-yaml": "^4.3.2" }` | Floor for the parser of the network-fetched update feed (GHSA-2883-xcg3-v3hh); see below |
| `"semver@>=7.0.0 <7.8.6": "^7.8.6"` | GHSA-rfgr-cjwv-66j6 on the shipped update path; see below |
| `"minimatch@>=7.0.0 <11.0.1": "^11.0.8"` | Dev tree only: lifts every minimatch 7.x to 11.0.0 copy past GHSA-g3hv-75wg-m249 (globparts amplification DoS, `>=7.0.0 <11.0.1`). The tree resolves one minimatch 11 (11.0.21); the 3.x and 5.x copies are outside the selector |
| `"vite": "$vite"` | Not a security fix: pins every vite to the project's own range so npm 10 can re-resolve the tree (`tests/npm-lockfile-resolution.test.ts`) |

## Current State (2026-12-21)

| Audit | Result |
| --- | --- |
| `npm run audit:prod` — `npm audit --omit=dev --audit-level=high` (shipped) | **0 vulnerabilities** |
| `npm run audit:full` — `npm audit --audit-level=moderate` (all, incl. dev) | **8 high**, all build-time: `tar`, `plist`, and the six packaging packages that report through `plist` (`app-builder-lib`, `dmg-builder`, `electron-builder`, `electron-builder-squirrel-windows`, `@electron/osx-sign`, `@electron/universal`) |
| `pip-audit` on the runtime and dev locks of every platform, plus `torch-macos-pypi.txt` (PR gate) | **clean**, with one ignored advisory (Pillow, below) |

### Accepted exceptions

| Package (resolved) | Advisories | Reaches the tree through | Why it stays |
| --- | --- | --- | --- |
| `tar` 7.5.24 (dev) | 22 advisories: symlink / linkpath containment bypasses, PAX header parsing, memory and CPU exhaustion (for example GHSA-mhqm-9wj8-w7r4, GHSA-mpg7-vg3p-wc3m, GHSA-7c32-79xj-j3jp). Every one is fixed only in tar 8 (8.0.2 clears them all) | `app-builder-lib` (`tar ^7.5.7`) and `node-gyp` (`tar ^7.5.4`, via `@electron/rebuild`) | The fix is a major neither parent accepts, and an override cannot force it: tar 8 is a new API that drops Node streams and callbacks, and node-gyp (`lib/install.js`) pipes the downloaded Node headers into `tar.extract()` as a stream, which tar 8 no longer returns. Forcing tar 8 would break the native-module rebuild. Both run only on the build machine: electron-builder packaging, and the native-module rebuild that `postinstall` (`electron-builder install-app-deps`) runs |
| `plist` 3.1.0 (dev) | GHSA-rwwr-mcmf-whxp: uncontrolled recursion in the binary property-list parser, fixed in 5.0.1 | `app-builder-lib` (pins `3.1.0`), `@electron/osx-sign` (`^3.0.5`), `@electron/universal` (`^3.1.0`) | The fix is a major none of the three accepts. Only macOS packaging and signing parse plists, on the build runner |
| Pillow 13.0.0 (Python runtime lock) | GHSA-rr9w-vmjp-9cg9: ImageMath `INT32_MIN / -1` overflow | `runtime.in` (`Pillow>=11.3.0`) | No fixed release exists; 13.0.0 is the newest. The backend never calls `ImageMath`, and `backend/tests/test_pillow_advisory_surface.py` fails the backend suite if any backend module names it. `pr-gate.yml` passes `--ignore-vuln GHSA-rr9w-vmjp-9cg9`; drop the flag once Pillow ships a fix and the locks take it |

`npm audit fix --force` is not the way out of the npm rows: npm's proposed fix
is `electron-builder@26.0.9`, a downgrade from 26.18.0 that npm itself flags as
breaking. Re-check each release whether `app-builder-lib`, `node-gyp`,
`@electron/osx-sign` and `@electron/universal` accept tar 8 and plist 5.

The Python security floors raised most recently are `filelock>=4.3.0`
(GHSA-fmp2-7mgr-gp5h and about 30 related lock-race advisories) and
`transformers>=5.25.0` (CVE-2026-145808 / GHSA-p9cj-vqc4-6qf6). The runtime
locks pin filelock 4.7.0 and transformers 5.27.1, plus `kernels` 0.19.3 (which
transformers 5.25 and later require) and its dependency `tomlkit` 0.15.3; the
dev locks pin filelock 4.7.0.

The sections below record how the shipped npm tree got clean, because a clean
audit line says nothing about *how* it was reached.

### Shipped: the semver override (GHSA-rfgr-cjwv-66j6)

`semver` 7.0.0 to 7.8.5 (and 5.x below 5.7.3, 6.x below 6.3.2) carries
GHSA-rfgr-cjwv-66j6, a ReDoS in range parsing. The shipped copy is the one
`electron-updater` loads. electron-updater 6.8.11, the latest stable release
(7.x is still alpha), declares `semver: ~7.7.3`, a range that never admits
7.8.x, so no in-range update could reach the auto-updater that ships. The
override rewrites every semver 7 below the fix:

```json
"overrides": { "semver@>=7.0.0 <7.8.6": "^7.8.6" }
```

The tree now holds one semver 7, 7.8.6, shared by electron-updater,
`app-builder-lib` (also `~7.7.3`) and the dev tooling. The 5.x and 6.x copies
(5.7.3 and 6.3.2, under Babel, `@electron/get` and `tiny-async-pool`) sit
outside the selector and are already past the advisory.

`npm audit fix` was not used because it would have downgraded electron-updater
to 6.6.8, which depends on `builder-util-runtime` 9.4.0 and so brings back
GHSA-p2f4-r6v6-j797 (a cross-origin redirect leaks `PRIVATE-TOKEN` and
`Authorization` credentials; fixed in builder-util-runtime 9.7.0, which 6.8.11
uses). `tests/dependency-overrides.test.ts` pins this override and the
minimatch one: no semver or minimatch in `package-lock.json` falls inside its
advisory range, and electron-updater loads a fixed semver.

### Shipped: the js-yaml override (GHSA-2883-xcg3-v3hh)

`js-yaml` 4.0.0 – 4.3.1 carries a HIGH advisory — `maxTotalMergeKeys` does not
bound CPU use for empty merge sources, so a crafted document can pin the parsing
thread. It reaches the shipped tree through exactly one package,
`electron-updater`, which calls `load()` at three sites. One of them is
`out/providers/Provider.js:97`, the parse of the **update feed fetched over the
network** — the parser standing between a hostile feed and the updater.

js-yaml published the 4.x patch as **4.3.2** on 2026-08-26, under dist-tag
`v4-legacy` (the tag has since moved to 4.3.3); the advisory's own range is
`>=4.0.0 <4.3.2`. Because `electron-updater` (6.8.11 today, the latest stable,
7.x being alpha) declares `js-yaml: ^4.1.0`, and 4.3.2 and later 4.x releases
satisfy that range, a plain install already
resolves the shipped path to a patched parser. **No override is strictly
required to clear this advisory.** One is kept anyway, as a floor rather than a
substitution, so a future resolution cannot drift back below the patch on the
one code path that parses a network-fetched feed:

```json
"overrides": { "electron-updater": { "js-yaml": "^4.3.2" } }
```

3.4.0 shipped this as `^5.4.2`. That cleared the advisory, but it substituted a
major version of a YAML parser on the update path for no security gain, on the
mistaken basis that no 4.x fix existed. It was narrowed to the 4.x line once
4.3.2 was confirmed to be the patch.

The scoping is still deliberate: the override guarantees the floor where it
matters rather than binding `app-builder-lib` and the rest of the
electron-builder packaging toolchain, which is build-time code nothing here
exercises. In practice the root tree is on the same 4.x release (4.3.3 today),
so electron-updater dedupes onto it and there is exactly one js-yaml in the
tree.

An override is a claim about what the install actually resolves, and nothing
else in the build would notice if that stopped being true. So
`tests/dependency-overrides.test.ts` holds it up: the override is declared and
scoped, the **installed** tree (not merely the declaration) resolves outside
the advisory range on the shipped path and at the root, and the resolved parser
still round-trips a real electron-updater feed through `load()` with numeric
scalars intact.

Checked against production: the three live feeds (`win/latest.yml`,
`mac/latest-mac.yml`, `linux/latest-linux.yml`) were fetched and parsed through
the resolved 4.3.2 — all three return version 3.4.0 with the expected keys
(re-run 2026-09-17). The 4.3.2-vs-5.4.2 deep-diff taken before the narrowing
was identical on all three, which is why dropping the 5.x copy carried no
behavioural risk.

### Dev: vitest and browserslist patch bumps (2026-09-13)

Alongside the js-yaml fix, the four remaining advisories were dev-only and
every one had an in-range patch fix, so the fixes were taken rather than
written up as exceptions:

| Package | Bump | Advisory |
| --- | --- | --- |
| `vitest`, `@vitest/mocker` | 4.1.8 → 4.1.11 | GHSA-82fw-gwwq-j7x9 — path traversal / arbitrary file read via the mocker redirect |
| `browserslist` | 4.28.1 → 4.28.9 | GHSA-c83g-rgw3-j3cx (unbounded cache growth → OOM), GHSA-73wf-gq98-2v4g (crash / prototype write via untrusted custom stats) |
| `baseline-browser-mapping` | 2.10.0 → 2.11.23 | GHSA-w5vr-8v7q-w6rv — process termination on invalid input |

### Previously tracked, now resolved

Earlier revisions of this file carried a standing exception for the
**`electron-builder@25`** tree — six `tar` advisories plus `brace-expansion` —
against a deferred remediation path of "upgrade electron-builder 25 → 26". That
upgrade landed (the repository builds on `electron-builder@26.18.0` today) and
those advisories cleared. The exception table was deleted rather than left
standing, because a stale exception reads as a live risk that somebody has
consciously chosen to accept. `tar` has since come back with a different set
of advisories that only tar 8 fixes; it is listed under
[Accepted exceptions](#accepted-exceptions) on its own merits.

Verify the current classification at any time:

```bash
npm run audit:prod      # shipped tree; the CI gate
npm run audit:full      # whole tree, dev tooling included (non-zero while the exceptions stand)
npm ls js-yaml --all    # one copy: 4.3.3, shared by the shipped path and dev
npm ls semver --all     # every semver 7.x is 7.8.6
pip-audit -r backend/requirements/runtime-linux.txt --no-deps --disable-pip   # one lock of the Python gate, without the ignore
```

## Review Cadence

Re-run `npm run audit:full` and refresh this file's "Current State" table on
every dependency change and at minimum each release; re-run pip-audit whenever
`node build-backend.cjs --lock` rewrites the Python locks. If a new advisory
lands on a **shipped** package, it is a release blocker, not an exception — fix
it. The Pillow entry is the one shipped exception, accepted only because no
fixed release exists and the affected API is never called.
