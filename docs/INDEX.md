# Vision Studio — Documentation Index

> Authoritative entry point for the documentation. Start here.

## Using the app

| Document | What it covers |
|----------|----------------|
| [`USER_GUIDE.md`](./USER_GUIDE.md) | Install, the first-run model setup, picking models in the Foundry, your first image, hosted routes with your own key, every workspace tab, keyboard shortcuts, and what goes online. **Start here if you use the app.** |
| [`KEYBOARD_SHORTCUTS.md`](./KEYBOARD_SHORTCUTS.md) | Every keyboard shortcut the app binds, where each one is active, and the source file that handles it, plus the reload and DevTools keys packaged builds disable. |
| [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) | Backend offline or crashing, GPU not detected (including older NVIDIA cards that run on the CPU), out of memory, gated downloads, disk space, what each refusal message means, short clips and ignored references, key verification, export errors, ComfyUI, unsigned-installer warnings, and where the logs are. |
| [`UAT_CHECKLIST.md`](./UAT_CHECKLIST.md) | The pass/fail acceptance matrix for a release candidate, per platform, with defect-logging rules and exit criteria. |

The app also carries its own guide under **Settings > User Guide**.

## Core reference

| Document | What it covers |
|----------|----------------|
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Process model, source layout, frontend/main/backend stack, data flows, persistence, security, build, release, testing. **Start here if you work on the code.** |
| [`API_ENDPOINTS.md`](./API_ENDPOINTS.md) | Complete reference for the three API surfaces: Electron IPC (`window.electron.*`), backend REST + WebSocket, OpenRouter integration. |
| [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md) | SQLite schema, ER diagram, migration runner, how to add a migration safely. |
| [`api/openapi.json`](./api/openapi.json) | Machine-readable OpenAPI 3.0 spec for the backend REST API. Pair with Swagger UI / Redoc / OpenAPI Generator. |
| [`diagrams/diagrams.md`](./diagrams/diagrams.md) | Standalone Mermaid diagrams (process model, generation flows, settings restart, asset I/O, job lifecycle, ER, first launch, release pipeline). |

## Top-level project docs

