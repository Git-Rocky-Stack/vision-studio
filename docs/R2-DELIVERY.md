# R2 Delivery Runbook - Installer Hosting, Update Feed, Model Server

**Track:** self-contained installer PR4 (spec `docs/superpowers/specs/2026-07-06-self-contained-installer-design.md` §7/§10)
**Status:** code + tooling shipped; the bucket/DNS/signing steps below are release-time operations.

Vision Studio's heavy packages (~4.1 GB on Windows, ~7.3 GB on Linux) cannot ship
as GitHub release assets (2 GB/asset cap). Delivery runs on Cloudflare R2 instead: the installer + the
`electron-updater` feed live behind `updates.vision-studio-x.com`, and every
model we may pass on downloads from `models.vision-studio-x.com`, so users need no
other account (section 5). GitHub Releases still carry the notes and a download
pointer - never the multi-GB binaries.

## 1. Bucket layout

One R2 bucket (suggested name `vision-studio-delivery`):

```
win/                                  <- Windows feed + artifacts
  Vision-Studio-<ver>-Setup.exe       <- nsis-web stub (~1 MB)
  vision-studio-<ver>-x64.nsis.7z     <- app package the stub downloads (blockmap embedded)
  Vision Studio-<ver>-win.zip         <- portable (productName, with the space)
  latest.yml                          <- electron-updater feed (uploaded LAST)
mac/                                  <- macOS feed + artifacts (Apple Silicon only)
  Vision-Studio-<ver>-arm64.dmg       <- human download
  Vision-Studio-<ver>-arm64.zip       <- electron-updater updates from the zip
  latest-mac.yml                      <- feed (uploaded LAST)
linux/                                <- Linux feed + artifacts
  Vision-Studio-<ver>-x86_64.AppImage <- electron-builder renders ${arch} as x86_64 for AppImage
  latest-linux.yml                    <- feed (uploaded LAST)
models/<model-id>/<file-path>         <- model weights and their licences (section 5)
```

Each platform prefix must match that platform's electron-builder `publish.url`
path (`https://updates.vision-studio-x.com/<win|mac|linux>/` - publish is
declared per-platform in `electron-builder.yml`) -
`tests/packaging-config.test.ts` and `tests/publish-r2-core.test.ts` pin the
pairs.

## 2. One-time setup (Cloudflare account)

1. **Create the bucket** (dashboard → R2 → Create bucket, or `wrangler r2 bucket create vision-studio-delivery`).
2. **Custom domains** (bucket → Settings → Custom Domains): attach
   `updates.vision-studio-x.com` and `models.vision-studio-x.com`. R2 custom domains are served through Cloudflare - **zero egress
   fees** and normal CDN caching. Do not use the `r2.dev` development URL for
   production (rate-limited, no cache).
3. **API token** (R2 → Manage API Tokens): *Object Read & Write*, scoped to
   this bucket only. Record the Access Key ID / Secret Access Key.
4. **Local env** (never committed):

```powershell
$env:R2_ACCOUNT_ID = "<cloudflare account id>"
$env:R2_ACCESS_KEY_ID = "<token key id>"
$env:R2_SECRET_ACCESS_KEY = "<token secret>"
$env:R2_BUCKET = "vision-studio-delivery"
```

The same four names are the GitHub Actions secrets consumed by the optional
release-workflow publish step.

## 3. Publishing a release

### Windows (built on this machine or the signing-gated release.yml job)

```powershell
npm run build:backend          # PyInstaller backend -> resources/ (heavy-by-design gate)
node scripts/fetch-preview-decoders.cjs   # taesd preview decoders -> resources/preview-decoders/ (same gate)
npm run build                  # renderer + main
npm run package:win:signed     # nsis-web stub + .nsis.7z + latest.yml (release/nsis-web/) + zip (release/)
npm run release:publish:r2 -- --dry-run   # review the ordered plan (zip)
npm run release:publish:r2                             # 1) portable zip from release/
npm run release:publish:r2 -- --dir release/nsis-web   # 2) stub + .nsis.7z + latest.yml
gh release create v<ver> --notes-file <notes>   # notes + pointer, NO >2GB assets
```

On a `v*` tag, `release.yml` runs all of this in CI: the `Build Windows` job
builds, signs, and (when the four `R2_*` secrets exist) runs both publish
calls; `publish-release` then creates the GitHub Release from
`docs/release-notes/<tag>.md` with only the stub, feed and blockmaps attached.
The local sequence above is for a build made outside that workflow.

### macOS + Linux (CI only - PyInstaller cannot cross-compile)

