# Contributing to Vision Studio

Thank you for your interest in contributing to Vision Studio! This guide will help you set up your development environment, run tests, and submit contributions.

Before you start, two documents govern how we work together:

- [**Code of Conduct**](CODE_OF_CONDUCT.md) - what is expected of everyone taking
  part. Note the project-specific clause: this app generates images, and issue
  attachments are public.
- [**Security Policy**](SECURITY.md) - **never report a vulnerability in a public
  issue.** It sets out what counts as one, what is explicitly out of scope, and
  how to disclose privately.

## Table of Contents

- [Development Setup](#development-setup)
- [Running the Application](#running-the-application)
- [Running Tests](#running-tests)
- [Code Style & Conventions](#code-style--conventions)
- [Pull Request Process](#pull-request-process)
- [Issue Reporting](#issue-reporting)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)

---

## Development Setup

### Prerequisites

Install the following software before getting started:

#### Required

- **Node.js `^22.22.2 || ^24.15.0 || >=26`** - [Download](https://nodejs.org/)
  - Verify: `node --version`
  - The range is the `engines` field in `package.json`. It comes from the
    toolchain, not from preference: jsdom 31, Vitest 5 and lint-staged 17 do
    not run on older releases, so `npm test` and the pre-commit hook fail there
  - Node 22 LTS is recommended (`.nvmrc`; `nvm use` picks it up). CI builds and
    tests on that same version (`node-version-file: .nvmrc` in every workflow)
  - npm is included with Node.js. npm 10 (bundled with Node 22) and
    npm 11 both work, and write the same `package-lock.json`. See
    [Dependencies and the lockfile](#dependencies-and-the-lockfile)

- **Python 3.12** - [Download](https://www.python.org/downloads/)
  - Verify: `python --version` or `python3 --version`
  - Required for backend development and AI generation features
  - Every workflow that builds or tests the backend pins 3.12 (the
    `python-version` in `.github/workflows/pr-gate.yml`, `release.yml` and
    `release-mac-linux.yml`), and the hash-locked backend dependencies
    (`backend/requirements/*.txt`, compiled for cp312) install on 3.12 only.
    The torch build they pair with is 2.14.1 (2.14.1+cu132 on Windows/Linux,
    with torch-tensorrt 2.14.0 + TensorRT 11.1 in the release bundle)

#### Optional (GPU Acceleration)

- **NVIDIA driver R580 or newer** - the torch wheels carry their own CUDA 13.2
  runtime, so no CUDA toolkit install is needed, only a recent driver
  - Only required if you want GPU-accelerated image/video generation
  - Turing (RTX 20 / GTX 16) through Blackwell (RTX 50) GPUs; NVIDIA GPU with
    8GB+ VRAM recommended. Older GPUs (GTX 10 and earlier) have no CUDA 13
    kernels and run on the CPU
  - Verify: `nvidia-smi` (should show CUDA Version 13.x or newer)

### Clone and Install

```bash
# Clone the repository
git clone https://github.com/Git-Rocky-Stack/vision-studio.git
cd vision-studio

# Install frontend dependencies
npm install
```

#### Dependencies and the lockfile

- Add, remove or update packages with plain `npm install <pkg>`,
  `npm uninstall <pkg>` or `npm update`, on npm 10 or npm 11. Commit
  `package.json` and `package-lock.json` together.
- `npm ci` is what CI runs; use it for a clean, lockfile-exact install.
- `package.json` carries `"overrides": { "vite": "$vite" }`. Keep it: without
  it npm resolves a vite 8 peer chain that crashes npm 10 with
  `Cannot read properties of null (reading 'edgesOut')`. The full story is in
  `tests/npm-lockfile-resolution.test.ts`, which also guards it.
- The PR gate's **Lockfile** job rewrites the lockfile on npm 10 and fails if
  anything changes, so a lockfile that is out of date with `package.json`
  is caught before merge. To fix one, run `npm install` and commit the result.

Then set up the Python backend in `backend/venv`. `npm run dev` starts the
backend with that venv's Python whenever it exists, so it does not have to be
activated in the shell that runs the app. To run a different interpreter, set
`VISION_STUDIO_PYTHON` to its absolute path (it must exist; UNC paths are
refused). There is no Python-path setting in the app. A backend bundle built by
`npm run build:backend` (in `backend/dist/` or `resources/backend/`) takes
precedence over both: while one exists, `npm run dev` runs it and ignores
`VISION_STUDIO_PYTHON` (`resolveBundledBackendPath()` and
`resolveBackendCommand()` in `electron/services/backendProcess.ts`).

**Any platform, one step** - runs `build-backend.cjs`'s own install steps (the
pinned PyTorch and the hash-locked runtime from `backend/requirements/`) and
finishes with the release build's self-check. On Windows, `setup-python.bat` runs the same
script. Without an NVIDIA GPU it installs the smaller CPU torch wheels. It looks
for a Python 3.12 interpreter through `uv`, then the Windows `py` launcher,
then `python` on `PATH` - on Linux or macOS, where `python` may be missing or
too new, install one with `uv python install 3.12` or use the manual steps.

```bash
node scripts/setup-dev-backend.cjs
```

To run the backend tests too, install `backend/requirements-dev.txt` into the same
venv.

**Or by hand** - the same pins, step by step:

```bash
cd backend
python3.12 -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# PyTorch (pick your platform's lock; <platform> is windows, linux or macos):
# NVIDIA (Windows/Linux):
pip install --require-hashes --no-deps --index-url https://download.pytorch.org/whl/cu132 -r requirements/torch-<platform>-cu132.txt
# No NVIDIA GPU (Windows/Linux):
pip install --require-hashes --no-deps --index-url https://download.pytorch.org/whl/cpu -r requirements/torch-<platform>-cpu.txt
# macOS (Apple Silicon) - PyPI's wheel is the MPS build:
pip install --require-hashes --no-deps -r requirements/torch-macos-pypi.txt

# Everything else the release bundles (server + generation stack), exact and hashed:
pip install --require-hashes --no-deps -r requirements/runtime-<platform>.txt
# Optional, NVIDIA (Windows/Linux) only - the TensorRT runtime the release
# bundles (~2.4 GB on Windows, ~4.6 GB on Linux). Needs the runtime lock first
# (its `tensorrt-cu13` shim builds against the locked setuptools):
pip install --require-hashes --no-deps --no-build-isolation --only-binary torch-tensorrt,tensorrt-cu13-libs,tensorrt-cu13-bindings,dllist --extra-index-url https://pypi.nvidia.com --extra-index-url https://download.pytorch.org/whl/cu132 -r requirements/tensorrt-<platform>-cu132.txt
# Test tooling:
pip install -r requirements-dev.txt
cd ..
```

The locks are compiled from `backend/requirements/runtime.in` and
`build-backend.cjs` (`TORCH_PIN`, `TORCHVISION_PIN`, `TORCH_TENSORRT_PIN`) by
`node build-backend.cjs --lock` (needs `uv`); if they ever disagree with this
page, the locks are right.

### Verify Setup

```bash
# Run type check
npm run typecheck

# Run tests
npm test
```

---

## Running the Application

### Development Mode

Start both frontend and backend in development mode:

```bash
# Start Vite dev server + Python backend (port 5173 + 8000)
npm run dev
```

This command:
- Starts Vite development server on `http://localhost:5173`
- Launches Electron with the React app
- Starts the Python FastAPI backend on `http://localhost:8000`

### Separate Processes

There is no `dev:frontend` / `dev:backend` script - `npm run dev` starts Vite,
which launches Electron through `vite-plugin-electron` (the `electron()` plugin
in `vite.config.ts`), and Electron spawns the backend (the `spawn(...)` call in
`createBackendProcessService`, `electron/services/backendProcess.ts`). To run the
backend yourself instead, start it standalone and tell the shell not to spawn its
own:

```bash
# Terminal 1 - backend only (uvicorn; backend/main.py __main__)
cd backend
VISION_STUDIO_BACKEND_AUTH_TOKEN=<same-token-in-both-terminals> python main.py

# Terminal 2 - shell, using the backend you started
VISION_STUDIO_SKIP_BACKEND=1 \
VISION_STUDIO_BACKEND_EXTERNAL=1 \
VISION_STUDIO_BACKEND_AUTH_TOKEN=<same-token-in-both-terminals> \
npm run dev
```

| Variable | Read at | Effect |
|----------|---------|--------|
| `VISION_STUDIO_SKIP_BACKEND` | `isSkipBackendEnabled()` in `electron/services/backendProcess.ts` (checked by `electron/services/mainProcess.ts` before autostart) | Electron does not autostart a backend child for any value except `0`, `false`, `off`, `no`, or empty, which leave autostart on |
| `VISION_STUDIO_BACKEND_EXTERNAL` | `isExternalBackendEnabled()` in `electron/services/backendProcess.ts` | Probe an out-of-process backend over HTTP so it reads as connected. Any value except `0`, `false`, `off`, `no`, or empty enables it |
| `VISION_STUDIO_BACKEND_AUTH_TOKEN` | `getBackendAuthToken()` in `electron/services/backendAuth.ts`; `BACKEND_AUTH_TOKEN` in `backend/main.py` | **Must match in both terminals.** Otherwise each side mints its own token and every authenticated request fails with HTTP 403 while `/api/health` still succeeds - the app reads as "disconnected" with the backend plainly up. `externalBackendTokenWarning()` logs a warning when external mode is on without it |
| `VISION_STUDIO_BACKEND_HOST` | `get_uvicorn_config()` in `backend/main.py` | Bind address; defaults to `127.0.0.1` |

These are referenced by file and symbol rather than line number, so they stay
findable as the files change.

### Building for Production

```bash
# Build Python backend executable (bundles PyTorch + CUDA)
npm run build:backend

# Fetch the step-preview decoders and build the frontend
node scripts/fetch-preview-decoders.cjs
npm run build

# Package distributable application
npm run package          # Auto-detects platform
npm run package:win      # Windows only
npm run package:mac      # macOS only
npm run package:linux    # Linux only
```

**Output:** the `release/` directory. Windows writes the nsis-web installer to
`release/nsis-web/` and a portable zip to `release/`; macOS writes a `.dmg` and
`.zip`; Linux writes an `.AppImage`. macOS and Linux packages are built in CI
(PyInstaller cannot cross-compile) - see [DEPLOYMENT.md](DEPLOYMENT.md).

### Build Configuration

Approximate sizes, from the release artifacts listed in
[DEPLOYMENT.md](DEPLOYMENT.md#file-sizes):

| Command | Description | Output |
|---------|-------------|--------|
| `npm run build:backend` | PyInstaller one-folder backend bundle -> `resources/backend/` (roughly 30-60 min) | ~6.1 GB on Windows (incl. ~2.4 GB TensorRT) |
| `npm run package:win` | nsis-web installer + portable zip | ~1 MB `Setup.exe` stub, ~4.07 GB `.nsis.7z` app package, ~4.45 GB portable zip |
| `npm run package:mac` | Apple Silicon `.dmg` + `.zip` (CI) | ~622 MB dmg |
| `npm run package:linux` | x64 `.AppImage` (CI) | ~7.26 GB (with TensorRT) |
| `npm run package` | electron-builder for the platform you are on | as above |

See [BUNDLING.md](BUNDLING.md) for detailed bundling options.

---

## Running Tests

Vision Studio uses a comprehensive testing strategy with multiple layers:

### Frontend Tests

```bash
# Run all Vitest tests (unit + component + integration)
npm test

# Watch mode (re-run on file changes)
npm run test:watch

# Run specific test layers
npm run test:unit          # Pure logic, store, Electron services
npm run test:component     # React components (jsdom)
npm run test:integration   # API contracts, workflows, persistence

# What the pre-commit hook runs on staged .ts/.tsx files: typecheck, lint and
# the full Vitest suite (plus the packaging tests for builder/installer/workflow files)
npx lint-staged
```

### End-to-End Tests

```bash
# Playwright E2E tests (headless)
npm run test:e2e

# With visible browser window (debugging)
npm run test:e2e:headed

# Accessibility tests only
npm run test:a11y
```

**Note:** the E2E run builds the app itself. To build it on its own first:
```bash
npm run build
npm run test:e2e
```

### Backend Tests

The backend suite runs under **pytest** (a superset of the `unittest.TestCase`
suites that also collects the pytest-style fixture/monkeypatch tests). Run it
from the `backend/` directory; config lives in `backend/pytest.ini` and tier
auto-tagging in `backend/tests/conftest.py`.

```bash
cd backend
python -m pytest                 # unit + integration tiers (benchmarks excluded)
python -m pytest -m unit         # fast isolated logic only
python -m pytest -m integration  # FastAPI / HTTP-boundary tests only

# Benchmark / model-loading tier (opt-in; needs the GPU/model stack):
python -m pytest tests/benchmarks -o addopts="" -o timeout=0 --benchmark-only
```

> Do **not** use `python -m unittest discover` — it silently skips the
> pytest-style tests (including the security-sanitization and DB-migration
> suites). CI runs `python -m pytest`.

### Test Coverage

This page does not quote test counts: they change with almost every pull
request, and a hard-coded figure is wrong within days. Each command below prints
the current number for its layer.

| Layer | Framework | Count it with |
|-------|-----------|---------------|
| Frontend (unit + component + integration + repo gates) | Vitest 5.1 | `npx vitest run` (summary line: test files and tests) |
| E2E | Playwright 1.66 | `npx playwright test --list` |
| Backend (unit + integration) | pytest | `cd backend && python -m pytest --collect-only -q` |
| Backend (benchmark, opt-in) | pytest-benchmark | `cd backend && python -m pytest tests/benchmarks -o addopts="" -o timeout=0 --benchmark-only --collect-only -q` |

The E2E figure counts every spec Playwright can collect, including the
visual-regression suite. Its baselines are per platform
(`tests/e2e/visual/snapshots/**/<name>--win32.png` and `--linux.png`), and a
comparison is only meaningful against the platform's own file. Run it on Linux
under a virtual display, e.g.
`xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:visual`, after
`npm run build`. After an intended UI change, re-record the baselines on each
platform with `npm run test:visual:update` and review the new images before
committing them. CI never writes baselines: a missing one fails the run, except
the Canvas panel capture, which skips on a platform it was not yet recorded on.

### TypeScript Type Check

```bash
# Verify TypeScript types (no emit)
npm run typecheck
```

---

## Code Style & Conventions

### TypeScript

- **Strict mode enabled** - No `any` types without explicit justification
- **Functional components** - Use hooks, avoid class components
- **Explicit return types** - Required for exported functions

```typescript
// Good
export function formatDate(date: Date): string {
  return date.toLocaleDateString();
}

// Avoid
const formatDate = (date: any) => {
  return date.toString();
};
```

### Tailwind CSS

- **8-point grid system** - All spacing uses multiples of 8px (4px for fine adjustments)
- **Utility-first** - Prefer Tailwind classes over custom CSS
- **Design tokens** - Use `@theme` values from `src/index.css`
- **Design system** - Read [`DESIGN.md`](DESIGN.md) before any UI work: machined
  radii (cards 2px, controls 4px, overlays 8px), one depth layer per surface
  (`.raised-panel`, `.recessed-well`, `.raised-control`, `.btn-chrome`), and
  `.mono-label` for UI labels

```tsx
// Good: uses the depth layer and type classes from src/index.css
<div className="raised-panel flex flex-col gap-2 p-4">
  <h2 className="type-section text-text-primary">
    Title
  </h2>
</div>
```

### Component Naming

| Type | File Name | Component Name | Example |
|------|-----------|----------------|---------|
| Components | `PascalCase.tsx` | `PascalCase` | `Button.tsx` → `export function Button()` |
| Utilities | `camelCase.ts` | `camelCase` | `formatUtils.ts` → `export function formatBytes()` |
| Constants | `camelCase.ts` | `UPPER_CASE` | `strings.ts` → `export const UI_STRINGS` |
| Hooks | `useSomething.ts` | `useSomething` | `useReducedMotion.ts` → `export function useReducedMotion()` |

### State Management (Zustand)

```typescript
// One store, built from slices: each src/store/slices/*Slice.ts exports its
// initial state and an actions factory, and src/store/appStore.ts spreads
// them all into a single persisted create() call (types in appStore.types.ts).
export const exampleInitialState = {
  isLoading: false,
};

export function createExampleActions(set: AppSet, _get: AppGet) {
  return {
    setLoading: (isLoading: boolean) => set({ isLoading }),
  };
}

// Reading several fields: one selector, wrapped in useShallow
// (import { useShallow } from 'zustand/react/shallow')
const { activeTab, setActiveTab } = useAppStore(
  useShallow((s) => ({ activeTab: s.activeTab, setActiveTab: s.setActiveTab })),
);
```

### Commit Message Format

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat` - New feature
- `fix` - Bug fix
- `docs` - Documentation only
- `style` - Formatting, no code change
- `refactor` - Code restructuring, no behavior change
- `test` - Adding or updating tests
- `chore` - Maintenance, config changes

**Examples:**
```
feat(generate): Add batch processing for multiple images
fix(a11y): Resolve color contrast issues in SettingsPanel
docs(readme): Update installation instructions for macOS
refactor(store): Simplify prompt state management
```

---

## Pull Request Process

### Branch Naming

Use descriptive branch names with prefixes:

```
feature/add-batch-processing      # New features
fix/contrast-issues                # Bug fixes
chore/update-deps                  # Maintenance
test/add-tooltip-tests             # Test additions
docs/update-api-docs               # Documentation
```

### PR Title Format

Keep PR titles under 70 characters, following the same format as commits:

```
feat(editor): Add layer blending modes
fix(generate): Resolve WebSocket connection timeout
```

### Required Checks

All PRs must pass the [PR Gate](.github/workflows/pr-gate.yml) jobs:

- **TypeScript** - `npm run typecheck`
- **ESLint** - `npm run lint` (zero warnings)
- **Production Build** - `npm run build`
- **Lockfile** - `package-lock.json` matches `package.json` under npm 10
- **Dependency Audit** - `npm run audit:prod`
- **Frontend Tests** - `npm test` (all Vitest layers)
- **Backend Tests** - `python -m pytest`, plus `pip-audit` on the locked runtime
- **Windows Tests** - `npm test` again on Windows, then the desktop specs that
  open the app and use it (generate, batch and accessibility)

The other E2E specs, the screenshot comparisons among them, are not part of the
gate; run `npm run test:e2e` yourself for UI changes.
The pre-commit hook (lint-staged) runs typecheck, lint and the full Vitest
suite whenever you commit a `.ts` or `.tsx` file.

### Review Expectations

- **Respond to feedback** within 48 hours
- **Mark conversations** as resolved after addressing
- **Request re-review** after making significant changes
- **Keep PRs focused** - One feature/fix per PR

### Before Submitting

```bash
# Run full QA checklist
npm run typecheck
npm test
npm run test:e2e

# Verify no console errors in dev mode
npm run dev
```

---

## Issue Reporting

### Bug Reports

Use the GitHub issue template or include:

```markdown
**Describe the bug**
Clear description of what went wrong.

**To Reproduce**
Steps to reproduce:
1. Go to '...'
2. Click on '...'
3. See error

**Expected behavior**
What should have happened.

**Screenshots**
If applicable, add screenshots.

**Environment:**
- OS: [e.g., Windows 11]
- Node: [e.g., v22.22.2]
- Python: [e.g., 3.12.8]
- GPU: [e.g., RTX 4070]
- App Version: [e.g., 4.0.5]

**Logs**
```
Paste relevant logs from console or backend.
```

**Additional context**
Any other details.
```

### Feature Requests

```markdown
**Is your feature request related to a problem?**
Describe the pain point (e.g., "I'm frustrated when...").

**Describe the solution you'd like**
Clear description of desired functionality.

**Describe alternatives you've considered**
Other approaches you thought about.

**Use case**
Who would use this? How often?

**Additional context**
Mockups, examples, or references.
```

### Where to Report

- **Bugs** - [GitHub Issues](https://github.com/Git-Rocky-Stack/vision-studio/issues)
- **Security** - Email: security@vision-studio-x.com, or open a
  [private advisory](https://github.com/Git-Rocky-Stack/vision-studio/security/advisories/new).
  Never use public issues - see [SECURITY.md](SECURITY.md) for scope and disclosure timelines
- **Questions** - [Discussions](https://github.com/Git-Rocky-Stack/vision-studio/discussions)

---

## Questions?

- Check the [README](README.md) for general information
- Read [`docs/INDEX.md`](docs/INDEX.md) to find the right technical document — start with [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the system overview, [`docs/API_ENDPOINTS.md`](docs/API_ENDPOINTS.md) for IPC + REST + WebSocket, and [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) for the SQLite schema
- See [BUNDLING.md](BUNDLING.md) for Python bundling details
- Review existing [issues](https://github.com/Git-Rocky-Stack/vision-studio/issues) for similar problems

Thank you for contributing to Vision Studio.