| Document | What it covers |
|----------|----------------|
| [`../README.md`](../README.md) | Install, quickstart, supported GPUs, troubleshooting. |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Dev environment, local commands, code style, PR process. |
| [`../CHANGELOG.md`](../CHANGELOG.md) | Versioned release notes. |
| [`../DESIGN.md`](../DESIGN.md) | Carbon Pro design system — type, colour, radius, motion, depth. Read before any visual work. |
| [`../SECURITY.md`](../SECURITY.md) | What counts as a vulnerability, what is out of scope, how to disclose privately. |
| [`../CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) | Expected conduct, including the project-specific clause on generated-image attachments. |
| [`../BUNDLING.md`](../BUNDLING.md) | Packaging the Python backend with PyInstaller. |
| [`../DEPLOYMENT.md`](../DEPLOYMENT.md) | Distribution and updater notes. |
| [`../WINDOWS_BUILD.md`](../WINDOWS_BUILD.md) | Windows-specific build steps. |
| [`../CLAUDE.md`](../CLAUDE.md) | Short guide for AI coding agents working in the repo: stack, design-system rules, conventions and the gates to run. |
| [`../LICENSE`](../LICENSE) | MIT — the licence covering Vision Studio's own source. |
| [`../THIRD-PARTY-LICENSES.md`](../THIRD-PARTY-LICENSES.md) | Bundled runtime dependencies and provisioned models, each under its own terms. Ships inside every installer. |
| [`../THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md) | Curated notices for the major shipped runtime dependencies, plus the `license-checker` / `pip-licenses` commands that reproduce the complete list. |
| [`../.github/ISSUE_TEMPLATE/`](../.github/ISSUE_TEMPLATE/) and [`../.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md) | Bug-report and feature-request forms, and the pull-request checklist. |

## Release, delivery and operations

| Document | What it covers |
|----------|----------------|
| [`release-notes/`](./release-notes/) | The curated notes for each tagged release, one `<tag>.md` per tag (latest published: [`v3.5.0.md`](./release-notes/v3.5.0.md); upcoming: [`v4.0.1.md`](./release-notes/v4.0.1.md)). The Release workflow refuses to publish a tag without its file. |
| [`R2-DELIVERY.md`](./R2-DELIVERY.md) | Runbook for the Cloudflare R2 installer host, the update feed, and the model mirror. |
| [`code-signing.md`](./code-signing.md) | Code signing for the Windows build: Azure Artifact Signing vs OV/EV certificates, what each does (and does not do) for SmartScreen, tokens vs cloud HSM, signing in CI. |
| [`RELEASE_SCREENSHOTS.md`](./RELEASE_SCREENSHOTS.md) | How the README screenshots are generated from the running app, and how to regenerate them. |
| [`TENSORRT_VERIFICATION.md`](./TENSORRT_VERIFICATION.md) | Runbook for verifying the TensorRT path on real hardware before a model family may use it under Auto. |

## Engineering policy

| Document | What it covers |
|----------|----------------|
| [`dependency-security.md`](./dependency-security.md) | Shipped-vs-dev audit policy and the tracked dev-only exceptions. |
| [`qa-testing-strategy.md`](./qa-testing-strategy.md) | The risk-based testing strategy the test layers were built from. Its baseline figures are from 2026-03-13; the strategy itself is current. |

## History (point-in-time records)

These are dated working documents. Treat them as historical references for the
date in the filename, not as authoritative specs: each one opens with a banner
saying so.

- [`archive/`](./archive/) - audits, code reviews, session handoffs and to-do
  snapshots (the April 2026 security, QA, performance and accessibility audits,
  the 2026-06-03 comprehensive audit, and more). The
  [archive index](./archive/README.md) lists each record and the path it used
  to live at.
- [`plans/`](./plans/) - design and implementation plans ([index](./plans/README.md)).
- [`superpowers/`](./superpowers/) - specs, plans, spikes and reviews
  ([index](./superpowers/README.md)). Plans and specs that have fully shipped
  say so, with the pull requests that landed them, in a status line under the
  banner.
- [`competitive-analysis-2026-04.md`](./competitive-analysis-2026-04.md) - the
  April 2026 competitive landscape analysis (dated by month only, so it stays
  outside the dated archive).

---

## Reading order by role

**Using or testing the app**
1. `USER_GUIDE.md`
2. `TROUBLESHOOTING.md` when something does not behave as described
3. `UAT_CHECKLIST.md` for a release-candidate pass

**Joining the team / first-time orientation**
1. `../README.md` (≤ 10 min)
2. `ARCHITECTURE.md` end-to-end (≤ 30 min)
3. `../CONTRIBUTING.md` (set up dev loop)
4. Trace one feature top-to-bottom — see the "Where to start as a new contributor" section in `ARCHITECTURE.md`.

**Adding a new endpoint / IPC channel**
1. `API_ENDPOINTS.md` — find the closest existing channel as a template.
2. Declare the channel in the shared zod contract (`shared/ipcContract.ts`), then `ARCHITECTURE.md §4.4` — make sure your inputs are validated through `security.ts` / `outputRoots.ts`.
3. Update both `API_ENDPOINTS.md` and `api/openapi.json` in the same PR as the implementation.

**Touching the database**
1. `DATABASE_SCHEMA.md §5` — adding a migration.
2. Update the migration history table in `DATABASE_SCHEMA.md §4.2`.
3. Bump `SCHEMA_VERSION` in `backend/db/schema_version.py`.

**Security review**
1. `ARCHITECTURE.md §8` (security model + threat table).
2. `archive/2026-04-18-security-audit.md` (the last formal audit - a historical snapshot).
3. `dependency-security.md` (shipped-vs-dev audit policy + tracked dev-only exceptions).
4. Read `electron/services/security.ts`, `outputRoots.ts`, `secureStore.ts`, `contentSecurityPolicy.ts`, and `backend/middleware/rate_limit.py` + `backend/utils/sanitization.py`.

**Release / packaging**
1. `../BUNDLING.md` and `../DEPLOYMENT.md`.
2. `ARCHITECTURE.md §9 + §11` (build pipeline + release flow diagram).
3. `code-signing.md` and `R2-DELIVERY.md`.
4. `UAT_CHECKLIST.md` before the release goes out.

---

_Maintained alongside the code. If you change a process boundary, schema, or public API, update the matching doc in the same PR. Stale docs are worse than missing docs._