`.github/workflows/release-mac-linux.yml` builds each platform on its native
runner (macos-15 arm64, targeting macOS 14 / ubuntu-22.04 x64): per-OS torch, the full diffusers
stack, PyInstaller bundle, a live `/api/health` smoke gate asserting
`generation_available: true` (the class of failure #60 fixed), then
electron-builder packaging and an R2 publish to `mac/` / `linux/`.

- Runs on `v*` tags automatically, or on demand:

```powershell
gh workflow run release-mac-linux.yml --ref main -f publish_r2=true
gh run watch   # ~40-70 min per platform
```

- Publish only happens when the four `R2_*` repo secrets exist; binaries
  upload before the `latest-*.yml` feed, per platform, same as Windows.
- macOS is **Apple Silicon only**: PyTorch dropped macOS x64 wheels at 2.3,
  so an Intel backend bundle cannot be built.
- Linux ships **AppImage only**: the one format electron-updater can
  auto-update; per-distro deb/rpm variants of a multi-GB payload are pure
  storage cost with no delivery win.

electron-builder writes the nsis-web artifacts into `release/nsis-web/`, so
the publish is **two invocations in this order** - the feed (`latest.yml`)
rides the second call and still uploads absolutely last. Within each call
`scripts/publish-r2.cjs` uploads **sequentially, binaries first and
`latest.yml` last**, so a client polling the feed mid-publish can never
resolve an update whose installer is missing. Any failure aborts before the
feed flips. Multipart uploads (`@aws-sdk/lib-storage`) handle the multi-GB
app package; re-running the script simply overwrites the objects.

### Unsigned-build posture per platform

- **Windows**: release builds are signed through Azure Artifact Signing
  (formerly Trusted Signing) from 3.5.0 on. While the new identity builds
  reputation, SmartScreen can still prompt, showing the publisher name;
  unsigned local builds (`npm run package:win`) show the unknown-publisher
  warning.
- **macOS**: with no Developer ID identity configured, electron-builder skips
  signing, so `scripts/adhoc-sign-mac.cjs` (the `afterPack` hook) reseals the
  app with the ad-hoc identity (mandatory for arm64 to launch at all; the hook
  and the CI job both verify with `codesign --verify --deep --strict`). Until real signing +
  notarization land, macOS 15 and later require allowing the app once under
  **System Settings > Privacy & Security** ("Open Anyway"); macOS 14 accepts
  **right-click → Open** (or clear the flag with
  `xattr -d com.apple.quarantine`).
- **Linux**: no signing gate; users `chmod +x` the AppImage and run.

### Signing prerequisite (read before flipping the feed live)

`win.verifyUpdateCodeSignature: true` means the packaged app **refuses to
install an unsigned update**. Publishing an unsigned build to the feed does
not compromise clients - the updater downloads, fails signature verification,
and surfaces an honest error - but it delivers no updates either. macOS is
stricter still: electron-updater on macOS requires a Developer-ID-signed app
before it will apply any update, so the mac feed stays dormant exactly like
Windows until real signing lands. Order of operations:

1. Azure Trusted Signing secrets land (`release.yml` already carries the env
   plumbing; `npm run release:signing:check` validates locally).
2. First **signed** release is published to `win/`.
3. From then on auto-update is live for every installed copy whose
   `app-update.yml` names the same publisher.

Windows has completed all three: the Azure Artifact Signing secrets are
configured and 3.5.0 was the first signed release. Installs of 3.5.0 and
later update from the feed. 3.4.x installs refuse every update, because their
`app-update.yml` names the old `Vision Studio Team` publisher, so those users
move to the latest version by downloading the installer once (see
[code-signing.md](code-signing.md)). The mac feed stays dormant until a
Developer ID identity and notarization are in place.

Never disable `verifyUpdateCodeSignature` to "make updates work" - that trades
a delivery inconvenience for an update-hijack surface.

Note: `useMultipleRangeRequest: false` is required in the publish config - R2
(like S3) serves a single range per request, and electron-updater's
multi-range differential download breaks against it. Blockmap differentials
still work; they just issue one range at a time.

## 4. Cost model - §10 open question 1 (RESOLVED: Cloudflare R2)

Rates as of 2026-07 (verify at
[R2 pricing](https://developers.cloudflare.com/r2/pricing/) and
[B2 pricing](https://www.backblaze.com/cloud-storage/pricing)):

| | Cloudflare R2 | Backblaze B2 |
|---|---|---|
| Storage | $0.015/GB-month | $0.006/GB-month |
| **Egress** | **$0** (incl. custom domain) | free up to 3× stored/month, then $0.01/GB |
| Writes (Class A) | $4.50/M ops | first 2,500/day free, then $0.004/10k |
| Reads (Class B) | $0.36/M ops | first 2,500/day free, then $0.004/10k |

Worked example - ~75 GB of installers and feeds + ~161 GB of model weights stored, 1,000
installs/month (each pulling the installer + up to the full model set):

- **Storage:** 236 GB ≈ **$3.54/mo** on R2 (vs $1.42 on B2 - negligible either way).
- **Egress:** up to ~168 TB/month. **R2: $0.** B2: ~168 TB − 0.7 TB free ≈
  **~$1,670/mo** (B2 through Cloudflare's CDN can reduce this, but that
  re-introduces R2's own architecture with more moving parts).
- Update deltas ride the blockmap, so recurring update egress is a fraction of
  installer size.

**Egress dominates at any adoption level; R2's zero-egress custom domain wins
decisively.** Storage-price differences are cents. Decision: **R2.**

## 5. The model server

Every model whose licence lets us pass it on downloads from
`https://models.vision-studio-x.com/models/<id>/`, so users need no Hugging Face
account. The original publisher is the fallback. The set is 34 models, 158 files,
about 161 GB (roughly $2.40 a month at R2's storage price, with no egress fee).

**What decides the file list.** `backend/foundry/provision-overrides.json` holds
`mirror_base_url` and the pins. The manifest build gives every redistributable
entry a `mirror` stanza with exactly the files it installs, their sizes and their
sha256. OpenPose gets none: CMU's licence does not let us host it. Neither do the
FLUX.1 [dev] family and LTX Video, which are not in the set at all.

**Uploading.** The **Host models** workflow (`.github/workflows/host-models.yml`)
runs when the manifest changes on `main` or a `release/**` branch, or by hand. It
runs `scripts/host-models.cjs` once per model, with the `R2_*` secrets:

- files stream from their source to R2 and are hashed on the way, so wrong bytes
  never become an object;
- an object that is already there is kept, and never overwritten;
- it writes only under `models/<id>/`, never under `win/`, `mac/` or `linux/`;
- `LICENSE.txt` and `NOTICE.txt` go up beside the weights, from
  `backend/licenses/models/` and `license-texts.json`;
- it ends by checking every file at its public address.

`node scripts/host-models.cjs --dry-run` prints the plan and `--verify` checks the
public addresses. Neither needs credentials. Both release workflows run `--verify`
before they build, so a release never names a model file that is not there.

**Sources that need a sign-in.** FLUX.1 [schnell] and SD 3.5 are gated on Hugging
Face. `scripts/host-model-sources.json` names open copies of the same files; the
sha256 must match the official one, so a different file cannot get through.

**Adding or changing a model.**

1. Edit the catalog and the pins, then rebuild from `backend/`:
   `venv/Scripts/python.exe -m foundry.provisioning` (`foundry` is a package under
   `backend/`, so it does not resolve from the repository root).
2. Push to a release branch and wait for **Host models** to pass. The Windows
   release workflow (`release.yml`) checks the public addresses first and stops if a
   file is missing: its users would fall back to the original publisher.
   `release-mac-linux.yml` does not check, so do not push the tag before **Host
   models** has passed.
3. A changed file under the same name is refused, because released versions still
   ask for the old one. Give it a new name or a new model id.

**Never invent a hash.** They come from the publisher's metadata or from the file.

## 6. Web-installer stub - IMPLEMENTED (2026-07-11, by necessity)

Originally deferred, then made mandatory by reality: the app payload
(over 4 GB compressed) exceeds the 32-bit `makensis` mmap
ceiling, so a single-file NSIS installer **physically cannot build**
(`File: failed creating mmap of ...nsis.7z`). The Windows target is now
`nsis-web`:

- `Vision-Studio-<ver>-Setup.exe` - tiny stub, safe to build and sign.
- `vision-studio-<ver>-x64.nsis.7z` - the app package; the stub downloads it
  at install time from `nsisWeb.appPackageUrl`
  (`https://updates.vision-studio-x.com/win`) - the same zero-egress R2
  prefix as the update feed. `scripts/publish-r2.cjs` ships it automatically
  (the `.nsis.7z` pattern is a pinned release artifact, uploaded before
  `latest.yml`).
- electron-updater consumes nsis-web feeds natively; nothing changes for the
  updater service.

The portable zip remains the offline-friendly alternative for users who
cannot download during install.

## 7. Real-provision smoke gate (spec §9)

```powershell
$env:VS_REAL_SMOKE = "1"
backend/venv/Scripts/python.exe -m pytest backend/tests/test_provision_real_smoke.py -v
```

Provisions the smallest auto-set model end-to-end (real registry, real
orchestrator, real DownloadManager, real upstream, throwaway models dir) and
asserts the bytes land and verify. Run it before any release that touches the
provisioning pipeline; it is skipped everywhere by default.
