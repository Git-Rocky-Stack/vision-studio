# Vision Studio - System Architecture

> Version: tracks `package.json` (currently **4.0.4**)
> Audience: contributors, integrators, security reviewers
> Companion docs: [`API_ENDPOINTS.md`](./API_ENDPOINTS.md), [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md), [`api/openapi.json`](./api/openapi.json)

Vision Studio is a local-first, Electron-shelled desktop app that drives an out-of-process Python (FastAPI + PyTorch) backend for AI image and video generation. This document is the canonical map of how the three processes are wired together, where state lives, and where the trust boundaries are.

---

## 1. Process model

```mermaid
graph TB
    subgraph User["User Machine"]
        subgraph Renderer["Renderer Process - chromium sandbox<br/>contextIsolation: true · nodeIntegration: false"]
            UI["React 19 UI<br/>Vite 8 dev server :5173 (dev)<br/>file:// (prod)"]
            Store["Zustand store<br/>debounced persist (400 ms)"]
            Dock["panel layout<br/>(DockviewLayout)"]
        end

        subgraph Main["Electron Main Process - Node.js<br/>electron 45"]
            IPC["ipcMain handlers<br/>(mainIpc + ipc-handlers/generation)"]
            SecStore["electron-store<br/>(safeStorage encrypted)"]
            Spawn["BackendProcessService<br/>spawns + supervises Python"]
            WSClient["WebSocket client<br/>ws→ backend /ws"]
            Notif["System notifications"]
        end

        subgraph Backend["Python Backend - FastAPI / Uvicorn :8000<br/>localhost-only bind"]
            REST["REST routers<br/>main + edit + retrieval + comfy"]
            JobMgr["JobManager<br/>(thread-safe; history in SQLite)"]
            ModelMgr["ModelManager<br/>(catalog + disk scan)"]
            DLM["Foundry DownloadManager"]
            DG["DirectGenerator<br/>diffusers / torch"]
            DVG["DirectVideoGenerator<br/>diffusers / torch"]
            CC["ComfyUIClient (optional)"]
            DB[("SQLite<br/>vision_studio.db")]
            FS[("Outputs / Models<br/>(filesystem)")]
        end

        subgraph External["Optional external services"]
            Comfy["ComfyUI :8188"]
            OR["OpenRouter REST API<br/>(BYO API key per account)"]
            HFI["HuggingFace Inference Providers<br/>(BYO token per account)"]
            VSM["Vision Studio model server<br/>(models.vision-studio-x.com)"]
            HF["HuggingFace model hub"]
        end
    end

    UI -- "window.electron.* (preload contextBridge)" --> IPC
    Store -- "persist" --> Browser["IndexedDB<br/>(localStorage fallback)"]
    IPC -- "axios HTTP + x-vision-studio-token" --> REST
    WSClient -- "ws + x-vision-studio-token header" --> REST
    UI -- "media loads: /outputs/* (no token)" --> REST
    REST --> JobMgr
    REST --> ModelMgr
    REST --> DLM
    JobMgr --> DG
    JobMgr --> DVG
    JobMgr -- "when connected" --> CC
    DG --> FS
    DVG --> FS
    ModelMgr --> FS
    DLM --> FS
    REST --> DB
    CC -- "HTTP + WS" --> Comfy
    IPC -- "axios direct (BYO key)" --> OR
    IPC -- "@huggingface/inference (BYO token)" --> HFI
    DLM -- "setup models" --> VSM
    DLM -- "fallback, OpenPose, other models" --> HF
    Notif -- "OS toast" --> User

    classDef boundary stroke-dasharray: 4 3, stroke-width:2px;
    class Renderer,Main,Backend boundary;
```

Three OS processes, never co-mingled:

| Process | Runtime | Trust | Lifetime |
|---------|---------|-------|----------|
| **Renderer** | Chromium + V8 (sandboxed) | UNTRUSTED - handles user input | per `BrowserWindow` |
| **Main** | Node.js (Electron 45) | TRUSTED - file system, OS, processes | app lifetime |
| **Backend** | CPython 3.12 (PyInstaller-frozen in prod) | TRUSTED - GPU, torch, downloads | child of Main; auto-restart on settings change |

API calls from the renderer never go to the backend directly: they are brokered through `ipcMain.handle(...)` in the Main process, which adds the auth token. The one direct path is media: the renderer loads `/outputs/*` images and videos from `http://localhost:8000` (`src/components/ui/MediaPreview.tsx`, `src/features/assets/assetRecords.ts`; the CSP allows `img-src` from localhost), and `/outputs/*` needs no token.

---

## 2. Source layout

```
vision-studio/
├── electron/                        # Main + preload (TypeScript, ESM)
│   ├── main.ts                      # Bootstrap: createMainProcessServices + lifecycle
│   ├── preload.ts                   # contextBridge.exposeInMainWorld('electron', buildElectronApi())
│   ├── ipc-guard.ts                 # Loaded FIRST - guards ipcMain registrations
│   ├── ipc-handlers/
│   │   ├── ipcHandle.ts             # handleIpc: sender check, zod validation, reply envelope
│   │   ├── generation.ts            # Backend proxy, OpenRouter + HF routing, models, provisioning
│   │   └── hostedJobStore.ts        # In-process job store for OpenRouter / HF jobs (+ run*Job.ts runners)
│   └── services/                    # Composable main-process services (DI)
│       ├── mainProcess.ts           # Composition root
│       ├── mainIpc.ts               # App, settings, accounts, assets, backend, updater IPC
│       ├── mainWindow.ts            # BrowserWindow lifecycle
│       ├── backendProcess.ts        # spawn/restart/health-check Python
│       ├── backendAuth.ts           # x-vision-studio-token mint + headers
│       ├── secureStore.ts           # electron-store + safeStorage wrapper
│       ├── outputRoots.ts           # Managed output dir whitelist
│       ├── settings.ts              # AppSettings + restart triggers
│       ├── userAccounts.ts          # Multi-account preferences (OpenRouter etc.)
│       ├── openRouter.ts            # OpenRouter API client
│       ├── security.ts              # URL/path/openable-file validation, safe renderer errors
│       ├── refusalCopy.ts           # The app's copy for each backend refusal code
│       ├── pathGrants.ts            # One-time grants for picker-chosen paths
│       ├── downloadTokens.ts        # Hub download tokens + the auth:* IPC
│       ├── contentSecurityPolicy.ts # CSP header injection
│       └── updater.ts               # Update check: 15 s after launch, then every 4 h
│
├── shared/                          # Code both Main and renderer import
│   ├── ipcContract.ts               # IPC_CONTRACT (zod), IPC_BRIDGE, IPC_PUSH_BRIDGE, ElectronAPI
│   ├── ipcTypes.ts                  # IPC result and payload types (AppSettings, JobResponse, ...)
│   └── resolveRoute.ts, providerRouting.ts, retrieval.ts, ...
│
├── backend/                         # Python FastAPI server
│   ├── main.py                      # FastAPI app, lifespan, REST + WS
│   ├── api/                         # APIRouters mounted under /api/v1/*
│   │   ├── edit.py
│   │   ├── retrieval.py
│   │   └── comfy_graph.py
│   ├── schemas/                     # Pydantic request/response models (edit, retrieval)
│   ├── services/                    # Domain services (retrieval/)
│   ├── edit_tools/                  # Edit engine behind /api/v1/edit (u2net, Real-ESRGAN, GFPGAN)
│   ├── foundry/                     # Model catalog, registry, fit, downloads, acceleration
│   ├── guided/                      # ControlNet, IP-Adapter and guided-pass plumbing
│   ├── preview/                     # Tiny-VAE step previews
│   ├── middleware/rate_limit.py     # slowapi limiter + handler
│   ├── db/
│   │   ├── migrate.py               # version-numbered migration runner
│   │   ├── schema_version.py        # SCHEMA_VERSION constant + r/w
│   │   └── migrations/              # 001_initial_schema.py, 002_persist_jobs.py
│   ├── utils/                       # job_manager, job_store, model_manager, comfy_*,
│   │                                # direct_generator, direct_video_generator,
│   │                                # image_ops, prompt_service, sanitization,
│   │                                # media_paths, refusals, log_redaction
│   ├── tests/                       # pytest suites (§10 names the count command)
│   ├── pytest.ini                   # testpaths, pythonpath, benchmark exclusion
│   ├── requirements.txt
│   ├── requirements/                # hash-locked dev / runtime locks per platform
│   └── main.spec                    # PyInstaller spec
│
├── src/                             # React renderer (TypeScript)
│   ├── App.tsx                      # Top-level shell + global keybinds
│   ├── main.tsx                     # ReactDOM.createRoot
│   ├── pages/                       # One panel per workspace tab
│   ├── components/                  # 20 component categories (canvas, edit, …)
│   ├── features/                    # Domain logic per area (assets, generate, …)
│   ├── store/
│   │   ├── appStore.ts              # Zustand root store (slices composed in create<AppState>())
│   │   ├── debouncedPersistStorage.ts # Coalesces persisted-state writes (400 ms)
│   │   ├── indexedDbStorage.ts      # IndexedDB persist backend + localStorage migration
│   │   ├── appStore.types.ts        # AppState shape
│   │   └── slices/                  # 16 feature slices
│   ├── hooks/                       # Cross-cutting hooks
│   ├── types/                       # Domain TypeScript types
│   └── utils/
│       └── electronBridge.ts        # getElectronBridge() - the only safe way to
│                                    # reach window.electron on a mount path
│
├── tests/                           # Vitest integration + repo gates, Playwright E2E
│   ├── e2e/                         # Playwright specs + fixtures + page objects
│   ├── integration/                 # API contracts, store persistence
│   └── support/                     # Test-only helpers (never imported by src/)
└── docs/                            # ← you are here
```

---

## 3. Frontend (renderer)

### 3.1 Stack

| Layer | Choice | Notes |
|-------|--------|-------|
| Framework | **React 19** | Concurrent renderer, function components only |
| Build | **Vite 8** + `@vitejs/plugin-react` | HMR in dev; static `dist/` in prod |
| Routing | - | No router: tab and view switching is store state (`activeTab`, `centerView`) |
| Workspace | Custom panel layout | `src/components/layout/DockviewLayout.tsx` + `layoutPresets.ts`: a per-tab centre view with resizable side and bottom docks. The `Dockview*` component names are historical - the `dockview` library is not a dependency |
| State | **Zustand 5** + `useShallow` | One root store; sliced by feature |
| Persist | `zustand/middleware/persist` + `src/store/debouncedPersistStorage.ts` | Whitelisted, capped fields, written at most once per 400 ms (see below) |
| Styling | **Tailwind CSS v4** + `tailwind-merge` | Token-driven theme, dark/light/system |
| Anim | **Framer Motion 15** | Reduced-motion friendly |
| Drag | `@dnd-kit/core` + `@dnd-kit/sortable` | Timeline + asset library |
| Canvas | **Konva** + **react-konva** | Edit panel canvas + transforms |
| Virtual | `@tanstack/react-virtual` | Asset grids + timeline tracks |
| Floating | `@floating-ui/react` | Tooltips, popovers, menus |
| Icons | none | Word labels in the mono instrument label (DESIGN.md, Iconography) |
| Net | **axios 1** | Used in `electron/` only - renderer talks via IPC |

### 3.2 State architecture

`src/store/appStore.ts` composes 16 slices into one Zustand store:

| Slice | Owns |
|-------|------|
| `uiSlice` | Tabs, modes, sidebars, theme preference, dock layout |
| `projectSlice` | Active `Project`, scenes, characters, region locks |
| `generationSlice` | Active jobs, queue, drafts, batch results, asset library |
| `generationPreviewSlice` | Live preview frames, comparison state |
| `editSlice` | Layers, history, image adjustments (undo/redo) |
| `iterationSlice` | Iteration nodes/branches/comparison |
| `collectionsSlice` | Collections, smart queries, tagging mode |
| `mediaTimelineSlice` | Imported media + retake takes |
| `pipelineSlice` | Multi-step generation pipelines + executions |
| `promptStudioSlice` | Prompt templates + composition layers |
| `timelineSlice` | Sequences, tracks, clips, transitions, beats |
| `workflowSlice` | Workflow graph + runs |
| `modelsSlice` | Foundry catalog, downloads, library roots, Hub search |
| `provisioningSlice` | First-run starter-set status and whether the overlay was dismissed |
| `accelerationSlice` | Acceleration settings and the last applied readout |
| `batchQueueSlice` | The Batch panel's prompt queue, seed strategy and per-prompt outcomes (session state, never persisted) |

Persistence is opt-in per field (see `appStore.ts` `buildPersistedAppState`, memoized by `createMemoizedPartialize`) and capped - e.g. `promptHistory.slice(0, 50)`, `assetLibrary.slice(0, 500)`. This keeps the persisted payload bounded as users iterate on prompts.

Built-ins always load from the shipped code, so a fix to one reaches every install: `mergePersistedPipelines` restores the read-only built-in pipelines from `pipelineSlice` (a built-in an older build saved with edits is kept as the user's "(edited)" copy), and a built-in workflow stores its graph only once the user changes its nodes or edges (`restoreStoredWorkflows`). Workflow runtime state (`workflowRuntimeById`) is not persisted, and a run the restart cut off loads as failed. Canvas edit layers and their animation keyframes are a per-session edit and are not persisted.

Writes are debounced (since 3.5.0). The persist middleware's storage is `createDebouncedJSONStorage` (`src/store/debouncedPersistStorage.ts`): it keeps only the latest value per key and writes it once, `DEFAULT_PERSIST_DEBOUNCE_MS` (400 ms) after the last update, instead of re-serializing the whole partialized state on every `set()`. Pending writes are flushed on `pagehide`, `beforeunload` and `visibilitychange` to hidden, and the storage's own `flush()` writes immediately; a read straight after a write sees the pending value. The browser storage underneath is whatever `getPersistStorage` in `appStore.ts` returns: IndexedDB (database `vision-studio`, object store `persist`, `src/store/indexedDbStorage.ts`) wherever it exists, which moves a legacy `localStorage` copy across on first read, else `localStorage`, else memory (node and jsdom test runs). With IndexedDB hydration is asynchronous, so `main.tsx` waits on `whenAppStoreHydrated()` before the first render.

### 3.3 Renderer ↔ main contract

The renderer NEVER imports `electron`, `fs`, `path`, or `child_process`. It only sees `window.electron`, built by `buildElectronApi()` in `electron/preload.ts` and exposed via `contextBridge.exposeInMainWorld('electron', buildElectronApi())`. `shared/ipcContract.ts` is the single source of truth: `IPC_CONTRACT` gives every invoke channel a zod request schema and a result type, `IPC_BRIDGE` / `IPC_PUSH_BRIDGE` map each `window.electron` method to its channel, and the `ElectronAPI` type is derived from them (the preload re-exports it). Every reply crosses the bridge as an `IpcEnvelope`; the preload unwraps it and turns a failure into a rejected promise (`IpcBridgeError`).

Top-level namespaces on `window.electron`:

- `app` - version, paths, open external/path
- `dialog` - folder/media/save pickers (a picked folder or media file earns a one-time grant)
- `settings` - typed `AppSettings` get/update (there is no generic `store` namespace and no settings reset)
- `accounts` + `openrouter` - multi-account preferences and OpenRouter API client
- `assets` - import/readDataUrl/saveDataUrl/export/exportMany/delete/reveal/clear-cache
- `generation` - image/video/timeline/batch/enhance/negative-prompt/crop/extract-frame/`editImage` + status/cancel/onProgress/onStepImage
- `director` - AI Director retrieval index: sync, clear, stats
- `workflow` - `runGraph` for an imported ComfyUI graph, and `listComfyCheckpoints` for the connected ComfyUI server's checkpoint names
- `system` - GPU + backend info (one call combines both)
- `hardware` - hardware profile used for model fit
- `models` - Foundry catalog, downloads, library roots, Hub search, consent, conversion
- `provisioning` - first-run starter set: status, start, pause, resume, cancel, reverify
- `auth` - Hugging Face and CivitAI download tokens (held in Main, kept across launches encrypted with `safeStorage`, never returned)
- `notifications` - `notify(type, payload)` (gated by user settings)
- `backend` - start/status + onStatusChange
- `updater` - status, check, download, install + onStatus

Four push channels wrap `ipcRenderer.on(...)` and return an unsubscribe function: `generation.onProgress` (`generation:progress`), `generation.onStepImage` (`generation:step-image`), `backend.onStatusChange` (`backend:status-changed`) and `updater.onStatus` (`updater:status`).

### 3.4 Top-level UI flow

```mermaid
flowchart LR
    boot["main.tsx"] --> app["App.tsx"]
    app --> header["Header"]
    app --> dock["DockviewLayout"]
    app --> frp["FirstRunProvisioning overlay"]
    dock --> full["Full-width tabs"]
    full --> assets["AssetsPanel"]
    full --> coll["CollectionsPage"]
    full --> foundry["FoundryPage"]
    full --> settings["SettingsPanel (includes UserGuidePage)"]
    dock --> left["Left dock: DockviewSettingsPanel"]
    left --> generate["GeneratePanel"]
    left --> quick["QuickGeneratePanel"]
    left --> batch["BatchPanel"]
    left --> templates["TemplatesPanel"]
    left --> story["StoryboardPanel"]
    dock --> center["Center view"]
    center --> canvas["EditCanvas on the Canvas tab, else Canvas"]
    center --> viewer["WorkbenchViewer"]
    center --> wf["WorkflowWorkbench"]
    center --> launch["LaunchpadPanel"]
    dock --> panels["Dock panels: layers, gallery, boards, iteration, composition preview, timeline"]
```

`App.tsx` wires seven lifecycle effects:

1. **Global keybinds** - `?` toggles `KeyboardShortcuts` overlay; Ctrl/Cmd+Z routes to `appStore.undo()`, and Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z to `redo()` (text fields and an open modal keep their own keys).
2. **Background tagging** - `startBackgroundTagging` tags queued assets in one pass once the app is idle.
3. **AI Director corpus sync** - when `settings.aiDirector.enabled`, sends prompt history, favorites, the asset library and batch results to `electron.director.syncCorpus` once on startup.
4. **System info polling** - calls `electron.system.getInfo()` and `electron.backend.getStatus()` on mount, then every 30 s, plus an `onStatusChange` subscription so a backend restart triggers an immediate refresh.
5. **Theme sync** - applies the saved theme (and follows the OS theme for `system`).
6. **Generation progress** - `startJobProgressBridge` (`src/features/jobs/progressBridge.ts`) validates each `generation:progress` push and applies only live updates through `updateJob`; a terminal status is left to the job's watcher, which fetches the full status with its result and settles the job once.
7. **Model list** - `loadModels()` runs each time the backend connects.

---

## 4. Main process (Electron)

### 4.1 Composition root

`electron/main.ts` is intentionally thin. It instantiates `createMainProcessServices(...)` from `electron/services/mainProcess.ts`, which wires every collaborator, then registers the two `auth:*` handlers with `registerDownloadTokenIpc` (`electron/services/downloadTokens.ts`). That service keeps the Hugging Face and CivitAI download tokens encrypted with `safeStorage` across launches and restores them in `start()`, after the app is ready, since `safeStorage` cannot decrypt before the ready event on Windows and Linux:

```mermaid
graph LR
    Boot["main.ts"] --> CMS["createMainProcessServices()"]
    CMS --> SS[secureStore]
    CMS --> OR2[outputRoots]
    CMS --> UA[userAccounts]
    CMS --> DT[downloadTokens]
    CMS --> ORS[openRouterService]
    CMS --> HFS[huggingFaceInferenceService]
    CMS --> MW[mainWindow]
    CMS --> BP[backendProcess]
    CMS --> CGHS[configureGenerationHandlerServices]
    CMS --> UPD[updaterService]
    CMS --> RIH[registerMainIpcHandlers]
    CMS --> SGH[setupGenerationHandlers]
    CMS --> RCSP[registerContentSecurityPolicy]
```

This dependency-injected design is what keeps every `services/*.ts` testable in isolation - see the `*.test.ts` files alongside each service.

### 4.2 IPC contract

Every channel, its request schema and its result type are declared once in `shared/ipcContract.ts`, and every handler is registered through `handleIpc` (`ipc-handlers/ipcHandle.ts`), which refuses a sender frame that is not the app's own top-level renderer page (`ipcSenderPolicy.ts`), validates the arguments against the channel's zod schema, and wraps the reply in an `IpcEnvelope`. Three registration sites:

1. **`services/mainIpc.ts`** - the app, dialog, settings, accounts, openrouter, assets, notifications, system, backend and updater channels.
2. **`ipc-handlers/generation.ts`** - the generation, models, director, provision, hardware, `workflow:run-graph` and `workflow:comfy-checkpoints`, plus the OpenRouter and Hugging Face routes and the backend WebSocket client. It forwards two push events, `generation:progress` and `generation:step-image` (`backendWsRouting.ts`).
3. **`services/downloadTokens.ts`** (`registerDownloadTokenIpc`, called by `main.ts`) - the two `auth:*` channels.

The other two push events come from `backendProcess.ts` (`backend:status-changed`) and `updater.ts` (`updater:status`).

`electron/ipc-guard.ts` is loaded **first** in `main.ts` - before any module that may register an `ipcMain.handle`. It rejects duplicate handler registration so a stale or stray handler can never silently shadow the real one, and it refuses any listener not built by `handleIpc`, so no handler can bypass the contract's sender check, input validation and sanitized error envelope. This is one of the rare cases in this codebase where load order is load-bearing; do not move that import.

### 4.3 Backend supervision

`backendProcess.ts` is the single owner of the Python child process:

- In **dev**, runs `backend/dist/VisionStudio-Backend/VisionStudio-Backend[.exe]` (fresh PyInstaller output) or `resources/backend/VisionStudio-Backend[.exe]` if a built backend exists; otherwise spawns `main.py` in `backend/` with the interpreter named by `VISION_STUDIO_PYTHON` (an absolute path to an existing file; UNC paths are refused), else `backend/venv`'s Python when that venv exists, else `python`. There is no Python-path setting in the app; the environment variable is the only override.
- In **prod**, spawns the PyInstaller **one-folder** backend that electron-builder copies to `<resources>/backend/` (`VisionStudio-Backend[.exe]` + `_internal/`, run in place; `extraResources`; path: `backendProcess.getBundledBackendPath()`). On Windows/Linux it carries CUDA 13.2 torch 2.14.1 and the TensorRT runtime; on macOS the MPS build. [`BUNDLING.md`](../BUNDLING.md) describes the bundle's layout.
- Mints a per-launch auth token via `backendAuth.ts`, sets it as `VISION_STUDIO_BACKEND_AUTH_TOKEN` in the child env, and passes it on every HTTP request and on the WebSocket upgrade in the `x-vision-studio-token` header (the backend no longer accepts a `?token=` query). Before trusting the port it verifies `GET /api/handshake` (an HMAC proof of the token). The token never reaches the renderer.
- Polls `GET /api/handshake` on `127.0.0.1:8000` every second, for up to 5 minutes (`BACKEND_STARTUP_TIMEOUT_MS`), until the proof verifies (`awaitStartup` → `waitForBackendReady` in `backend.ts`); shows a "Backend Not Started" dialog if the backend fails to start.
- Refuses to talk to a port it does not own: if another program holds port 8000, the app reports "Port 8000 is in use by another application" instead of sending it requests (and the token).
- Restarts a crashed backend automatically, with a backoff of 2 s, 4 s and so on up to 30 s, and stops retrying after 3 crashes within 5 minutes.
- Restarts on settings changes that affect backend behavior (`shouldRestartBackend(prev, next)` in `settings.ts`; today only a `defaultOutputPath` change, because the backend learns its output folder at spawn time).
- Kills the child on `window-all-closed` and `before-quit` to guarantee no orphaned Uvicorn process.

The app is single-instance: a second launch focuses the existing window instead of starting another app and backend. Installing or updating closes a running Vision Studio and its backend first (interactive installs ask before they do), and installing a downloaded update from the app asks for confirmation while generations are running.

**Backend lifecycle environment variables** (advanced / dev / CI use):

| Variable | Effect |
|----------|--------|
| `VISION_STUDIO_PYTHON` | Development only: the Python interpreter that runs `backend/main.py` when no built backend exists. Must be an absolute path to an existing file; UNC paths are refused. Replaces the removed `pythonPath` setting. |
| `VISION_STUDIO_DISABLE_UPDATES` | `1` turns the update check off entirely (`updater.ts`). |
| `VISION_STUDIO_ENABLE_MAC_UPDATES` | macOS builds are ad-hoc signed, so auto-update is off on macOS unless this is `1`. |
| `VISION_STUDIO_BACKEND_HOST` | Host the FastAPI backend binds to. Defaults to loopback `127.0.0.1`; set to `0.0.0.0` only for deliberate LAN/debug exposure. Read in `backend/main.py`. |
| `VISION_STUDIO_SKIP_BACKEND` | When set (truthy), the app does **not** spawn the bundled Python backend (`mainProcess.start()`). Used by E2E so a test can manage the backend itself. |
| `VISION_STUDIO_BACKEND_EXTERNAL` | When set (truthy), `getSystemInfo()` probes the backend over HTTP **even though the app did not spawn it** - so a manually-run (`python main.py`) or test-mocked backend is detected as connected. Pairs with `VISION_STUDIO_SKIP_BACKEND`. Opt-in; off by default. **In this mode you must set the same `VISION_STUDIO_BACKEND_AUTH_TOKEN` in both this app and the external backend** - otherwise each process mints its own token and authenticated requests fail with HTTP 403 (the app logs a `[backend-auth]` warning at startup and reads as disconnected). |
| `VISION_STUDIO_BACKEND_AUTH_TOKEN` | Shared per-launch auth token for the local backend. When the app **spawns** the backend it generates this and injects it into the child env automatically (`backendAuth.ts` → `buildBackendEnvironment`). When the backend runs **externally**, set it yourself to the *same* value in both processes. If unset on a bare `python main.py`, the backend fails closed by generating an ephemeral token (never logged) rather than disabling auth, so a manual caller must set it first. |

### 4.4 Trust boundary enforcement

`security.ts`:

| Function | Purpose |
|----------|---------|
| `isSafeExternalUrl(url)` | Allows `http:` and `https:` only; rejects `mailto:`, `javascript:`, `file:` and custom schemes |
| `isSafePythonCommand(command)` | Vets the dev interpreter command (`VISION_STUDIO_PYTHON`): no UNC / device path, no shell metacharacters, and the file name must be a Python interpreter's |
| `isOpenablePath(path, isDirectory)` | `app:open-path` opens a folder, or a file whose extension is on `OPENABLE_FILE_EXTENSIONS` (media types plus `.pdf`, `.txt`, `.json`, `.md`) - never an executable |
| `resolveSafeExportDestination(dest, allowedRoots)` | Confines export targets to desktop/documents/downloads/pictures/videos (deliberately not the whole home folder) |
| `toSafeRendererError(error, fallback)` | Never forwards backend text: shows the app's copy for an allow-listed refusal code (`refusalCopy.ts`, mirrored by the `REFUSAL_CODES` in `backend/utils/refusals.py`) and the caller's generic message otherwise |

There is no generic store IPC any more (the `store:*` channels and `isAllowedStoreKey` were removed): the renderer reaches `electron-store` only through typed channels.

`outputRoots.ts`:

| Function | Purpose |
|----------|---------|
| `resolveManagedAssetPath(assetPath)` | Resolves `/outputs/...` and bare paths against the managed output roots; throws if escaping |
| `getManagedOutputRoots()` | Returns the set of accepted roots: bundled outputs dir + user-configured + remembered |
| `rememberOutputRoot(root)` | Records a new managed root after a settings change so old assets remain reachable |

Renderer-supplied paths to read, open or export pass through `resolveManagedAssetPath` or `resolveSafeExportDestination` before any `fs.*` call, and opening an executable is refused. Two inputs are instead trusted only when the Main process produced them in a native picker (`pathGrants.ts`: a one-time grant, valid for 10 minutes, never for a UNC or device path): the source paths of `assets:import-files` (from `dialog:select-media-files`; each must also have a supported image, video or audio extension before it is copied into `<outputRoot>/imports/`), and a new output folder in `settings:update` (from `dialog:select-folder`), since the output folder bounds where delete and export may act.

`secureStore.ts` encrypts the whole `electron-store` file with a random key and keeps that key encrypted by `safeStorage`. On a system without OS encryption the store stays plaintext and logs a warning. Settings that can never be read again (a damaged file, or a key the working keychain no longer opens) are kept aside and replaced by the defaults. Any other failure to unlock the key throws `SettingsLockedError` and changes nothing on disk; `createServicesOrAsk` (`mainProcess.ts`) then asks whether to try again, start with the defaults, or quit. BYOK secrets (OpenRouter keys and Hugging Face account tokens) are encrypted again with `safeStorage` in `userAccounts.ts`, which refuses to store them when OS encryption is unavailable.

### 4.5 OpenRouter integration

`openRouter.ts` is a typed client for the [OpenRouter](https://openrouter.ai) REST API. It supports two routes:

- **Prompt enhancement / negative-prompt suggestion** - used when the active account's `promptEnhancementProvider === 'openrouter'`.
- **Still-image generation** - used when `imageGenerationProvider === 'openrouter'`. Generated images are written to `<outputRoot>/openrouter/YYYY-MM-DD/<jobId>-<n>.<ext>` and surfaced as if they came from a local job.

OpenRouter jobs run **entirely in the Main process**. They get their own job IDs (`openrouter-image-<uuid>`), their own in-memory job store (`openRouterImageJobStore`, from `createOpenRouterImageJobStore` over the shared `createHostedJobStore`, `ipc-handlers/hostedJobStore.ts`), and they emit `generation:progress` events themselves - the renderer cannot tell whether a job is local or routed. The Python backend is bypassed for these flows.

If the OpenRouter account is misconfigured for a particular request (no key, no model, ControlNet/inpaint inputs which OpenRouter doesn't support yet) the handler returns a structured `{ success: false, error }` rather than failing silently.

---

## 5. Backend (FastAPI + PyTorch)

### 5.1 App composition

`backend/main.py` builds the FastAPI app at import time:

```python
app = FastAPI(
    title="Vision Studio API",
    version=APP_VERSION,                                  # backend/version.py
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.state.limiter = limiter                                # slowapi
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)

@app.middleware("http")
async def require_local_auth_token(request, call_next): ...   # x-vision-studio-token

@app.middleware("http")
async def log_requests(request, call_next): ...               # request_id + duration

app.add_middleware(CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], ...)

# Added last, so it runs first: a refused Host never reaches CORS or a route.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_backend_hosts())

app.mount("/outputs", StaticFiles(directory=OUTPUT_DIR), name="outputs")

app.include_router(edit_router)         # /api/v1/edit/*
app.include_router(retrieval_router)    # /api/v1/retrieval/*
app.include_router(comfy_graph_router)  # /api/v1/comfy/*
```

Notable invariants:

- **Bind address**: Uvicorn binds `127.0.0.1:8000` (`VISION_STUDIO_BACKEND_HOST` overrides the host), and Electron connects to `127.0.0.1`. If you change the bind, also update the firewall/CSP story - the assumption "only this machine talks to this backend" is load-bearing.
- **Host allow-list**: `TrustedHostMiddleware` accepts only `127.0.0.1` and `localhost` (plus `VISION_STUDIO_ALLOWED_HOSTS` names) as the `Host` header, so a DNS-rebinding web page cannot reach even the auth-exempt routes; a non-loopback `VISION_STUDIO_BACKEND_HOST` bind accepts any Host (`allowed_backend_hosts`).
- **Auth**: every request must carry `x-vision-studio-token: <token>`. Electron generates the token and passes it as `VISION_STUDIO_BACKEND_AUTH_TOKEN`; a backend started without it generates an ephemeral token and never logs it, so auth fails closed. Exempt paths (`AUTH_EXEMPT_PATHS`): `/api/health`, `/api/handshake`, `/api/docs`, `/api/redoc`, `/api/openapi.json`, plus the `/outputs/` prefix. The WebSocket takes the token only in the same request header (a `?token=` query is not accepted) and closes with code 1008 on mismatch.
- **CORS**: Restricted to the Vite dev origins only. The production renderer loads from `file://` and sends API calls through Electron-proxied IPC; its only direct requests to the backend are media loads from `/outputs/*`.
- **Rate limiting**: `slowapi` limiter, keyed by the socket peer address. Categories (`LIMITS`, `middleware/rate_limit.py`): `generate` 10/min, `edit` 30/min, `default` 60/min, `handshake` 30/min; a few routes set a literal limit instead (timeline export and safetensors conversion 5/min, model mutations 30/min). `/api/health`, the `/ws` WebSocket and the `/api/v1/retrieval` routes are not limited. A limited request gets `429` with `error_code: "RATE_LIMITED"` and a `Retry-After` header.
- **Static serving**: `/outputs/*` is mounted directly so the renderer can render generated assets via `<img src="http://localhost:8000/outputs/...">` without a separate IPC round-trip.

### 5.2 Generation pipeline (image)

```mermaid
sequenceDiagram
    autonumber
    participant U as Renderer
    participant E as Main (IPC)
    participant B as Backend (HTTP)
    participant J as JobManager
    participant T as BackgroundTasks
    participant DG as DirectGenerator
    participant CC as ComfyUIClient
    participant FS as Filesystem

    U->>E: window.electron.generation.generateImage(params)
    E->>B: POST /api/generate/image  (x-vision-studio-token)
    B->>J: add_job(job, status=pending)
    B->>T: schedule process_image_generation(job_id, request)
    B-->>E: 200 { job_id, status:"pending" }
    E-->>U: { success:true, jobId }
    Note over U: optimistic UI: store.activeJobs[jobId] = pending

    T->>J: update_job(processing, progress=0)
    alt ComfyUI connected, no guided fields, LoRAs or SD 1.5 CLIP Skip, model and scheduler mapped
        T->>CC: queue_prompt(workflow)
        loop streaming
            CC-->>T: progress callback
            T->>J: update_job(progress=p)
        end
        CC-->>T: outputs[]
        T->>FS: write outputs to OUTPUT_DIR/<job_id>/image_NNN.<ext>
    else direct fallback
        T->>DG: generate_image(...)
        loop streaming
            DG-->>T: progress callback
            T->>J: update_job(progress=p)
        end
        DG->>FS: OUTPUT_DIR/<job_id>/generated.png
        DG-->>T: { images: [...], seed, ... }
    end
    T->>J: update_job(completed, result)

    par WebSocket push (every 500ms while processing)
        B-->>E: ws "job_update" frames
        E-->>U: window.electron.generation.onProgress(...)
        U->>U: progress bridge: store.updateJob (live statuses only)
    end
```

Notes:

- **ComfyUI is optional.** If the `ComfyUIClient` import fails, `comfy_client` stays `None` and every job goes through `DirectGenerator`. If ComfyUI is unreachable at startup, the client exists, a background loop keeps reconnecting with backoff, and jobs use `DirectGenerator` until it connects (each job path also reconnects on demand). Requests with guided fields (ControlNet, reference images, inpaint, outpaint, background replace) use `DirectGenerator` even when ComfyUI is connected, and so do requests ComfyUI's fixed workflow cannot honour - `loras`, or a model or scheduler with no ComfyUI mapping (`comfy_image_unsupported_reason`, `utils/comfy_workflows.py`). Both paths are tested.
- **Outputs are namespaced by `job_id`** so concurrent jobs cannot collide on filenames.
- **Seed handling**: `-1` is a sentinel meaning "random" and gets resolved (and reported) by the generator so the user can re-roll deterministically.

### 5.3 Generation pipeline (video)

Same shape as image, but:

- Uses ComfyUI only for an image-to-video job (one with `image_path`) whose model is an SVD model and that has no LoRAs, when ComfyUI is connected (`generate_video_with_comfyui`; `comfy_video_unsupported_reason` declines anything else before uploading): a fixed SVD-XT workflow of 14 frames that ignores the prompt and duration. Each output file is saved as `OUTPUT_DIR/<job_id>/video_NNN.<ext>` (`.webp` by default) and returned as `videos`.
- Otherwise - every text-to-video job, any other model, LoRAs, or a ComfyUI that does not accept the job - uses `DirectVideoGenerator`, which writes one `video.mp4` per job via `imageio`.

### 5.4 Timeline export

`POST /api/timeline/export` is a different beast. The renderer resolves which clips contribute to which output frames, then submits the **fully resolved** frame stream + audio plan. The backend:

1. Renders each frame as an RGB PIL image (compositing layers via `Image.alpha_composite`, fitting via `Image.thumbnail`, applying per-layer opacity, and the wipe and zoom transitions as a per-layer horizontal reveal (`inset_left` / `inset_right`) and a centred scale (`scale`)).
2. Encodes the frame stream into an MP4 via `imageio.get_writer(output_path, fps=...)`.
3. If `audio_layers` is non-empty, writes the frames to an intermediate temp file beside the destination (`tempfile.mkstemp`, named `.<stem>-XXXX.silent.mp4`, so it cannot clobber an existing file), then runs `ffmpeg` (via `imageio_ffmpeg.get_ffmpeg_exe()`) with a generated `-filter_complex` graph that:
   - `atrim`s each source by `source_time_ms` + `duration_ms`,
   - normalizes PTS,
   - applies fade-in/out via a piecewise `volume=` expression,
   - delays via `adelay`,
   - and either passes through (1 audio layer) or `amix`es (2+) into the final track.
4. Mux is `-c:v copy -c:a aac -b:a 192k -movflags +faststart` for fast scrubbing in viewers.

The job is registered in `JobManager` and reports progress via the same WebSocket channel (renderer poll/streaming reads via `generation:progress`). Failures are surfaced through `update_job(status=FAILED, error=...)` rather than an HTTP error - the HTTP request only kicks off the background task.

### 5.5 Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: add_job
    pending --> processing: BackgroundTasks dequeues
    pending --> cancelled: cancel before it starts
    processing --> completed: success → result
    processing --> failed: exception → error
    processing --> cancelled: cancel, stops at next checkpoint
    completed --> [*]
    failed --> [*]
    cancelled --> [*]

    note right of completed
        add_job drops finished jobs
        created over 24 h earlier
    end note
```

`JobManager` keeps live jobs in a `Dict[str, GenerationJob]` guarded by a `threading.Lock` and **persists every job to the SQLite `jobs` table** (`backend/utils/job_store.py`): each change is handed to a background writer thread (never written on the event loop), and the last 24 hours of history are reloaded at startup, so `GET /api/jobs` and `GET /api/jobs/{id}` survive a backend restart. A job that was `pending` or `processing` when the backend stopped comes back `failed` ("The backend stopped before this job finished."). `add_job` drops finished jobs (completed, failed, cancelled) created more than `JOB_RETENTION_HOURS` (24) earlier from memory, and the store purges them from the table at startup; queued and running jobs are never dropped. Job timestamps are timezone-aware UTC. `POST /api/jobs/{id}/cancel` cancels a `pending` or `processing` job of any kind. Workers write their status through `update_unless_cancelled`, so a cancel is never overwritten, and running work stops at its next checkpoint: a denoising step (`GenerationCancelled` from the diffusers step callback), an edit tile or face, a timeline-export frame, or the next ComfyUI poll, which deletes the prompt from ComfyUI's queue and interrupts it if it is running. Any other status gets `Job is already <status>`. The table's shape is in [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md).

### 5.6 Module-level routers

Each `/api/v1/*` router lives in `backend/api/<area>.py` and delegates to the implementation below. ControlNet and LoRA no longer have routers: they are fields of `POST /api/generate/image` (and `loras` of `/api/generate/video`).

| Router | Prefix | Tag | Implementation | Notes |
|--------|--------|-----|----------------|-------|
| `edit.py` | `/api/v1/edit` | `Edit` | `backend/edit_tools/service.py` (`run_edit_operation`) | U2-Net background removal on onnxruntime, Real-ESRGAN upscale (2x/4x, general or anime), GFPGAN face restore |
| `retrieval.py` | `/api/v1/retrieval` | `Retrieval` | `backend/services/retrieval/` | AI Director index: ingest, query, clear, stats |
| `comfy_graph.py` | `/api/v1/comfy` | `ComfyUI Interop` | `backend/utils/comfy_graph_guard.py` + `comfy_client.py` | Forwards an allow-listed API-format graph to a connected ComfyUI (409 when none) |

The edit and comfy routers apply `slowapi` limits (`@limiter.limit(LIMITS["..."])`); the retrieval router has none. The `/api/v1/batch` router (ZIP export) was removed in 3.5.0; batch image generation is `POST /api/generate/image/batch` in `main.py`. Edit and comfy refusals are `{error_code, message}` details built by `backend/utils/refusals.py` (codes such as `source-not-found`, `upscale-too-large`, `comfy-not-connected`, `comfy-graph-unsupported`); the retrieval router raises structured `{error, error_code}` details.

**Refusal contract.** Every refusal a user can act on, in `main.py` and the routers alike, is `HTTPException(detail={"error_code", "message"})` from `refusal(...)` / `refusal_from(...)`, with a code from `REFUSAL_CODES`. The Main process never shows backend text: `toSafeRendererError` (`electron/services/security.ts`) maps a registered code to the app's own copy in `electron/services/refusalCopy.ts` and anything else to a generic message. A test on each side keeps the two code lists equal.

### 5.7 Sanitization

`backend/utils/sanitization.py` provides:

| Function | Used for |
|----------|----------|
| `sanitize_path(path)` | Path-traversal prevention on ComfyUI graph string inputs (`comfy_graph_guard.py`) |
| `sanitize_model_name(name)` | Model-name inputs in imported ComfyUI graphs (`comfy_graph_guard.py`) |

Those are the module's only two functions (the unused `sanitize_prompt` and `validate_base64` are gone), and the ComfyUI graph guard is their only caller. Renderer-named media paths are checked separately, by the media allow-list in `backend/utils/media_paths.py` (`MediaPathPolicy`).

---

## 6. Data flows

### 6.1 First launch

```mermaid
sequenceDiagram
    autonumber
    participant App as Electron App
    participant Win as MainWindow
    participant UI as Renderer
    participant BP as BackendProcessService
    participant Py as Python Backend
    participant FS as Filesystem

    App->>Win: createWindow()
    Win->>UI: load the renderer
    UI->>UI: FirstRunProvisioning overlay while the starter set is incomplete and not dismissed
    App->>BP: start() (when backendAutostart is on)
    BP->>FS: locate bundled backend exe
    BP->>Py: spawn child process (env: token, OUTPUT_DIR, MODELS_DIR, DATABASE_PATH)
    Py->>Py: run_migrations(DATABASE_PATH)
    Py->>Py: lifespan: connect ComfyUI if reachable, create DirectGenerator + DirectVideoGenerator
    Py->>Py: ModelManager.scan_models()
    BP->>Py: poll GET /api/handshake?nonce=... until the HMAC proof verifies
    BP-->>App: ready
```

Why this matters: the bundled backend can take **minutes** to become ready (it loads the PyTorch runtime, runs migrations and scans the model folders before it answers). If the readiness probe times out, the Main process shows a "Backend Not Started" dialog (`mainProcess.ts`) - do not race past it.

### 6.2 Settings update with backend restart

```mermaid
sequenceDiagram
    autonumber
    participant U as Renderer (SettingsPanel)
    participant E as Main (mainIpc)
    participant S as electron-store
    participant OR as outputRoots
    participant BP as backendProcess

    U->>E: settings:update(patch)
    E->>E: a new defaultOutputPath must hold a picker grant (folderGrants.consume)
    E->>E: validateSettingsPatch(patch)
    E->>OR: getAppSettings()           # current
    E->>S: store.set('settings', merged)
    E->>OR: rememberOutputRoot(resolveOutputPath(merged, userData))
    E->>E: shouldRestartBackend(current, merged)?
    alt restart needed (e.g. defaultOutputPath)
        E->>BP: restartIfRunning()
        BP->>BP: stop child, spawn fresh, await GET /api/handshake
        BP-->>E: true
    end
    E-->>U: nextSettings
```

`shouldRestartBackend` returns `true` only when a setting actually affects backend behavior - purely cosmetic settings (theme) skip the restart. Renderers receive the merged settings synchronously from the IPC reply.

### 6.3 Asset import vs export (security paths)

```mermaid
flowchart TD
    Pick["Renderer dialog.selectMediaFiles()"] --> Grant["importGrants.grant(paths) - one-time, 10 min, never UNC"]
    UImp["Renderer assets.importFiles(paths[])"] --> EImp["mainIpc 'assets:import-files'"]
    EImp --> Check["refuse UNC / device paths and paths without a grant (importGrants.consume)"]
    EImp --> Type["resolveImportedMediaType(ext) - image/video/audio/null"]
    EImp --> Mkdir["mkdir <outputRoot>/imports"]
    EImp --> Cp["fs.copyFile(source → outputRoot/imports/<safeName>)"]
    Cp --> Result["{success, files: [{originalPath, importedPath, name, type, importedAt}]}"]

    UExp["Renderer assets.export(src, dest)"] --> EExp["mainIpc 'assets:export'"]
    EExp --> RM["outputRoots.resolveManagedAssetPath(src)<br/>→ throws if outside managed roots"]
    EExp --> RD["resolveSafeExportDestination(dest, allowedExportRoots)<br/>→ null if outside desktop/documents/downloads/pictures/videos"]
    EExp --> Mkdir2["mkdir parent of dest"]
    EExp --> CpE["fs.copyFile(resolvedSrc → resolvedDest)"]
    CpE --> ResE["{success, destinationPath}"]
```

Key invariant: **export sources are confined to managed output roots** and **export destinations to OS user directories**. Import is the exception: its sources must be paths the native picker just produced (a one-time grant, never a UNC or device path) with a supported media extension, and are then copied into the managed `imports/` folder. Cross-direction escapes return structured errors rather than throwing; the renderer treats both as recoverable.

---

## 7. Persistence

State is split across **four** stores. Knowing where each lives is essential.

| Store | Backed by | Owner | Lifetime | Examples |
|-------|-----------|-------|----------|----------|
| **Renderer Zustand persist** | IndexedDB (database `vision-studio`, object store `persist`; `localStorage` fallback) under the `vision-studio-storage` key, persist version 4, written through `debouncedPersistStorage.ts` (400 ms debounce, flushed on hide/unload) | Renderer | Per-window-profile | UI prefs, projects, prompt history (capped 50), prompt templates, custom style presets, recent projects, batch results (capped 200), asset library cache (capped 500), collections, timeline sequences/tracks/clips, iteration graph |
| **electron-store** | JSON file in `userData` (whole file encrypted with a `safeStorage`-protected key when OS encryption is available; BYOK secrets encrypted again) | Main | Per-OS-user-install | App settings, recent projects, first-run flag, downloaded models registry, managed output roots, **multi-account preferences and OpenRouter API keys**, and the Foundry's Hugging Face and CivitAI download tokens (`downloadTokens` key, each token encrypted with `safeStorage`, never written when OS encryption is unavailable - `electron/services/downloadTokens.ts`) |
| **`JobManager`** | Python dict + lock, persisted to the SQLite `jobs` table by a background writer thread | Backend | Live jobs in memory; history (last 24 h) survives a backend restart | Active and recent jobs, progress, results |
| **SQLite (`vision_studio.db`)** | File in `<userData>/data/vision_studio.db` (WAL mode, best-effort: the job store's writer falls back to the default journal mode if it cannot enable WAL) | Backend | Per-OS-user-install | `jobs` (job history: params, status, progress, result, error, UTC timestamps) and `schema_version` - schema version 2; migration 002 dropped the never-used `images` and `settings` tables (see [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md)). |

**Filesystem state** sits underneath all of this:

| Path | Created by | Contains |
|------|------------|----------|
| `<userData>/outputs/` | Main default (`settings.ts`), passed to the backend as `OUTPUT_DIR` | `<job_id>/generated.png` (built-in engine), `<job_id>/image_NNN.<ext>` (ComfyUI), video files, derivative crops/upscales/frames |
| `<userData>/outputs/imports/` | Main (`assets:import-files`) | User-imported media |
| `<userData>/outputs/openrouter/YYYY-MM-DD/` | Main (OpenRouter image fan-out) | Images returned by OpenRouter |
| `<userData>/outputs/huggingface/YYYY-MM-DD/` | Main (`runHuggingFaceImageJob.ts`, `runHuggingFaceVideoJob.ts`) | Images and videos returned by Hugging Face Inference Providers |
| `<userData>/outputs/edits/` | Main (`mainIpc.ts`, Canvas **Export**) | Canvas edits exported as new assets |
| `<userData>/models/` | Backend (`ModelManager`) | Downloaded model weights (multi-GB) |
| `<userData>/data/vision_studio.db` | Backend (migrations) | SQLite database |

---

## 8. Security model

### 8.1 Trust hierarchy

| Layer | Trust | Hardening |
|-------|-------|-----------|
| Renderer | Untrusted - arbitrary user input, web technology | `contextIsolation: true`, `nodeIntegration: false`, no remote module, CSP via `contentSecurityPolicy.ts` |
| Preload | Mediator | Exposes ONLY the typed `electron` namespace; no `process`, `require`, or `electron` re-exports |
| Main | Trusted | Every IPC argument validated against the zod contract (`shared/ipcContract.ts`) for a trusted sender frame; path/URL validation on untrusted input (import paths and a new output folder need a one-time picker grant); mostly `fs.promises`, with a few sync calls (`secureStore.ts`, `backendProcess.ts`, the import name check) |
| Backend | Trusted | Localhost-only; `Host` header allow-list; per-launch token; Pydantic validation; rate-limited (not `/api/health`, `/ws` or retrieval); renderer-named media paths confined to the media allow-list; ComfyUI graph path and model-name inputs sanitized |

### 8.2 Threat model summary

| Threat | Mitigation |
|--------|------------|
| Malicious paths in IPC (`../../etc/passwd`) | `resolveManagedAssetPath` + `resolveSafeExportDestination` confine I/O |
| Malicious `open-external` URL | `isSafeExternalUrl` whitelist |
| Malicious store write | No generic store channel exists; settings, accounts and tokens go through typed, schema-validated channels (`settings:update` is a strict schema) |
| Renderer-chosen import source or output folder (e.g. a UNC path that leaks NTLM credentials) | One-time grants from the native picker (`pathGrants.ts`); UNC / device paths are never granted |
| DNS rebinding against the auth-exempt routes | `TrustedHostMiddleware` Host allow-list (`127.0.0.1`, `localhost`) |
| Local user runs another HTTP client against `:8000` | `x-vision-studio-token` per-launch auth (the renderer never holds the token; Main adds it to every backend request). `/outputs/*` is exempt, so any local process can fetch generated media, which is also on disk |
| OpenRouter key disclosure | Stored encrypted via OS keychain; never returned to the renderer in plaintext |
| Backend stack traces leaking to renderer | `toSafeRendererError` forwards no backend text, only app copy for an allow-listed refusal code; tests on both sides keep the code lists equal |
| FFmpeg shell injection (timeline export) | Audio command built as an `argv` list and run with `subprocess.Popen` (polled, so a cancel stops it) - no shell |
| Rate-limit-bypassed expensive endpoints | `slowapi` `@limiter.limit` on every `main.py` HTTP route except `/api/health`, and on the edit and comfy routers; the retrieval router is not limited. Limits are per peer address |
| Migration data loss | Migrations are append-only and version-numbered. The first failed migration stops the run with `MigrationError` (`db/migrate.py`), leaving the database at the last successful version; the backend then starts with job history in memory only, rather than writing into a half-migrated database |

### 8.3 Files to read for security work

- `shared/ipcContract.ts` + `electron/ipc-handlers/ipcHandle.ts` + `electron/ipc-handlers/ipcSenderPolicy.ts` - IPC schemas, sender check, reply envelope
- `electron/services/security.ts` - URL/path/openable-file validators, `toSafeRendererError`
- `electron/services/refusalCopy.ts` + `backend/utils/refusals.py` - the refusal-code contract
- `electron/services/pathGrants.ts` - one-time picker grants
- `electron/services/outputRoots.ts` - managed roots
- `electron/services/secureStore.ts` - `safeStorage` fallback behavior
- `electron/services/contentSecurityPolicy.ts` - CSP headers
- `backend/middleware/rate_limit.py` - limiter
- `backend/utils/sanitization.py` - ComfyUI graph path and model-name validators
- `backend/utils/media_paths.py` - the media path allow-list
- `backend/main.py` - auth middleware (`require_local_auth_token`), Host allow-list (`allowed_backend_hosts`)
- [`archive/2026-04-18-security-audit.md`](./archive/2026-04-18-security-audit.md) - the April 2026 audit findings (a historical snapshot, not the current state)

---

## 9. Build, packaging, distribution

| Stage | Tool | Output | Notes |
|-------|------|--------|-------|
| Backend build | PyInstaller one-folder (`build-backend.cjs` → `backend/main.spec`), installed only from the hash locks in `backend/requirements/` | `backend/dist/VisionStudio-Backend/` → staged to `resources/backend/` | torch 2.14.1 (cu132 + TensorRT on Windows/Linux, MPS on macOS); frozen `--self-check` gates the build. Layout and size: [`BUNDLING.md`](../BUNDLING.md) |
| Renderer build | Vite | `dist/index.html` + assets | Hashed file names; Tailwind purged to used classes |
| Main build | `vite-plugin-electron` | `dist-electron/main.mjs`, `dist-electron/preload.cjs` | Main is ESM; the preload is always CommonJS (`vite.config.ts`) |
| Packaging | electron-builder (`electron-builder.yml`, `electron-builder.windows.json`) | Windows: NSIS web installer + portable ZIP (x64). macOS: DMG + ZIP (arm64). Linux: AppImage (x64). `extraResources` copies the backend bundle folder | Signing checks: `scripts/verify-release-signing.cjs` |
| Test gates | Vitest, Playwright, pytest | CI artefacts + JUnit | See `package.json` `test:*` scripts |
| Type and lint gates | `npm run typecheck`; ESLint (`npm run lint`, `--max-warnings=0`) | - | Both gate every PR (`pr-gate.yml`); `release.yml` runs the type check only |

### Production layout (Windows example)

```
C:\Program Files\Vision Studio\      (the default; the installer is per-machine)
├── Vision Studio.exe               ← Electron shell
├── resources\
│   ├── app.asar                    ← compiled main + renderer
│   └── backend\                    ← PyInstaller one-folder bundle (extraResources)
│       ├── VisionStudio-Backend.exe
│       └── _internal\              ← Python, torch + CUDA 13.2, TensorRT, diffusers, data
└── ...

%APPDATA%\vision-studio\           ← per-user state
├── config.json                     ← electron-store
├── outputs\                        ← OUTPUT_DIR
├── models\                         ← MODELS_DIR
└── data\
    └── vision_studio.db
```

---

## 10. Testing strategy

File and test counts are deliberately not quoted: they move with nearly every
pull request. Run the command in each row for the current figure.

| Layer | Framework | Count with | Notes |
|-------|-----------|------------|-------|
| Unit + integration + component | Vitest 5.1 | `npx vitest run` | Two projects in `vitest.config.ts`: `unit` (node environment) and `component` (jsdom 31 + Testing Library, `@testing-library/jest-dom` 8) |
| E2E | Playwright 1.66 + Electron | `npx playwright test --list` | Every spec but one launches the real app - through `tests/e2e/fixtures/electron.fixture`, or, in `generate-completion.spec.ts:63`, a direct `electron.launch`. Only `performance/performance.spec.ts` uses a plain browser against `vite preview`, because Electron serves the renderer over `file://`, which yields no resource or paint timing to measure |
| Accessibility | axe-core, injected | (within E2E) | `tests/e2e/accessibility.spec.ts:49` reads `node_modules/axe-core/axe.min.js` and injects it. `@axe-core/playwright`'s `AxeBuilder` calls `context.newPage()`, which Electron's `BrowserContext` does not support |
| Visual regression | Playwright snapshots | (within E2E) | `npm run test:visual`. Baselines are per platform - `tests/e2e/visual/snapshots/` holds a Windows (`-win32`) and a Linux (`-linux`) set, and each platform compares only against its own. There is no macOS set. CI never writes baselines (see CONTRIBUTING.md) |
| Backend | pytest | `cd backend && python -m pytest --collect-only -q` | `backend/pytest.ini` sets testpaths and excludes the benchmark tier |
| Backend benchmarks | pytest-benchmark | `cd backend && python -m pytest tests/benchmarks -o addopts="" --benchmark-only --collect-only -q` | Opt-in; needs the GPU/model stack |

### Repo gates

Tests that pin an invariant rather than a behaviour. Each exists because the
thing it checks failed silently at least once.

| Gate | Guards against |
|------|----------------|
| `tests/electron-bridge-mount-paths.test.ts` | A `window.electron` dereference on a mount path. `src/types/electron.d.ts:53` declares the bridge required, so the compiler cannot see that it is absent under `vite preview` and the dev server |
| `tests/ci-typecheck-gate.test.ts` | A CI type-check that compiles zero files (see below) |
| `tests/playwright-config.test.ts` | The E2E preview server binding a shared Vite default port, where `reuseExistingServer` can adopt an unrelated project's build |
| `tests/version-sync.test.ts` | `package.json`, the OpenAPI spec, the README release line, and the CHANGELOG heading drifting apart - including a README that calls an unpublished (`Unreleased`) version the current release |
| `tests/docs-links.test.ts` | A dead relative link or heading anchor in a public doc, a plan or a superpowers record - checked case-exactly, because NTFS/APFS resolve what GitHub 404s - and an absolute local-filesystem link (`/C:/...`) that only resolves on one machine |
| `src/styles/carbon-pro-tokens.test.ts`, `src/styles/ui-glyphs.test.ts`, `src/styles/icon-free.test.ts` | Design-token, glyph and icon drift from `DESIGN.md` |

### CI gates

**PR gate** - [`.github/workflows/pr-gate.yml`](../.github/workflows/pr-gate.yml), eight
parallel jobs, all required:

| Job | Command | Line |
|-----|---------|------|
| TypeScript | `npm run typecheck` | `:39` |
| ESLint | `npm run lint` (zero warnings) | `:56` |
| Production Build | `npm run build` | `:73` |
| Lockfile | `package-lock.json` matches `package.json` under npm 10, and a fresh resolution succeeds | `:91`, `:99` |
| Dependency Audit (shipped) | `npm run audit:prod` | `:123` |
| Frontend Tests | `npx vitest run` | `:140` |
| Backend Tests | `pip-audit` of every platform's runtime and dev locks plus the PyPI torch lock (`backend/requirements/`), then `python -m pytest` | `:182`, `:199` |
| Windows Tests | `npx vitest run`, then four desktop specs with Playwright and Electron, on a Windows runner | `:226`, `:231` |

> The TypeScript job ran `npx tsc --noEmit` until v3.4.0. `tsconfig.json` is a
> solution file (`"files": []` plus `references`), and TypeScript only follows
> references under `--build` - so that command compiled **zero** files and the job
> was green by construction. Measured, not inferred: with a deliberate
> `TS2322` in `src/utils/electronBridge.ts`, `npx tsc --noEmit` exits 0 and
> `npm run typecheck` exits 2. `tests/ci-typecheck-gate.test.ts` now fails the
> suite if either gating workflow reverts to the bare form, or if a project is
> added to `references` without being added to the `typecheck` script.

**Release gate** - [`.github/workflows/release.yml`](../.github/workflows/release.yml)
first checks that every setup model is on our server (`node scripts/host-models.cjs
--verify`). It then runs the PR gate's type check, Vitest and pytest - not ESLint,
the lockfile check or either dependency audit - plus `npm run build`, the Playwright
E2E suite, `npm run release:signing:check` and `npm run package:win:signed`.
[`host-models.yml`](../.github/workflows/host-models.yml) uploads those models.

`npm run lint` (`eslint src electron --max-warnings=0`) gates every PR through
the PR gate's ESLint job; the release workflow does not re-run it.

---

## 11. Deployment / release flow

```mermaid
sequenceDiagram
    autonumber
    participant Dev as Developer
    participant CI as PR Gate (pr-gate.yml)
    participant Rel as release.yml (Windows)
    participant RML as release-mac-linux.yml
    participant R2 as Cloudflare R2 (updates.vision-studio-x.com)
    participant GH as GitHub Release

    Dev->>CI: Push to feature branch / PR
    CI->>CI: typecheck + lint + build + lockfile + audit:prod + vitest + pip-audit + pytest + Windows tests
    CI-->>Dev: pass / fail
    Dev->>Dev: Bump version + CHANGELOG (no workflow does this), merge to main
    Dev->>Rel: Push tag vX.Y.Z (or workflow_dispatch)
    Dev->>RML: same tag (or workflow_dispatch)
    Rel->>Rel: setup models hosted? + typecheck + vitest + pytest + build + Playwright E2E
    Rel->>Rel: release:signing:check, then package:win:signed
    Rel->>R2: release:publish:r2 (installers, then the update feed)
    Rel->>GH: notes + small metadata only (GitHub caps assets at 2 GB)
    RML->>RML: build:backend, then package:mac / package:linux
    RML->>R2: publish when the R2 secrets are set
    Note over R2: clients check the feed 15 s after launch, then every 4 h
```

Rehearsal: run both release workflows on a branch with `workflow_dispatch`
(`release-mac-linux.yml` with `publish_r2` off); only a tag publishes. Locally,
`npm run package:win` makes the installer users get. `npm run test:build` does not:
it runs `scripts/build-windows.cjs`, which makes a separate Inno Setup installer and
needs Inno Setup 6.

> **Release state (checked 2026-11-12):** the Windows **Release** workflow
> (`release.yml`) is enabled and signs through Azure Artifact Signing; a `v*`
> tag builds, signs and publishes the Windows installer, the R2 update feed and
> the GitHub Release, and `release-mac-linux.yml` builds macOS and Linux from
> the same tag. v3.5.0 is the first signed release. `gh workflow list --all`
> shows the workflow state.

---

## 12. Operational reference

| Task | Command |
|------|---------|
| Dev (renderer + main; backend from `backend/dist`, `VISION_STUDIO_PYTHON` or `backend/venv`) | `npm run dev` |
| Run backend manually | `cd backend && python main.py` |
| Build Python bundle | `npm run build:backend` |
| Package signed Windows installer | `npm run package:signed` |
| Run all Vitest | `npm test` |
| Backend tests | `cd backend && python -m pytest` |
| E2E (builds the app first) | `npm run test:e2e` |
| Type check | `npm run typecheck` |
| Lint | `npm run lint` |
| Clean (preserve venv) | `npm run clean` |
| Clean (purge venv + node_modules) | `npm run clean:all` |

---

## 13. Where to start as a new contributor

1. **Read this doc end-to-end.** Then [`API_ENDPOINTS.md`](./API_ENDPOINTS.md) and [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md).
2. **Wire the dev loop:** `npm install`, then set up the backend as in the README's [Option B](../README.md#option-b-system-python-development) (on Windows, `setup-python.bat` runs `scripts/setup-dev-backend.cjs`, which installs the pinned torch, the hash-locked runtime and, with an NVIDIA GPU, TensorRT, using the release build's own steps), then `npm run dev`.
3. **Open a panel and trace one feature end-to-end.** A great first read is the image-generation flow:
   - `src/pages/GeneratePanel.tsx` (entry point UI)
   - `src/store/slices/generationSlice.ts` (action + state)
   - `shared/ipcContract.ts` (`IPC_BRIDGE.generation.generateImage`, exposed by `electron/preload.ts`) → `electron.generation.generateImage`
   - `electron/ipc-handlers/generation.ts` → `generation:generate-image` handler
   - `backend/main.py` → `POST /api/generate/image` → `process_image_generation` → `DirectGenerator`
4. **Run the relevant tests** for whatever you change. CI will not be merciful.
5. **Update this doc** if your change moves a boundary - modules, processes, or stores.

---

_Whole-document verification against the codebase: 2026-05-03, at v2.5.0._

_Re-checked 2026-09-18 at v3.4.1: the present-tense claims in every section were
compared with the tree and corrected where they had drifted. §10 no longer
quotes file or test counts; each row names the command that prints them._

_Re-checked 2026-11-11 at 3.5.0 (then unreleased): the panel layout (no `dockview`
dependency), debounced store persistence, the `downloadTokens` store key, the
Hugging Face and edit output folders, the five PR-gate jobs, per-platform visual
baselines and the release state were compared with the tree and corrected._

_Re-checked 2026-12-21 at 3.5.0: versions (Electron 45, Vite 8, Framer Motion 15,
Vitest 5.1, jsdom 31, Playwright 1.66), the IPC contract in `shared/ipcContract.ts`
(no `store:*` channels, picker grants), handshake readiness, the Host allow-list,
the refusal-code contract, the removed batch router, IndexedDB persistence, the
16 store slices, the seven PR-gate jobs and the workflow line numbers were
compared with the tree and corrected._

_Canonical source: `package.json`, `backend/main.py`, `electron/services/mainProcess.ts`, `shared/ipcContract.ts`, `electron/preload.ts`, `backend/db/migrations/`._
