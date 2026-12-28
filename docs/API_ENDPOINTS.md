# Vision Studio - API Reference

> Companion docs: [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md), machine-readable [`api/openapi.json`](./api/openapi.json).
> Live, interactive Swagger UI is exposed by the running backend at `http://127.0.0.1:8000/api/docs` (ReDoc at `/api/redoc`, raw JSON at `/api/openapi.json`).

This document describes **three** API surfaces, in the order you typically encounter them:

1. **Electron IPC** - what the renderer calls. Every channel is typed by `ElectronAPI` in `shared/ipcContract.ts` (the zod contract `IPC_CONTRACT` plus the `IPC_BRIDGE` / `IPC_PUSH_BRIDGE` method maps; `electron/preload.ts` re-exports the type).
2. **Backend REST + WebSocket** - what the Main process calls (and what the IPC handlers proxy to). This is the source of truth for everything the AI subsystem can do.
3. **Hosted provider integrations (BYO)** - OpenRouter and HuggingFace Inference for prompt enhancement and still-image generation (plus video on HuggingFace), behind one routing fabric.

Conventions used throughout:

- **Auth** - backend HTTP/WS requests must carry `x-vision-studio-token: <token>`; a missing or wrong token gets `403 { "detail": "Forbidden" }` (HTTP) or close code `1008` (WebSocket). Tokens are compared in constant time (`secrets.compare_digest`). The Main process generates the token per launch and passes it to the backend as `VISION_STUDIO_BACKEND_AUTH_TOKEN`; a backend started without that variable generates its own token and **never logs it**, so auth is always on - to call a bare `python main.py` by hand, set `VISION_STUDIO_BACKEND_AUTH_TOKEN` yourself first. Manual callers (curl, Postman) must send it. Exempt: `/api/health`, `/api/handshake`, `/api/docs`, `/api/redoc`, `/api/openapi.json`, and everything under `/outputs/`. The WebSocket takes the token in the same `x-vision-studio-token` **request header**; a `?token=` query parameter is not accepted. No log line carries a query string (uvicorn's access and WebSocket lines are redacted to `/path?[redacted]`).
- **Host header** - `TrustedHostMiddleware` (`allowed_backend_hosts`, `backend/main.py`) accepts only `127.0.0.1` and `localhost`, plus any comma-separated names in `VISION_STUDIO_ALLOWED_HOSTS`, as the `Host` header, so a DNS-rebinding page cannot reach even the auth-exempt routes; any other Host gets Starlette's plain-text `400 Invalid host header`. When `VISION_STUDIO_BACKEND_HOST` binds a non-loopback address, every Host is accepted.
- **Rate limits** - see the per-endpoint annotations. All limits are keyed on the socket peer address (an `X-Forwarded-For` header is ignored - the backend binds to loopback with no proxy) and enforced by `slowapi`. `/api/health`, `/ws` and the `/api/v1/retrieval` routes are not limited. A limited request gets `429 { "success": false, "error": "Rate limit exceeded", "error_code": "RATE_LIMITED", "retry_after": <seconds> }` with a `Retry-After: <seconds>` header (plus `X-RateLimit-Limit` when the limiter reports its limit). Limiting is on unless `VISION_STUDIO_DISABLE_RATE_LIMIT=1` (the test suite sets it).
- **Errors** - a refusal the user can act on returns `{ "detail": { "error_code": "...", "message": "..." } }`, with a code from `backend/utils/refusals.py` (the rate limiter's `429` puts `error_code` at the top of the body). Other errors return `{ "detail": "..." }`, the retrieval router returns `{ "detail": { "error": "...", "error_code": "..." } }`, and request validation failures are FastAPI's `422` with a `detail` array. IPC handlers never pass backend text to the renderer: `toSafeRendererError` shows the app's own copy for a registered code (`electron/services/refusalCopy.ts`) and a generic message for anything else.
- **Time** - all timestamps are ISO 8601 UTC with an explicit offset (`2026-11-11T20:15:03.120000+00:00`); job timestamps are timezone-aware UTC, never host-local.
- **Paths** - `/outputs/...` is a server-relative URL served by `StaticFiles` (HTTP) AND a renderer-friendly relative path (used directly in `<img src>` against the backend). Absolute filesystem paths are used only inside Pydantic request bodies for ops that need the original on disk.
- **Media path allow-list** - every route that READS a renderer-named media file (`/api/images/crop`, `/api/videos/extract-frame`, `/api/timeline/export` layers and audio, `/api/v1/edit/*`, guided `/api/generate/image` and `/api/generate/image/batch` sources, `/api/generate/video` `image_path`) resolves it with `Path.resolve()` (collapsing `..`, following symlinks) and accepts it only inside the outputs folder (which holds `imports/` and `edits/`), a linked model library root, or a `VISION_STUDIO_MEDIA_ROOTS` entry (`os.pathsep`-separated; the shell may pass earlier output folders). Anything else - another absolute path, `/outputs/../x` - is a `400` refusal whose message never echoes the path: `media-outside-allowed-folders` for a path outside every root, `media-on-network-share` for a UNC or device path (refused before it is touched), and `media-path-invalid` for an empty or unresolvable path (`MediaPathError`, `backend/utils/media_paths.py`). `/outputs/...` URLs and `file:///` URLs are accepted in the same places.

---

## Part 1 - Electron IPC (`window.electron.*`)

The renderer does not call the backend API directly (its one direct request is loading `/outputs/*` media, see [§2.14](#214-static-outputs)). It calls `window.electron.<namespace>.<method>(args)` which is exposed by `electron/preload.ts` via `contextBridge.exposeInMainWorld('electron', buildElectronApi())`; the method-to-channel maps are `IPC_BRIDGE` and `IPC_PUSH_BRIDGE` in `shared/ipcContract.ts`.

Every IPC method below corresponds to one `handleIpc(...)` registration (`electron/ipc-handlers/ipcHandle.ts`, which checks the sender and validates the arguments against the channel's zod schema) in `electron/services/mainIpc.ts`, `electron/ipc-handlers/generation.ts`, or (for the `auth:*` channels) `electron/services/downloadTokens.ts` (`registerDownloadTokenIpc`, called from `electron/main.ts`). Every reply travels as an `IpcEnvelope`; a refused sender, arguments that fail the schema (`INVALID_REQUEST`) or a handler that throws (`HANDLER_ERROR`) reach the renderer as a rejected promise (`IpcBridgeError` with that code and message, `electron/preload.ts`). The four push channels (`generation:progress`, `generation:step-image`, `backend:status-changed`, `updater:status`) use `ipcRenderer.on(...)`; `onProgress(cb)`, `onStepImage(cb)`, `onStatusChange(cb)` and `updater.onStatus(cb)` each return an unsubscribe function.

### 1.1 `electron.app`

| Method | IPC channel | Returns | Notes |
|--------|-------------|---------|-------|
| `getVersion()` | `app:get-version` | `Promise<string>` | `app.getVersion()` |
| `openExternal(url)` | `app:open-external` | `Promise<void>` | URL must pass `isSafeExternalUrl` (`http:` and `https:` only). Unsafe URLs are silently logged and dropped. |
| `getPath(name)` | `app:get-path` | `Promise<string>` | `name` ∈ `'userData' \| 'documents' \| 'downloads' \| 'pictures'` |
| `openPath(filePath)` | `app:open-path` | `Promise<{ success, error? }>` | Resolves through `outputRoots.resolveManagedAssetPath` first; otherwise the path must resolve inside an export root (desktop, documents, downloads, pictures, videos). Anything else is refused. A folder opens; a file opens only when its extension is on `OPENABLE_FILE_EXTENSIONS` (`electron/services/security.ts`: image, video and audio types plus `.pdf`, `.txt`, `.json`, `.md`), so an executable never does. |

### 1.2 `electron.dialog`

| Method | IPC channel | Returns | Notes |
|--------|-------------|---------|-------|
| `selectFolder()` | `dialog:select-folder` | `Promise<string \| null>` | OS folder picker. The chosen folder is granted once as a new output folder for `settings:update` |
| `selectMediaFiles()` | `dialog:select-media-files` | `Promise<string[]>` | Multi-select; image/video/audio filters; paths normalized to forward slashes. Each path is granted once for `assets:import-files` (`electron/services/pathGrants.ts`, 10-minute window; UNC / device paths are never granted) |
| `saveFile(options)` | `dialog:save-file` | `Promise<string \| null>` | `options: { defaultPath?, filters? }` |

### 1.3 `electron.store` - removed

There is no generic key/value channel: `store:get`, `store:set` and `store:reset` (and the `isAllowedStoreKey` allow-list) are gone. The renderer reaches `electron-store` only through the typed channels below (`settings:*`, `accounts:*`, `auth:*`).

### 1.4 `electron.settings`

Typed `AppSettings` over the `settings` store key (`shared/ipcTypes.ts`). The Main process restarts a running backend when `shouldRestartBackend(prev, next)` returns true, which is only when `defaultOutputPath` changes (`electron/services/settings.ts`).

```ts
type AppSettings = {                       // settings:get returns every field with its default
  theme: 'dark' | 'light' | 'system';
  defaultOutputPath: string;
  backendAutostart: boolean;
  notifyOnGenerationComplete: boolean;
  notifyOnGenerationFailed: boolean;
  notifyOnModelDownloads: boolean;
  autoRouteOnOverBudget: boolean;
  aiDirector: { enabled: boolean; sources: { promptHistory: boolean; assets: boolean; knowledgeBase: boolean } };
};
```

| Method | IPC channel | Returns |
|--------|-------------|---------|
| `get()` | `settings:get` | `Promise<AppSettings>` |
| `update(patch)` | `settings:update` | `Promise<AppSettings>` (the merged result) |

`update(patch)` is strict (`settingsPatchSchema`): an unknown key, including the retired `autoSave` and `pythonPath`, is refused. A new `defaultOutputPath` must be the folder the user just chose with `dialog.selectFolder()` (a one-time grant); otherwise the call rejects with "Choose the output folder with the Browse button." Clearing it or re-saving the current folder needs no grant. There is no `settings:reset`.

### 1.5 `electron.accounts` & `electron.openrouter`

Multi-account preferences (e.g. for routing image generation to OpenRouter or local). The active account drives provider routing in `ipc-handlers/generation.ts`. API keys are encrypted at rest via `safeStorage.encryptString` and never returned to the renderer.

```ts
type AccountPreferences = {
  promptEnhancementProvider: 'local' | 'openrouter' | 'huggingface';
  openRouterModel: string;
  imageGenerationProvider: 'local' | 'openrouter' | 'huggingface';
  videoGenerationProvider: 'local' | 'openrouter' | 'huggingface';
  openRouterImageModel: string;
  huggingFaceModel: string;
  huggingFaceImageModel: string;
  huggingFaceVideoModel: string;
  fallbackProvider: 'openrouter' | 'huggingface' | null;
};
```

| Method | IPC channel | Notes |
|--------|-------------|-------|
| `accounts.list()` | `accounts:list` | Returns `{ activeAccountId, accounts[] }` |
| `accounts.create(payload?)` | `accounts:create` | `payload?: { name? }` |
| `accounts.update(accountId, patch)` | `accounts:update` | Partial of `AccountPreferences` + `name?` |
| `accounts.delete(accountId)` | `accounts:delete` | |
| `accounts.setActive(accountId)` | `accounts:set-active` | |
| `accounts.setOpenRouterApiKey({ accountId, apiKey })` | `accounts:set-openrouter-api-key` | Encrypted via `safeStorage` |
| `accounts.clearOpenRouterApiKey(accountId)` | `accounts:clear-openrouter-api-key` | |
| `accounts.setHuggingFaceToken({ accountId, token })` | `accounts:set-huggingface-token` | Encrypted via `safeStorage` |
| `accounts.clearHuggingFaceToken(accountId)` | `accounts:clear-huggingface-token` | |
| `openrouter.testConnection(accountId?)` | `openrouter:test-connection` | Round-trips OpenRouter `GET /api/v1/key`; returns `keyInfo` summary |
| `openrouter.getKeyInfo(accountId?)` | `openrouter:get-key-info` | Same call as `testConnection`; both record `lastValidatedAt` on the account |
| `openrouter.listModels(accountId?)` | `openrouter:list-models` | Text models for prompt enhancement |
| `openrouter.listImageModels(accountId?)` | `openrouter:list-image-models` | Image-output models |

### 1.6 `electron.assets`

Asset reads go through `outputRoots.resolveManagedAssetPath` (must be inside managed roots) and writes through `resolveSafeExportDestination` (must be inside desktop/documents/downloads/pictures/videos). `importFiles` is the exception: its source paths come from the file picker, so each one must hold a one-time grant from `dialog.selectMediaFiles()`, must not be a UNC or device path, and must have a media extension before it is copied in.

| Method | IPC channel | Returns | Notes |
|--------|-------------|---------|-------|
| `importFiles(sourcePaths)` | `assets:import-files` | `Promise<{ success, files?: ImportedFile[], error? }>` | At most 1000 paths. A path without a picker grant, or a UNC / device path, is skipped (and logged); if every path is refused the call answers `success: false`. Accepts `.png/.jpg/.jpeg/.webp/.mp4/.webm/.mov/.m4v/.avi/.gif/.wav/.mp3/.m4a/.flac`. Copies to `<outputRoot>/imports/<safeName>` with collision-safe renaming. |
| `readDataUrl(assetPath)` | `assets:read-data-url` | `Promise<{ success, dataUrl?, error? }>` | A managed image (at most 100 MB, type sniffed from its bytes) as a `data:` URL, for the image editor. |
| `saveDataUrl({ dataUrl, fileName })` | `assets:save-data-url` | `Promise<{ success, file?: ImportedFile, error? }>` | Writes a PNG `data:` URL (at most 200 MB decoded) to `<outputRoot>/edits/` under a sanitized, collision-free name. Other image types are refused. |
| `export(sourcePath, destinationPath)` | `assets:export` | `Promise<{ success, destinationPath?, error? }>` | Single-file copy with mkdir-p of parent. |
| `exportMany(sourcePaths, destinationDir)` | `assets:export-many` | `Promise<{ success, exportedCount?, error? }>` | Collision-safe naming inside `destinationDir`. |
| `delete(sourcePath)` | `assets:delete` | `Promise<{ success, error? }>` | `fs.rm(..., { force: true })` |
| `reveal(sourcePath)` | `assets:reveal` | `Promise<{ success, error? }>` | `shell.showItemInFolder(...)` |
| `clearCache()` | `assets:clear-cache` | `Promise<{ success, error? }>` | Wipes the internal output dir, recreates it empty |

```ts
type ImportedFile = {
  originalPath: string;
  importedPath: string;
  name: string;
  type: 'image' | 'video' | 'audio';
  importedAt: string;            // ISO 8601 UTC
};
```

### 1.7 `electron.generation`

Generation IPC is the densest namespace. It is **provider-aware**: when the active account's `imageGenerationProvider` is `'openrouter'` or `'huggingface'`, `generateImage` and `batch` run in the Main process (OpenRouter writes to `<outputRoot>/openrouter/YYYY-MM-DD/`, HuggingFace to `<outputRoot>/huggingface/YYYY-MM-DD/`). Otherwise they proxy to the Python backend over HTTP.

| Method | IPC channel | Backend call (local path) | Notes |
|--------|-------------|---------------------------|-------|
| `generateImage(params)` | `generation:generate-image` | `POST /api/generate/image` | Returns `{ success, jobId?, error? }`. Provider-aware. |
| `generateVideo(params)` | `generation:generate-video` | `POST /api/generate/video` | Provider-aware: routes to HuggingFace when `videoGenerationProvider === 'huggingface'`, else the local backend. |
| `exportTimelineSequence(params)` | `generation:export-timeline-sequence` | `POST /api/timeline/export` | Returns `{ success, jobId? }`. |
| `batch(params)` | `generation:batch` | One `POST /api/generate/image/batch` carrying every prompt | Provider-aware. 1-500 prompts; blank prompts are dropped. Returns `{ success, jobIds?, error? }`. |
| `enhancePrompt(params)` | `generation:enhance-prompt` | `POST /api/prompts/enhance` OR OpenRouter/HF | Returns `{ mode, prompt, variations[]? }`. M7: accepts `augment` and returns `provenance[]` + `contextMode` on LLM routes (see 1.14). |
| `suggestNegativePrompt(params)` | `generation:suggest-negative-prompt` | OpenRouter/HF OR built-in heuristic | Returns `{ negativePrompt, suggestions[], source }`. M7: accepts `augment`, returns `provenance[]` + `contextMode` on LLM routes. |
| `cropImage(params)` | `generation:crop-image` | `POST /api/images/crop` | |
| `extractVideoFrame(params)` | `generation:extract-video-frame` | `POST /api/videos/extract-frame` | |
| `editImage({ operation, ...body })` | `generation:edit-image` | `POST /api/v1/edit/{operation}` | `operation` is `remove-background`, `upscale` or `restore-faces`; returns `{ success, jobId }` |
| `getStatus(jobId)` | `generation:get-status` | `GET /api/jobs/{id}` (local) or an in-process store lookup (hosted jobs are prefixed `openrouter-image-`, `huggingface-image-` or `huggingface-video-`) | Returns the `JobStatus`; rejects when the status cannot be read. |
| `cancel(jobId)` | `generation:cancel` | `POST /api/jobs/{id}/cancel` (local) or the hosted job store's `cancel` (aborts the provider request) | Hosted: `{ success }`, or `{ success: false, error }` for an unknown job. Local: `{ success: true }` once nothing is left running (the backend cancelled it, or it had already finished), `{ success: false, error }` on failure. |
| `onProgress(cb)` | `generation:progress` (event) | Pushed by both the WebSocket relay AND the OpenRouter fan-out | Returns an unsubscribe function. |
| `onStepImage(cb)` | `generation:step-image` (event) | WebSocket `step_image` frames | In-progress preview images. Returns an unsubscribe function. |

#### Image generation params (`generateImage` / `batch`)

```ts
type GenerateImageParams = {
  prompt: string;
  negative_prompt?: string;
  width: number;                  // 256–2048
  height: number;                 // 256–2048
  steps: number;                  // 1–100
  cfg_scale: number;              // 1–30
  seed?: number;                  // -1 for random
  model?: string;                 // 'flux-dev' default
};

type BatchParams = Omit<GenerateImageParams, 'prompt'> & {
  prompts: string[];              // 1-500
  seeds?: number[];               // one per prompt, in prompt order; wins over seed
};
```

`generateImage` also carries the optional guided fields (`controlnet`, `reference_images`, `inpaint`, `outpaint`, `background_replace`, `denoising_strength`), `scheduler`, `clip_skip`, `loras` and `acceleration_settings` of [`POST /api/generate/image`](#24-generation); `imageGenerationRequestSchema` in `shared/ipcContract.ts` is the full shape.

The OpenRouter and HuggingFace image routes take prompt-only jobs: ControlNet, reference-image, init-image, mask, inpaint, outpaint and background-replace inputs get a structured error.

#### Video generation params

```ts
type GenerateVideoParams = {
  prompt: string;
  negative_prompt?: string;       // local engine; SVD reads no text
  image_path?: string;            // optional; absolute managed path, or a base64 data: URL of a PNG, JPEG or WebP up to 24 MB
  width: number;                  // 256–1920
  height: number;                 // 256–1920; at most 1920 x 1080 pixels in either direction
  duration: number;               // 1–10 seconds
  fps: number;                    // 12–60
  steps?: number;                 // 1–100
  model?: string;                 // 'ltx-video' default
  seed?: number;
};
```

#### Timeline export params (resolved by the renderer)

```ts
type ExportTimelineParams = {
  sequence_name: string;
  width: number;                  // 64–4096
  height: number;                 // 64–4096
  fps: number;                    // 1–60
  output_path: string;            // absolute MP4 path on disk
  frames: Array<{                // 1-24000 frames
    time_ms: number;
    layers: Array<{               // at most 64 per frame
      source_path: string;        // /outputs/... or absolute
      media_type: 'image' | 'video';
      source_time_ms: number;
      opacity: number;            // 0..1
      inset_left?: number;        // 0..1, wipe: width hidden from the left edge
      inset_right?: number;       // 0..1, wipe: width hidden from the right edge
      scale?: number;             // 1..4, zoom about the frame centre
    }>;
  }>;
  audio_layers: Array<{          // at most 128
    source_path: string;
    source_time_ms: number;
    timeline_offset_ms: number;
    duration_ms: number;
    clip_offset_ms: number;
    clip_duration_ms: number;
    gain: number;                 // 0..2
    fade_in_ms: number;
    fade_out_ms: number;
  }>;
};
```

#### Progress event payload

```ts
type ProgressEvent = {
  type: 'job_update';
  job_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;               // 0..100
};

type StepImageEvent = {           // generation:step-image
  type: 'step_image';
  job_id: string;
  step: number;
  total_steps: number;
  image: string;                  // data:image/jpeg;base64,...
};
```

### 1.8 `electron.system`

| Method | IPC channel | Returns |
|--------|-------------|---------|
| `getInfo()` | `system:get-info` | `Promise<{ gpu_available, gpu_name?, gpu_vram?, cuda_version?, comfyui_connected, models_count, backendConnected?, availability? }>` (`availability` passed through from the backend unchanged) |

This is **enriched on the Main side** - it asks the backend for its `/api/system/info` AND inspects backend liveness, then merges. The renderer should treat `backendConnected` as "talking to the backend over HTTP works right now". Each check waits up to 10 seconds, because loading a large model delays the answer.

### 1.9 `electron.models`

| Method | IPC channel | Returns | Backend call |
|--------|-------------|---------|--------------|
| `list()` | `models:list` | `Promise<ModelRecord[]>` | `GET /api/models` |
| `download(modelId)` | `models:download` | `Promise<DownloadJob>` | `POST /api/models/{id}/download` (forwards `X-HF-Token` / `X-Civitai-Token`) |
| `downloadPause(modelId)` | `models:download:pause` | `Promise<DownloadJob>` | `POST /api/models/{id}/download/pause` |
| `downloadResume(modelId)` | `models:download:resume` | `Promise<DownloadJob>` | `POST /api/models/{id}/download/resume` (re-forwards `X-HF-Token` / `X-Civitai-Token`) |
| `downloadCancel(modelId)` | `models:download:cancel` | `Promise<DownloadJob>` | `POST /api/models/{id}/download/cancel` |
| `downloadsList()` | `models:downloads:list` | `Promise<DownloadJob[]>` | `GET /api/models/downloads` (the renderer polls it) |
| `delete(modelId)` | `models:delete` | `Promise<{ success, error? }>` | `DELETE /api/models/{id}` |
| `importRoot(path, layoutHint)` | `models:import` | `Promise<LibraryRoot>` | `POST /api/models/import` |
| `scan()` | `models:scan` | `Promise<{ records_indexed: number, warnings: string[] }>` | `POST /api/models/scan` |
| `librariesList()` | `models:libraries:list` | `Promise<LibraryRoot[]>` | `GET /api/models/libraries` |
| `librariesRemove(rootId)` | `models:libraries:remove` | `Promise<{ removed: boolean, records_dropped: number }>` | `DELETE /api/models/libraries/{root_id}` |
| `librariesDetect()` | `models:libraries:detect` | `Promise<DetectedRoot[]>` | `GET /api/models/libraries/detect` |
| `search(query, source, page, nsfw)` | `models:search` | `Promise<SearchResponse>` | `GET /api/models/search` (forwards `X-HF-Token` + `X-Civitai-Token`) |
| `consent(modelId, kind, granted)` | `models:consent` | `Promise<ConsentState \| { success: false, error }>` | `POST /api/models/consent` |
| `convert(modelId)` | `models:convert` | `Promise<ConvertResult \| { success: false, error }>` | `POST /api/models/{id}/convert-safetensors` |
| `resolveRuntime(modelId)` | `models:resolveRuntime` | `Promise<RuntimePlan \| { success: false, error }>` | `POST /api/models/{id}/resolve-runtime` (refusals are 200 payloads - see the REST section) |

There are no `models:get`, `models:get-status` or `models:downloads:subscribe` channels; `GET /api/models/{id}` and `GET /api/models/{id}/status` have no IPC caller. The queue and library calls (`list`, `download*`, `downloadsList`, `importRoot`, `scan`, `libraries*`) reject on a backend failure, so a failure body never stands in for a typed record; `delete`, `consent`, `convert` and `resolveRuntime` (like `hardware.get` and the provisioning calls) resolve `{ success: false, error }` instead.

`importRoot(path, layoutHint)` sends `{ path, layout_hint }` - see `ImportRootRequest` in the REST section below. `LibraryRoot`, `DetectedRoot`, `ModelRecord`, `DownloadJob`, `SearchResponse`, `ConsentState`, `ConvertResult`, and `RuntimePlan` types mirror the backend schemas of the same name.

`search(query, source, page, nsfw)` - `source` ∈ `'hf' | 'civitai'`. The handler attaches whichever hub tokens are held in the Main process (see `electron.auth` below) as `X-HF-Token` / `X-Civitai-Token` headers. `query` is at most 256 characters and `page` 1-50 over IPC, the backend's own bounds (`tests/ipc-backend-limits.test.ts` keeps them in step). The IPC layer extends the backend's offline-degrade contract: on ANY failed backend call (unreachable backend, a `422`, a rate-limit `429`), the handler resolves with `{ source, query, page, results: [], offline: true, warning }` instead of rejecting - the renderer never sees a thrown search error. Handler logging is message-only: the raw Axios error carries token-bearing request headers and must never reach the log.

`consent(modelId, kind, granted)` - `kind` ∈ `'pickle' | 'trust_remote_code'`. Consent is **deny-by-default and per-model**; granting/revoking is a deliberate user action and every change is audited by the backend `ConsentStore`. Granting `trust_remote_code` is refused (the backend answers `422` `remote-code-unsupported`), so the call resolves `{ success: false, error }` with the remote-code copy; revoking an older grant still succeeds.

### 1.10 `electron.hardware`

| Method | IPC channel | Returns | Backend call |
|--------|-------------|---------|--------------|
| `get()` | `hardware:get` | `Promise<HardwareProfile \| { success: false, error }>` | `GET /api/hardware` |

Truthful hardware probe for run-readiness preflight (M5). `HardwareProfile` mirrors the backend schema of the same name (snake_case wire keys). The renderer keeps the last-known profile when the call fails (local-first); the store action `loadHardwareProfile` owns that policy.

### 1.11 `electron.auth`

Hub credentials, kept by the Main process (`electron/services/downloadTokens.ts`). Each token is encrypted with the OS (`safeStorage`) into the app's store and restored on the next launch, once the app is ready; where the OS offers no encryption it is held in Main-process memory until the app quits and is never written in plain text. Tokens are never persisted by the Python backend, never returned to the renderer, never logged. The Main process injects them per-request as headers on the backend calls noted above: `X-HF-Token` for Hugging Face (search + downloads of HF-source records), `X-Civitai-Token` for CivitAI (search + direct-URL downloads/resume of `civitai`-source records). An empty or whitespace-only token clears the stored value. (Versions before 3.5.0 held tokens in memory only, and answered `{ success: true }`.)

| Method | IPC channel | Returns |
|--------|-------------|---------|
| `setHfToken(token)` | `auth:setHfToken` | `Promise<{ success: true; persisted: boolean }>` - `persisted: false` means kept until quit |
| `setCivitaiToken(token)` | `auth:setCivitaiToken` | `Promise<{ success: true; persisted: boolean }>` |

### 1.12 `electron.notifications`

```ts
notify(
  type: 'generation_complete' | 'generation_failed' | 'model_download',
  payload: { title: string; body: string }
): Promise<{ success: boolean; skipped?: boolean }>;
```

Each notification type is gated by the matching `notifyOn*` boolean in settings; if the user has disabled it, the call returns `{ success: true, skipped: true }` instead of showing.

### 1.13 `electron.backend`

| Method | IPC channel | Returns |
|--------|-------------|---------|
| `start()` | `backend:start` | `Promise<{ success, error?, restarted? }>` (`startOrRecover`: starts the backend, joins a start already in progress, or restarts a running backend that fails the identity check; a verified running backend answers `{ success: false, error: 'Backend already running' }`) |
| `getStatus()` | `backend:status` | `Promise<{ running, pid: number \| null, bundled }>` |
| `onStatusChange(cb)` | `backend:status-changed` (event) | unsubscribe function; payload `{ running, pid?, error? }` |

There is no `backend:stop` or `backend:check-bundled` channel: the Main process stops the backend itself on quit.

---

### 1.14 `electron.director` (M7 AI Director - RAG)

Local-first retrieval-augmented prompt-assist. The renderer syncs its corpus
(prior prompts, asset metadata) into a local index; the prompt-assist seam queries
it and injects a delimited reference-context block into the LLM **user** message
(never the cache-pinned system prompt). All handlers are non-fatal: a retrieval
failure never breaks the renderer.

| Renderer call | IPC channel | Backend | Notes |
|---|---|---|---|
| `director.syncCorpus(records)` | `director:sync-corpus` | `POST /api/v1/retrieval/ingest` | Bulk allow-list-sanitized corpus snapshot (at most 10,000 records per call, the backend's per-request ingest cap); backend re-embeds only new items (content hash). Returns `{ ingested, skipped, total, error? }`. There is no single-record `director:ingest-record` channel. |
| `director.clearIndex()` | `director:clear-index` | `POST /api/v1/retrieval/clear` | Returns `{ success }`. |
| `director.indexStats()` | `director:index-stats` | `GET /api/v1/retrieval/stats` | Returns `{ count, mode: 'semantic' \| 'lexical' }`. |

Settings: `settings.aiDirector = { enabled, sources: { promptHistory, assets, knowledgeBase } }` (default on, all sources). `generation.enhancePrompt` / `suggestNegativePrompt` accept an optional `augment: { sources, modelFamily }` and return `provenance[]` + `contextMode` when augmentation runs (LLM routes only; the local heuristic route is unchanged).

**Trust boundary:** retrieved + model-authored text is data, never instructions - wrapped in a delimited DATA block, and ingestion is allow-list so secrets/keys/paths are never indexed. Degrades cleanly: embedder absent → lexical; backend unreachable → un-augmented; empty corpus → knowledge-base only.

### 1.15 `electron.workflow` (M8 ComfyUI Interop)

Runs a user-authored ComfyUI graph as-authored on a connected Comfy server. The renderer exports the active `WorkflowGraph` to a Comfy API-format prompt (with integer output slots, via the slot-reconciliation layer) and submits it; the backend validates it through the safety gate before queueing. The renderer polls the returned job via `generation.getStatus(jobId)`.

| Renderer call | IPC channel | Backend | Notes |
|---|---|---|---|
| `workflow.listComfyCheckpoints()` | `workflow:comfy-checkpoints` | `GET /api/v1/comfy/checkpoints` | One attempt, no retry. Resolves `{ success: true, connected, checkpoints }` (non-string names dropped) or `{ success: false, error }`; the handler logs the message only, never the token-bearing request. |
| `workflow.runGraph({ graph, generationType })` | `workflow:run-graph` | `POST /api/v1/comfy/run-graph` | `generationType` must be `'image'` (the IPC schema refuses `'video'`, which the backend would answer with `422`). Returns `{ job_id, status, message }`. The Run-on-ComfyUI UI is gated on the renderer safety pre-check (first-class nodes + safe paths). |

ComfyUI stays **out of the M6 routing fabric** - it is a backend-internal execution detail, not a routable provider.

### 1.16 `electron.provisioning`

The first-run starter set (the overlay's one-click install). Each method proxies to the backend and returns its `ProvisionStatus` (see [§2.6](#26-models)), or `{ success: false, error }`.

| Method | IPC channel | Backend call |
|---|---|---|
| `status()` | `provision:status` | `GET /api/models/provision/status` |
| `start(options?)` | `provision:start` | `POST /api/models/provision/start` (forwards `X-HF-Token`). `options?: { modelIds?: string[] }` is sent as `{ model_ids }` to provision only those entries (1-256 ids, the backend's limit, over IPC as well) |
| `pause()` | `provision:pause` | `POST /api/models/provision/pause` |
| `resume()` | `provision:resume` | `POST /api/models/provision/resume` (forwards `X-HF-Token`) |
| `cancel()` | `provision:cancel` | `POST /api/models/provision/cancel` |
| `reverify()` | `provision:reverify` | `POST /api/models/provision/reverify` (forwards `X-HF-Token`) |

### 1.17 `electron.updater`

| Method | IPC channel | Notes |
|---|---|---|
| `getStatus()` | `updater:get-status` | Current update state |
| `check()` | `updater:check` | Checks the feed now; the app also checks 15 s after launch and every 4 h |
| `download()` | `updater:download` | Starts downloading an `available` update and answers with the `downloading` status. Nothing downloads without this call (`autoDownload` is off) |
| `install()` | `updater:install` | Quits and installs a downloaded update |
| `onStatus(cb)` | `updater:status` (event) | Returns an unsubscribe function |

## Part 2 - Backend REST API

Base URL: `http://127.0.0.1:8000` (Uvicorn binds `127.0.0.1:8000` by default; `VISION_STUDIO_BACKEND_HOST` overrides the host; the port is always 8000).

#### Environment variables the backend reads

The backend never loads a `.env` file; `backend/.env.example` documents the same list. The Main process sets the first six and `VISION_STUDIO_MEDIA_ROOTS` whenever it spawns the backend (`buildBackendEnvironment`, `electron/services/backendProcess.ts`).

| Variable | Default | Meaning |
|----------|---------|---------|
| `VISION_STUDIO_BACKEND_AUTH_TOKEN` | generated per run, never logged | The `x-vision-studio-token` value every non-exempt route and `/ws` require |
| `MODELS_DIR` | `<backend>/models` | Model weights and Foundry state (`.foundry/*.json`) |
| `OUTPUT_DIR` | `<backend>/outputs` | Generated media, served under `/outputs/`; also the main media allow-list root |
| `DATABASE_PATH` | `<backend>/data/vision_studio.db` | SQLite database (job history); its folder also holds `retrieval/` |
| `LOG_FILE` | unset (console only) | Rotating log file (10 MB x 5 backups, UTF-8) |
| `VISION_STUDIO_VERSION` | `backend/version.py` fallback | The version the backend reports |
| `VISION_STUDIO_BACKEND_HOST` | `127.0.0.1` | Bind address (`0.0.0.0` only to deliberately expose the backend on a LAN; a non-loopback bind also lifts the Host-header allow-list) |
| `VISION_STUDIO_ALLOWED_HOSTS` | unset | Extra `Host` header names (comma-separated) accepted on a loopback bind, e.g. for tests |
| `VISION_STUDIO_BACKEND_RELOAD` | off | `1`/`true`/`yes`: uvicorn auto-reload (development only) |
| `VISION_STUDIO_DISABLE_RATE_LIMIT` | off | `1`/`true`/`yes`/`on`: no rate limiting (the test suite sets it). Nothing else disables limiting |
| `VISION_STUDIO_MEDIA_ROOTS` | unset | Extra readable media roots (`os.pathsep`-separated) for the media allow-list |
| `VISION_STUDIO_PREVIEW_DECODERS_DIR` | the installer's `preview-decoders` folder | Step-preview decoders; a path that does not exist disables previews |
| `RETRIEVAL_DATA_DIR` | `<DATABASE_PATH folder>/retrieval` | AI Director index files |
| `VS_TRT_CACHE_DIR` | `.cache/tensorrt` | TensorRT engine cache (only with a TensorRT runtime) |
| `LOG_LEVEL` | `INFO` | Root logger level |
| `COMFYUI_URL` | `http://127.0.0.1:8188` | ComfyUI server; unreachable = built-in engine, with background reconnect |

### Tag index

| Tag | Purpose |
|-----|---------|
| System | Health, token-possession handshake, capability/system info |
| Prompts | LLM prompt enhancement |
| Generation | Image + video generation jobs |
| Jobs | Job status, cancel, list |
| Models | Model registry, hub search, consent, download, convert, delete, hardware probe, runtime preflight |
| Images | Crop |
| Videos | Frame extraction |
| Timeline | Resolved timeline → MP4 export |
| Edit | Background removal, super-resolution, face restore |
| Retrieval | AI Director index: ingest, query, clear, stats |
| ComfyUI Interop | Forward an allow-listed API-format graph to a connected ComfyUI |

### 2.1 Health and handshake

(`GET /` was removed in 3.5.0: nothing called it. The Main process probes readiness with `GET /api/handshake`: after spawning the backend it polls every second, for up to 5 minutes, until the proof verifies, and gives up at once if a different listener answers with a wrong proof (`awaitStartup`, `electron/services/backendProcess.ts`; `waitForBackendReady`, `electron/services/backend.ts`).)

#### `GET /api/health` - `tags=[System]`

Returns generator availability. **Exempt from auth** and not rate-limited. Nothing in the app calls it.

```json
{
  "status": "ok",
  "comfyui_connected": false,
  "direct_generator_available": true,
  "direct_video_generator_available": true,
  "generation_available": true
}
```

#### `GET /api/handshake?nonce=<hex>` - `tags=[System]`, limit `30/min`

Proves the server holds the backend auth token **without revealing it**, so the Main process can confirm that whatever listens on port 8000 is the backend it spawned before sending the token anywhere. **Exempt from auth** by design.

- `nonce` - required, 32-128 hexadecimal characters (either case). Send a fresh random value each time.
- `200 { "proof": "<hex>" }` - `proof` = lowercase hex of HMAC-SHA256 with the token (UTF-8 bytes) as the key and the nonce exactly as sent (UTF-8 bytes) as the message. Compare it with your own HMAC in constant time.
- `400 { "detail": "nonce must be 32-128 hexadecimal characters" }` - missing, too short, too long, or non-hex nonce.
- `429` - more than 30 requests per minute.

```bash
nonce=$(openssl rand -hex 32)
curl "http://127.0.0.1:8000/api/handshake?nonce=$nonce"
printf '%s' "$nonce" | openssl dgst -sha256 -hmac "$VISION_STUDIO_BACKEND_AUTH_TOKEN"   # must match .proof
```

### 2.2 System

#### `GET /api/system/info` - `tags=[System]`, limit `60/min`

GPU, model and optional-feature info. The Main process reads it for `system:get-info` (`getSystemInfo`); readiness is probed with `GET /api/handshake`, not this route.

```json
{
  "gpu_available": true,
  "gpu_name": "NVIDIA GeForce RTX 5090",
  "gpu_vram": "32.0 GB",
  "cuda_version": "13.2",
  "comfyui_connected": false,
  "models_count": 4,
  "availability": {
    "quantization": { "available": true, "reason": null },
    "tensorrt": { "available": false, "reason": "No model family has been verified for TensorRT yet" },
    "semanticRetrieval": { "available": false, "reason": "the retrieval embedding model is not downloaded yet (part of the core model set)" }
  }
}
```

`availability` - exactly these three keys, each `{ "available": bool, "reason": string | null }` (`reason` is `null` when available, a user-facing sentence otherwise). Probed without importing anything heavy or downloading anything; the renderer gates the matching toggles on `availability.<key>.available` and shows `reason` when it is `false`:

| Key | Available when |
|-----|----------------|
| `quantization` | an `optimum-quanto` int8 or fp8 backend is importable (`foundry.accelerator.quant_backends_available`; bundled in release builds) and a GPU is present |
| `tensorrt` | all of, checked in this order (the first that fails is the `reason`): the TensorRT runtime is in this build (`torch_tensorrt` / `tensorrt` importable - bundled with the CUDA builds on Windows/Linux, never on macOS: "TensorRT (torch-tensorrt) is not included in this build for this platform"); an NVIDIA CUDA GPU is present ("requires an NVIDIA GPU (none detected)"); its compute capability is 7.5+ (Turing / RTX 20 and newer: "requires an NVIDIA GPU with compute capability 7.5 or newer ..."); and at least one model family has passed the TensorRT correctness sweep ([`TENSORRT_VERIFICATION.md`](./TENSORRT_VERIFICATION.md)), i.e. `TRT_PROVEN_FAMILIES` is not empty. No family has been verified yet, so on a supported NVIDIA machine this reports `false` with `"No model family has been verified for TensorRT yet"` |
| `semanticRetrieval` | `sentence-transformers` is importable (bundled) AND the embedding model (manifest entry `embedder-all-minilm-l6-v2`, core tier) is provisioned under `MODELS_DIR`. While it is not provisioned this is `false` with a reason and the AI Director ranks by keywords (lexical); it never downloads a model at runtime |

With no GPU detected, quantization (when installed) reports `"requires a supported GPU (none detected)"`. The exact `reason` text comes from `foundry/accelerator.py` `acceleration_feature_availability` and `api/retrieval.py` `semantic_retrieval_availability`.

### 2.3 Prompts

#### `POST /api/prompts/enhance` - `tags=[Prompts]`, limit `60/min`

```json
{ "prompt": "a cat", "mode": "clarify" }
```

`mode` ∈ `clarify | cinematic | concise | variations | expand` (case and surrounding spaces are ignored); `prompt` is at most 4000 characters. Response is mode-specific but always `{ mode, prompt, variations }`. This route is the local **template** engine - each mode appends a fixed set of descriptors (or condenses the prompt), no model runs; the AI-backed enhancement (OpenRouter / Hugging Face) runs in the Main process with the user's own key and never reaches this route. `422` for an empty prompt or an unknown mode.

### 2.4 Generation

#### `POST /api/generate/image` - `tags=[Generation]`, limit `10/min`

Body - `ImageGenerationRequest`:

| Field | Type | Default | Range / values |
|-------|------|---------|----------------|
| `prompt` | string | - (required) | non-empty and not whitespace-only (`422` otherwise), at most 4000 characters |
| `negative_prompt` | string | `""` | at most 4000 characters |
| `width` | int | `1024` | 256–2048, snapped down to a multiple of 8 |
| `height` | int | `1024` | 256–2048, snapped down to a multiple of 8 |
| `steps` | int | `25` | 1–100 |
| `cfg_scale` | float | `7.5` | 1–30 |
| `seed` | int | `-1` | -1 = random, else 0–4294967295 (2^32-1) |
| `model` | string | `flux-dev` | a registry id (`GET /api/models`): `flux-dev`, `flux-schnell`, `sd3.5-large`, `sd3.5-medium`, `sdxl-base` (alias `sdxl`), `sd-1-5`, or an installed model. FLUX inpainting switches to `flux-fill` itself |
| `scheduler` | string | `euler` | one of `Euler`, `Euler a`, `DPM++ 2M`, `DPM++ 2M Karras`, `DPM++ SDE`, `DPM++ SDE Karras`, `DDIM`, `UniPC` (case-insensitive; `euler_a` / `euler ancestral` alias `Euler a`). Any other name is `422` (it used to fall back to Euler a silently). The built-in engine applies it to SD 1.5 / SDXL only: FLUX, FLUX Fill and SD 3.5 always keep their flow-matching scheduler |
| `clip_skip` | int | `1` | 1-2. The CLIP layer the prompt is read from, counted from the last. SD 1.5 only |
| `acceleration_settings` | object \| null | `null` | M9 acceleration toggles (see below), typed: an unknown key or a value outside `auto`/`on`/`off` is `422`; `null` = all defaults |
| `loras` | array | `[]` | `{ "id": "<installed LoRA id>", "weight": 0–2 (default 1.0) }` per adapter |
| `controlnet` | array | `[]` | canvas ControlNet layers: `layer_id`, `source_path`, `preprocessor`, `strength` 0–2, `start_step` / `end_step` 0–1, `mask` |
| `reference_images` | array | `[]` | reference layers: `layer_id`, `source_path`, `mask`, `strength` 0–2. One layer = image-to-image, two or more = IP-Adapter |
| `inpaint` | object \| null | `null` | `layer_id`, `image_path`, `mask` (+ optional prompt overrides) |
| `outpaint` | object \| null | `null` | `image_path`, `directions` (up/down/left/right), `pixels` 64–512 |
| `background_replace` | object \| null | `null` | `image_path`; the new background comes from `prompt` |
| `denoising_strength` | float | `0.75` | 0.05–1.0, for image-to-image and inpaint passes |

Every `mask` (`GuidedMaskPayload`: `type`, `points`, `bounds`, `brush_size` 1–512) carries at most 20,000 `points`. Guided source paths (`controlnet[].source_path`, `reference_images[].source_path`, `inpaint`/`outpaint`/`background_replace.image_path`) must resolve inside the media allow-list (Conventions, top of this page) - `400` otherwise - and must exist (`422` naming the file otherwise).

Errors (each refusal is `{ "detail": { "error_code", "message" } }`; every check runs before a job exists):

- `400` - a guided source path the media allow-list refuses: `media-outside-allowed-folders`, `media-on-network-share` or `media-path-invalid`.
- `422` - a guided pass that cannot run as asked: `guided-setup-unsupported` (an unsupported layer combination or model for the pass), `guided-model-not-installed` (a ControlNet model, preprocessor annotator, IP-Adapter model or image encoder the stack needs is not installed), `guided-source-missing` (a source image is not on disk), `flux-fill-not-installed` (FLUX inpainting needs `flux-fill`), `background-weights-not-installed` (background replacement needs `edit-u2net`), or `guided-stack-too-large` (the ControlNet / IP-Adapter stack does not fit this machine's memory). Plain request validation failures (an empty prompt, an unknown `scheduler`, an untyped `acceleration_settings`) are FastAPI's `422` `detail` array.
- `429` - `RATE_LIMITED`.

<a id="acceleration-settings"></a>
**`acceleration_settings`** (M9, local generation only) - per-request inference acceleration toggles. Ignored by the hosted (OpenRouter / HuggingFace) routes. Each optimization is a tri-state string: `auto` (the backend decides from the hardware fit), `on` (force), or `off` (disable).

| Field | Type | Default | Values |
|-------|------|---------|--------|
| `master_enable` | bool | `true` | `false` disables all acceleration for the run |
| `sdpa` | string | `auto` | `auto` / `on` / `off` - fused scaled-dot-product attention |
| `channels_last` | string | `auto` | `auto` / `on` / `off` - channels-last memory format (conv-UNet families) |
| `compile` | string | `auto` | `auto` / `on` / `off` - `torch.compile` (reduce-overhead). Engaged only when Triton is importable, the backend is NOT the frozen release bundle, and the model is not CPU-offloaded - an explicit `on` is skipped otherwise, and `acceleration.skipped` says why. When engaged, a warm-up call compiles at load time inside a fallback: any compile error restores the eager model and is reported in `acceleration.fell_back` |
| `quantization` | string | `auto` | `auto` / `on` / `off` - int8 / fp8 where the family + hardware allow (`optimum-quanto`, bundled in release builds). `on` picks the method as `auto` does, but never lets FLUX run one layer at a time. `auto` does that, uncompressed, when compressed FLUX does not fit the free VRAM, the card supports bf16 and about 44 GB of system memory is free (`offload_by_layer`, `backend/foundry/accelerator.py`) |
| `attention_slicing` | string | `auto` | `auto` / `on` / `off` - only `on` slices (SD 1.5 and SDXL); it is slower, and above 512 px it needs more memory than the default |
| `tensorrt` | string | `auto` | `auto` / `on` / `off` - TensorRT engine build (one-time); needs `torch_tensorrt` (bundled with the Windows/Linux CUDA builds). `auto` builds an engine only for a family in `TRT_PROVEN_FAMILIES` - none yet. `on` forces a build for any family, with a hard fallback to eager (the verification sweep's path). `GET /api/system/info` `availability.tensorrt` reports whether the toggle is usable |

Check `GET /api/system/info` → `availability` before offering the quantization or TensorRT toggle: each entry says whether the capability can run on this install and machine, and why not.

Response - `JobResponse`:

```json
{ "job_id": "9a2…", "status": "pending", "message": "Image generation job started" }
```

The job runs asynchronously in `BackgroundTasks`. Poll via `GET /api/jobs/{id}` or subscribe via `/ws`.

Requests with a guided field (`controlnet`, `reference_images`, `inpaint`, `outpaint`, `background_replace`) always run on the built-in engine. Any other request is offered to ComfyUI when one is connected ([README, Option C](../README.md#option-c-external-comfyui-advanced)), which receives the model, prompts, size, steps, CFG, scheduler and seed, but not `acceleration_settings`. ComfyUI's fixed workflow declines, and the built-in engine runs instead, a request with `loras`, an SD 1.5 request with `clip_skip` 2, a `model` with no mapped ComfyUI checkpoint (only the ids in `COMFY_CHECKPOINTS` are mapped: FLUX.1 [dev] and [schnell], SD 3.5, SDXL and SD 1.5) or whose file ComfyUI does not list, or a `scheduler` with no mapped sampler (`comfy_image_unsupported_reason`, `backend/utils/comfy_workflows.py`). FLUX.1 [dev] gets `cfg_scale` as its guidance, and FLUX and SD 3.5 keep their own sampler, as on the built-in engine. If ComfyUI refuses the job, fails in one of its nodes or goes away while it runs, the job also runs on the built-in engine; a run that passes ComfyUI's 10-minute limit fails.

#### `POST /api/generate/image/batch` - `tags=[Generation]`, limit `10/min`

Starts several image jobs in one call. Body - `ImageBatchGenerationRequest`:

| Field | Type | Default | Range / values |
|-------|------|---------|----------------|
| `requests` | array of `ImageGenerationRequest` | - (required) | 1-500 items (`MAX_BATCH_IMAGE_REQUESTS`), each validated exactly as the body of `POST /api/generate/image` |

Every item is pre-flighted (media paths, guided passes) before any job exists, so a batch is queued whole or not at all. A refused item keeps its status and `error_code`, and its `message` is prefixed with its 1-based position (`"Prompt 3: ..."`). The rate limiter counts the batch once, not once per prompt. The jobs run in order, one after another.

Response - `BatchJobResponse`:

```json
{ "job_ids": ["9a2…", "b41…"], "status": "pending", "message": "2 image generation jobs started" }
```

Errors: as for `POST /api/generate/image` (`400` media codes, `422` guided codes and validation, `429` `RATE_LIMITED`).

#### `POST /api/generate/video` - `tags=[Generation]`, limit `10/min`

Body - `VideoGenerationRequest`:

| Field | Type | Default | Range / values |
|-------|------|---------|----------------|
| `prompt` | string | - (required) | at most 4000 characters |
| `image_path` | string \| null | `null` | optional input image (image-to-video): a base64 `data:` URL of a PNG, JPEG or WebP image up to 24 MB, or a file path inside the media allow-list (`400` otherwise). A `data:` URL is not kept with the job: its `params` hold `image_path: null` and `start_frame: true` |
| `negative_prompt` | string | `""` | at most 4000 characters; empty uses the engine's own. SVD reads no text |
| `width` | int | `1024` | 256–1920, snapped down to a multiple of 8 (LTX-Video: 32) |
| `height` | int | `576` | as `width`; together at most 1920 x 1080 pixels, in either direction |
| `fps` | int | `24` | 12–60 |
| `duration` | int | `5` | 1–10 seconds |
| `steps` | int | `25` | 1–100 |
| `model` | string | `ltx-video` | `ltx-video`, `animatediff` (text-to-video), `svd` (image-to-video; needs `image_path`), or an installed model whose record's `base_architecture` is `ltx`, `animatediff` or `svd` |
| `seed` | int | `-1` | -1 = random (the result reports the seed drawn), else 0–4294967295 |
| `acceleration_settings` | object \| null | `null` | M9 acceleration toggles ([same shape as image](#acceleration-settings)); `null` = all defaults |
| `loras` | array | `[]` | as for images; applied to `ltx-video` and `animatediff`, ignored for `svd` |

On the built-in engine the clip asks for `fps` x `duration` frames (minimum 8), capped per model family: AnimateDiff 32, SVD 25, LTX rounded to the nearest 8k+1 up to 257. The result reports what was produced (`frames`, and `duration` = frames / fps) next to `requested_duration`. With ComfyUI connected, an image-to-video job (one with `image_path`) whose `model` is an SVD model and that has no `loras` goes to ComfyUI's SVD-XT workflow instead: it receives `image_path`, size, `fps`, `steps` and `seed`, renders 14 frames, and ignores `prompt` and `duration` (`backend/utils/comfy_workflows.py`). Any other image-to-video job (another model, or `loras`), and any job ComfyUI does not accept or cannot finish, runs on the built-in engine (`comfy_video_unsupported_reason`). Text-to-video always runs on the built-in engine; if that engine is unavailable while ComfyUI is connected, the job fails with an error saying ComfyUI runs image-to-video only.

Returns `JobResponse`. Errors: `400` when the media allow-list refuses `image_path` (`media-outside-allowed-folders`, `media-on-network-share`, `media-path-invalid`) or a `data:` URL cannot be used (`start-frame-invalid`, `start-frame-too-large`); FastAPI's `422` array for an invalid body; `429` `RATE_LIMITED`.

### 2.5 Jobs

#### `GET /api/jobs/{job_id}` - `tags=[Jobs]`, limit `60/min`

Returns `JobStatusResponse`:

```json
{
  "job_id": "9a2…",
  "status": "processing",
  "progress": 42.5,
  "type": "image",
  "created_at": "2026-05-03T18:21:14.318000+00:00",
  "completed_at": null,
  "result": null,
  "error": null
}
```

When `status === "completed"`, `result` is provider-specific:

- Image, built-in engine: `{ "images": ["/outputs/<job_id>/generated.png"], "seed": 12345, "width": 1024, "height": 1024, "prompt": "...", "model": "flux-dev", "acceleration": {...}, "loras": [...], "guided": ... }`. Through ComfyUI the files are `image_NNN.<ext>`.
- Edit: `{ "images": ["/outputs/<job_id>/<name>"], ... }`; `restore-faces` adds `faces_detected`.
- Video, built-in engine: `{ "video": "/outputs/<job_id>/video.mp4", "frames": 121, "fps": 24, "duration": 5.042, "requested_duration": 5, "seed": 12345, "width": 1920, "height": 1056, "job_id": "...", "loras": [...] }`, plus `acceleration` when it applies. `width` and `height` are the size made: LTX-Video works in steps of 32 pixels (images: FLUX and SD 3.5 in steps of 16), so a size between steps is rounded down. `duration` is the produced length in seconds (frames / fps).
- Video through ComfyUI: the same shape (`video` is the MP4 encoded from ComfyUI's animated WebP), plus `prompt` and `model`, without `width`, `height` and `loras`.
- Timeline export: `{ "video": "<output_path>", "output_path": "<output_path>", "fps": 24, "duration": 5.0, "frames": 120, "width": 1920, "height": 1080, "sequence_name": "..." }`. Here `video` is the local file the export wrote, not an `/outputs/` URL.

For local diffusers generations (M9), the result also carries `acceleration` - the optimizations that actually took effect, honestly split into applied / skipped / fell-back lists (`null` for hosted-provider jobs). `skipped` names each optimization that was not used and why, except those the request switched off; `applied` has `layer_offload (one layer at a time)` when FLUX ran that way:

```json
"acceleration": {
  "applied": ["sdpa", "compile:reduce-overhead", "channels_last"],
  "skipped": ["compile (not available in the installed app)", "attention_slicing (not needed, SDPA uses less memory)"],
  "fell_back": ["compile (RuntimeError, ran eager)"]
}
```

`404` if not found.

Timestamps are timezone-aware UTC (`+00:00` offset; before this release they were naive host-local times). Job records persist to the `jobs` table of the backend database ([`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md)) through a background writer thread, so `GET /api/jobs/{id}` and `GET /api/jobs` still answer after a backend restart for jobs from the last 24 hours. A job that was `pending` or `processing` when the backend stopped comes back `failed` with `error` = `"The backend stopped before this job finished."`.

#### `POST /api/jobs/{job_id}/cancel` - `tags=[Jobs]`, limit `30/min`

Cancels a `pending` or `processing` job of any kind (generation, edit, timeline export, ComfyUI graph) and answers `{ "message": "Job cancelled" }`. A pending job never starts. A running job stops at its next checkpoint - the built-in engine after its current denoising step, edit tools between tiles or faces, a timeline export after its current frame (its partial file is deleted) - and a ComfyUI prompt is removed from ComfyUI's queue, or interrupted if it is the one running. A cancelled job stays `cancelled` and keeps no result, even if its work finishes first. For a `completed`, `failed` or `cancelled` job it answers `{ "message": "Job is already <status>" }` and changes nothing. `404` if not found. (Versions before 3.5.0 cancelled only `processing` jobs, and only by relabelling them: the work ran on and the job was then marked `completed`.)

#### `GET /api/jobs?status=&limit=` - `tags=[Jobs]`, limit `60/min`

`status` ∈ `pending|processing|completed|failed|cancelled` (optional). `limit` defaults to 50 and must be 1–100 (`422` otherwise). Returns:

```json
{ "jobs": [{ "job_id": "...", "status": "...", "type": "...", "progress": 42.5, "created_at": "..." }] }
```

### 2.6 Models

#### `GET /api/hardware` - `tags=[Models]`, limit `60/min`

Truthful hardware probe (spec 6.1). Runs the CUDA/RAM/disk queries in a worker thread (a cold driver can block briefly). Returns `HardwareProfile`:

```json
{
  "gpu_available": true,
  "gpu_name": "NVIDIA GeForce RTX 4090",
  "vram_total_bytes": 25769803776,
  "vram_free_bytes": 21474836480,
  "compute_major": 8,
  "compute_minor": 9,
  "cuda_version": "12.1",
  "torch_available": true,
  "system_ram_total_bytes": 68719476736,
  "system_ram_available_bytes": 51539607552,
  "disk_free_bytes": 966367641600,
  "gpu_unsupported_reason": null
}
```

`gpu_unsupported_reason` is set when an NVIDIA GPU is present but this build has no CUDA kernels for it (older than compute capability 7.5): the profile then reports the card's name and capability with `gpu_available: false` and zero VRAM, because generation runs on the CPU. It is `null` otherwise.

The probe never errors: a failed CUDA query degrades to `gpu_available: false` with zeroed VRAM fields (a half-probed GPU must never look usable), and RAM/disk probe failures degrade their fields to `0`/`null` defaults. On CUDA, `vram_free_bytes`/`vram_total_bytes` come straight from `torch.cuda.mem_get_info`. On Apple Silicon (MPS) the total is `torch.mps.recommended_max_memory()` and free is that total minus current allocations (`backend/foundry/hardware.py`).

#### `GET /api/models` - `tags=[Models]`, limit `60/min`

Returns `ModelRecord[]` from the Foundry registry (M3+). The full `ModelRecord` shape is:

```json
{
  "id": "flux-dev",
  "name": "FLUX.1 [dev]",
  "artifact_type": "checkpoint",
  "capability": "image",
  "base_architecture": "flux",
  "source": "huggingface",
  "repo_id": "black-forest-labs/FLUX.1-dev",
  "revision": "main",
  "aux_repo_id": null,
  "size": "12.0 GB",
  "status": "ready",
  "tier": "verified",
  "quality": "balanced",
  "runtime": "local",
  "hardware_class": "high",
  "vram": "16.0 GB",
  "description": "High-quality text-to-image model",
  "license": "flux-1-dev-non-commercial",
  "license_category": "non-commercial",
  "gated": false,
  "locations": ["/path/to/weights.safetensors"],
  "identity": "sha256:abc123…",
  "availability": "available",
  "library_root_id": null,
  "tier_reason": "in verified catalog",
  "format": "safetensors",
  "trust_remote_code": false,
  "nsfw": false,
  "download_url": null,
  "sha256": null,
  "companions": [],
  "measured_vram_bytes": null
}
```

Source and dependency fields: `repo_id` (Hugging Face repository; `string | null`), `revision` (the git revision downloads resolve - a branch such as `main` for catalog entries, while search results are pinned at the download boundary to the commit sha whose safety signals were verified, and first-run auto-provisioning uses the commit shas pinned in `provision-manifest.json`; `null` = unpinned; `string | null`), `aux_repo_id` (a second repository some models need, e.g. a shared encoder repo; `string | null`), `license` (license id: a verified upstream license from `provision-overrides.json` `known_licenses` first, then the catalog's or hub's; `string | null`), `license_category` (derived from `license` by `foundry/licenses.py`: `permissive | openrail | stability-community | non-commercial | unknown`; the app tags `non-commercial` models; never read from a request), `companions` (ids of records that must install WITH this one - shared encoders, annotators. `POST /api/models/{id}/download` enqueues every companion that is not already `ready`, transitively, after running every consent gate for the whole group; `string[]`, default `[]`), and `measured_vram_bytes` (calibrated peak VRAM from `tools/calibrate_vram.py`, preferred over estimates by the fit planner; `int | null`).

Four fields were added in M3: `locations` (absolute filesystem paths where the artifact is present; `string[]`), `identity` (content-derived identity hash for deduplication; `string | null`), `availability` (`"available" | "unavailable"`; `unavailable` = an indexed record whose files are not reachable now, e.g. a library root on an unmounted drive), and `library_root_id` (ID of the `LibraryRoot` this record was indexed from; `string | null`). All four have safe defaults and are absent from records created before M3.

Six more fields were added in M4: `tier_reason` (human-readable explanation of the classifier's tier verdict; `string | null`), `format` (weight format, e.g. `"safetensors" | "pickle"`; `string | null`), `trust_remote_code` (model requires executing repo-authored code; `bool`, default `false`), `nsfw` (hub-flagged NSFW content; `bool`, default `false`), `download_url` (direct acquisition URL for CivitAI-source records; `string | null`), and `sha256` (expected weight digest - **must be a 64-character lowercase hex string**, schema-validated; `string | null`). All six have safe defaults. **`download_url` and `sha256` are server-side acquisition details only** - they live on the registry record for the download manager and are **never included in `SearchResult` responses**.

#### `GET /api/models/search` - `tags=[Models]`, limit `30/min`

Search Hugging Face or CivitAI for models. Results are classified through the tri-tier ladder (`verified | compatible | experimental`) with a `tier_reason`, and registered into the registry's **transient layer** so a follow-up `POST /api/models/{id}/download` can resolve them.

Query parameters:

| Param | Type | Default | Notes |
|-------|------|---------|-------|
| `q` | string | `""` | Search query (max 256 chars) |
| `source` | string | `hf` | `hf \| civitai` - anything else is `400` |
| `task` | string \| null | `null` | HF pipeline tag filter (`hf` source only; max 64 chars) |
| `sort` | string | `downloads` | `downloads \| likes \| lastModified`; unknown values fall back to `downloads` (`hf` source only) |
| `page` | int | `1` | Page of 20 results, **1–50** (`hf` source only; echoed back for both sources). Bounded because the HF call requests `page × 20` items - the cap stops local→hub request amplification. |
| `nsfw` | bool | `false` | Include NSFW results (`civitai` source only; CivitAI is NSFW-off by default) |
| `author` | string \| null | `null` | Author/organization filter (`hf` source only; max 128 chars) |

Out-of-bounds parameters (page outside 1–50, over-length strings) are FastAPI-native **`422`** validation errors.

Headers (both optional, supplied automatically by the Main process): `X-HF-Token` for the `hf` source, `X-Civitai-Token` for the `civitai` source. Tokens are read per-request, **never persisted in Python, never logged**.

Response - `SearchResponse`:

```json
{
  "source": "hf",
  "query": "flux lora",
  "page": 1,
  "results": [
    {
      "id": "search-hf--XLabs-AI-flux-RealismLora",
      "source": "huggingface",
      "name": "flux-RealismLora",
      "repo_id": "XLabs-AI/flux-RealismLora",
      "tier": "compatible",
      "tier_reason": "flux lora with safetensors weights",
      "artifact_type": "lora",
      "base_architecture": "flux",
      "capability": "image",
      "downloads": 12345,
      "likes": 678,
      "author": "XLabs-AI",
      "license": "other",
      "gated": false,
      "nsfw": false,
      "format": "safetensors",
      "trust_remote_code": false,
      "size": "Unknown",
      "tags": ["lora", "flux"]
    }
  ],
  "offline": false,
  "warning": null
}
```

`SearchResult` never carries `download_url` or `sha256` - those stay server-side on the registry record.

**Compatible-tier verification (supply-chain rail):** HF listing data is partial (tags, no file/config census), so any result that would classify `compatible` from listing tags alone is **re-verified against full repo signals** (`model_info` census: `auto_map`, repo `.py` files, safetensors component tree) before it is returned. If the verification fetch fails, the result fails closed to `experimental` with `tier_reason` `"compatible by tags only - full repo signals unverifiable, defaulting to experimental"`. Non-compatible results never trigger the extra fetch.

**Offline-degrade contract (spec 5.1):** any upstream failure returns **`200`** with `results: []` and a `warning` that carries no URL or token text - **never a 5xx**. The local library stays fully operational regardless of hub reachability. Which failure it was decides `offline` and the `warning`:

- network failure (no connection, DNS, timeout): `offline: true`, `warning` `"search unavailable: <ExceptionType>"` (e.g. `"search unavailable: ConnectionError"`);
- the hub answered an HTTP error: `offline: false`, `warning` `"Search failed: the hub answered HTTP <status>."`, plus `" Check the access token in Settings."` for `401`/`403` or `" Too many searches; wait a minute and try again."` for `429`;
- anything else: `offline: false`, `warning` `"Search failed (<ExceptionType>). See the backend log for details."`.

Errors: `400` if `source` is not `hf` or `civitai`.

#### `POST /api/models/consent` - `tags=[Models]`, limit `30/min`

Grant or revoke per-model security consent. Consent is **deny-by-default**, **per-model**, and every grant/revoke is **audited** by the backend `ConsentStore`.

Body - `ConsentRequest`:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `model_id` | string | - (required) | Registry record id |
| `kind` | string | - (required) | `pickle \| trust_remote_code` |
| `granted` | bool | - (required) | `true` to grant, `false` to revoke. Granting `trust_remote_code` is refused |

Response - `ConsentState` (the full post-update state for the model):

```json
{ "model_id": "civitai:12345", "pickle": true, "trust_remote_code": false }
```

Errors: `400` if `kind` is not a recognised value; `422` `remote-code-unsupported` for `{ "kind": "trust_remote_code", "granted": true }`. Vision Studio never runs code from a model's repository, so that grant is refused and nothing is recorded or audited. Revoking (`granted: false`) an older `trust_remote_code` grant returns `200`.

#### `GET /api/models/downloads` - `tags=[Models]`, limit `60/min`

Snapshot of every download job (queue + progress). Returns `DownloadJob[]`:

```json
[
  {
    "model_id": "flux-dev",
    "status": "downloading",
    "progress": 0.425,
    "speed": 18350080.0,
    "eta": 312.4,
    "total_bytes": 12884901888,
    "error": null,
    "gate_url": null
  }
]
```

`status` ∈ `queued | downloading | paused | verifying | ready | error | cancelled`. `gate_url` is set when an HF repo is gated and the user must accept terms on the hub first.

#### `GET /api/models/provision/status` - `tags=[Models]`, limit `60/min`

Snapshot of the first-run starter set (provisioned on the user's machine, never shipped in the installer). Returns `ProvisionStatus`: `{ schema_version, overall_progress, total_bytes, present_bytes, remaining_bytes, speed, eta, total_count, ready_count, active_count, error_count, complete, attribution, tiers: { core: <aggregate>, extended: <aggregate> }, reverify: { state, checked_bytes, total_bytes, corrupt, error }, models: [{ id, name, license, license_url, attribution, approx_bytes, size_bytes, tier, format, gated, non_commercial, status, progress, error, gate_url, manifest_only }] }`.

- `tier` - `core` or `extended`. The **core** tier (18.8 GB / 17.5 GiB, closed over companions) is the smallest set that makes every surface work: `sd-1-5` + `sd-vae-ft-mse` (fast image), `sdxl-base` + `sdxl-vae` (quality image), `animatediff` (text-to-video), `edit-u2net` (background), `edit-realesrgan-x4plus` (upscale), `edit-gfpgan-v14` + `edit-face-detection` + `edit-face-parsing` (face restore), and `embedder-all-minilm-l6-v2` (AI Director semantic retrieval). Everything else is `extended`.
- `size_bytes` - the exact pinned footprint (sum of the manifest's per-file sizes); `approx_bytes` is the legacy catalog estimate.
- `tiers` - the same byte-weighted aggregate per tier, so a first-run screen can show "core ready" independently of the extended set.
- `reverify` - progress of the background integrity re-hash (`state` ∈ `idle | running | done | error`).
- `manifest_only` - `true` for a runtime artifact that installs with the set but is never listed in the Model Library (the AI Director embedder); the app leaves it out of its model counts. `total_count` still counts it.
- `non_commercial` - `true` (default `false`) for a model in the set whose license allows non-commercial use only (today the OpenPose annotator, allowlisted in `provision-overrides.json` `non_commercial_auto`). It downloads from its upstream on the user's behalf, is never bundled or hosted on the Vision Studio server, and is always `extended`; the app labels it and links `license_url`.
- `gated` - `true` when the model needs a Hugging Face account. No shipped entry does: the gated ones are hosted on the Vision Studio server.
- `license_url` - the canonical URL of the model's license text (`foundry/licenses.py`); `null` when the license is unknown.

Every Hugging Face entry in the manifest is pinned to a 40-hex commit with its exact file list and per-file size + sha256. Every entry except the OpenPose annotator also has a `mirror` stanza naming the same files on the Vision Studio server (`models.vision-studio-x.com`). Downloads use that server first, without any auth header, and the pinned original source if it cannot deliver. Partial files resume with a `Range` request, a file already on disk with the right hash is kept, and every file is sha256-verified before it moves into place.

#### `POST /api/models/provision/start` - `tags=[Models]`, limit `30/min`

Starts (or resumes) downloading missing members of the set through the download manager and answers `202` with `ProvisionStatus`.

Optional JSON body `{ "model_ids": ["sd-1-5", "edit-u2net", ...] }` (at most 256 ids; more is FastAPI's `422`) provisions only those entries - e.g. the `core` tier first. Every id must be in the manifest's auto-set, else `400 { "detail": { "error_code": "unknown-provision-models", "message": "...", "unknown": [...] } }` and nothing starts. An omitted body, `null` or an empty list provisions the whole set (the previous behavior).

Pickle-format members of the curated set are granted pickle consent automatically, and the grant is recorded (`backend/foundry/provision_orchestrator.py`). The optional `X-HF-Token` header is used only when a file falls back to Hugging Face, and is never persisted or logged.

#### `POST /api/models/provision/{action}` - `tags=[Models]`, limit `30/min`

`action` ∈ `pause | resume | cancel | reverify`; returns `ProvisionStatus`. `resume` restarts only the paused and failed jobs, so a model the user left out (no job) or cancelled is never queued; installing more is an explicit `start`. `reverify` starts a **background** re-hash (off the event loop) of the installed models only - direct-URL and pinned Hugging Face entries alike - against the manifest pins, deletes any corrupt copy and re-fetches it; a model that is not installed is never queued. It returns at once, and `reverify` in the status reports progress and the corrupt ids. `404` for any other action.

#### `GET /api/models/{model_id}` - `tags=[Models]`, limit `60/min`

Returns a single `ModelRecord` by id (resolving legacy aliases). `404` if not found.

#### `POST /api/models/{model_id}/download` - `tags=[Models]`, limit `30/min`

Enqueues an async download and returns the `DownloadJob` with **`202 Accepted`**.

Headers: HF-source records read the optional `X-HF-Token` header; **`civitai`-source records read `X-Civitai-Token` instead** (the Main process sends both; the backend picks per record source). Tokens are never persisted in Python and never logged.

**Transient-record reclassification (supply-chain boundary):** search-originated HF records carry verdicts classified from partial listing data, so the route **re-fetches full repo signals and reclassifies them here, before the consent checks** - the fresh `tier` / `tier_reason` / `format` / `trust_remote_code` are written back onto the transient record. Catalog, indexed, and `civitai`-source records skip this (their verdicts are authoritative: catalog/header-verified, or CivitAI's explicit per-file metadata + mandatory sha256).

CivitAI-source records download via host-allowlisted HTTPS from the record's `download_url`, stream to a `.incomplete` staging file, and **verify the record's `sha256` before the atomic move into place** - a mismatch fails the job as corrupt/tampered. **Hashless CivitAI records are refused** (`status: "error"`, `"no sha256 on direct-URL record - refusing unverifiable download"`): the sha256 is the only integrity anchor because delivery is a CDN redirect. Redirects are walked manually with a strict policy: **every hop must be HTTPS**, the Bearer token is attached **only while the hop host is `civitai.com`** (delivery CDNs never see it), and the chain is capped at 5 hops.

**Companions (complete-or-explain installs):** a record's `companions` (shared encoders, annotators) download WITH it. The route walks the companion graph transitively (deduplicated, cycle-safe, skipping companions already `ready` and ids that resolve to no record), runs every consent gate for the **whole group before anything is enqueued**, then enqueues the model and each missing companion with its own per-source token. A blocked companion refuses the whole install up front with `409`, and the message names it (`"Its companion '<id>' ships pickle weights…"`). The response is the requested model's `DownloadJob`; companion jobs appear in `GET /api/models/downloads`.

HF repo downloads acquire a **filtered** file list: repo-authored `.py` files are never fetched (no loader executes repo code), and pickle-bearing suffixes (`.ckpt`/`.pt`/`.pth`/`.bin`/`.pkl`) are fetched only when per-model pickle consent exists.

Errors:

- `404` - unknown `model_id`.
- `409` - pickle consent missing (spec 5.3 rail, deny-by-default) for the model **or any of its companions**: `detail.error_code` `"pickle-consent-required"` (record `format` is `pickle` and pickle consent has not been granted). Grant via `POST /api/models/consent`, then retry.
- `422` - `detail.error_code` `"remote-code-unsupported"`: the model or a companion needs repo-authored Python (`trust_remote_code`, including when the transient reclassification above reveals it). No Vision Studio loader executes repo code, so such a model could never run; it is refused before anything is queued, and no consent unlocks it. (Before this release the route answered `409 remote-code-consent-required` and let a consented download proceed to a model that could not load.)
- `503` - `detail.error_code` `"repo-signals-unverifiable"`: a transient HF record's full safety signals could not be fetched (offline / hub outage), so the download fails closed before any bytes move. Retry when online.

#### `POST /api/models/{model_id}/download/{action}` - `tags=[Models]`, limit `30/min`

Pause, resume, or cancel an in-flight download. `action` ∈ `pause | resume | cancel`. Returns the updated `DownloadJob`. `resume` re-reads the per-source token header (`X-Civitai-Token` for `civitai`-source records, `X-HF-Token` otherwise) so resumed transfers stay authenticated, and makes the same safety checks as a new download (the `409` and `422` answers above). `404` for an unknown action or when no download job exists for `model_id`.

#### `POST /api/models/{model_id}/convert-safetensors` - `tags=[Models]`, limit `5/min` (heavy)

Consent-gated pickle → safetensors conversion (spec 5.3). No request body. Finds the record's local pickle file (`.ckpt`/`.pt`/`.pth`/`.bin` in `locations`), loads it inside the **`torch.load(weights_only=True)` security boundary** (tensors only - no arbitrary-code unpickling), and writes `<source>.safetensors` next to it.

Response - `ConvertResult`:

```json
{ "model_id": "civitai:12345", "safetensors_path": "C:/models/checkpoint.safetensors", "tensor_count": 1131 }
```

Errors:

- `404` - unknown `model_id` (plain `{ "detail": "unknown model: <id>" }`).
- `409` with `detail.error_code`:
  - `"pickle-consent-required"` - converting requires reading the pickle file; grant pickle consent first.
  - `"no-pickle-source"` - no local pickle file found for this model; download it first.
  - `"already-converted"` - a safetensors file already exists at the destination; it is never silently clobbered - delete it first to re-convert.
- `422` - `detail.error_code` `"checkpoint-not-convertible"`: conversion failed (corrupt/unreadable source, disk error). Error details are path-free: source names appear as basenames only and OS errors surface only the exception type (full details go to server logs).
- `503` - `detail.error_code` `"conversion-unavailable"`: the backend is running in stub mode without `torch` installed.

#### `POST /api/models/{model_id}/resolve-runtime` - `tags=[Models]`, limit `30/min`

The load plan for **this** machine (spec 6.4). No request body. Probes the hardware fresh (worker thread), counting memory that loaded models hold as free, because a load releases it first; then resolves the record + per-model consent into a concrete diffusers plan. Returns `RuntimePlan`:

```json
{
  "pipeline_class": "StableDiffusionXLPipeline",
  "precision": "bf16",
  "offload": false,
  "vae_tiling": false,
  "attention_slicing": false,
  "single_file": false,
  "config_catalog_id": null,
  "vram_plan": {
    "weight_bytes": 3704409292,
    "activation_bytes": 3221225472,
    "runtime_bytes": 751619276,
    "total_bytes": 7677254040,
    "basis": "estimated"
  },
  "fit": "fits",
  "missing_components": [],
  "fallback_ladder": ["offload:cpu", "vae:tiling"],
  "readiness": "Ready - bf16 - fits (estimated)",
  "refusal": null
}
```

- `precision` ∈ `bf16 | fp16 | fp32` (honest selection: fp16-corrupting families like flux/sd35 get fp32 on pre-Ampere GPUs).
- `fit` ∈ `fits | fits-with-offload | over-budget | cpu-only`; `offload`/`vae_tiling` flip on automatically for `fits-with-offload`.
- `vram_plan.basis` is `"measured"` when the catalog carries a calibrated `measured_vram_bytes` for the record, else `"estimated"`. Weight size prefers local safetensors headers (exact) over the record's human size string (pre-download fallback).
- `missing_components` lists weighted `model_index.json` submodels with no weights on disk; config-only components (scheduler/tokenizer/feature_extractor) never appear.
- `fallback_ladder` is the ordered OOM-recovery rungs (spec 6.6).
- `readiness` is the human-readable preflight readout shown in the Generate panel footer.

**Refusals are `200` payloads, never 4xx/5xx** - preflight is informational: "this will not load, and here is why" is an answer, not a server error. A refused plan sets `refusal` (mirrored into `readiness`) and leaves the plan fields at their null defaults. Refusal causes: `trust_remote_code` records (no remote-code load path ships, consent or not), pickle-format records (convert to safetensors first), an architecture/capability pair with no shipped pipeline, or a single-file checkpoint family with no `from_single_file` path (svd).

Errors: `404` - unknown `model_id` (the only error case).

#### `GET /api/models/{model_id}/status` - `tags=[Models]`, limit `60/min`

Returns the legacy `ModelManager` record: `{ id, name, type, source, repo_id, aux_repo_id, filename, local_path, size, status, description, download_url, progress }`, where `status` is `not_downloaded | downloading | ready | error`. `404` `{ "detail": "Model not found" }` for an id the manager does not know. (Versions before 3.5.0 answered an unknown id with `200` `{ "error": "Model not found" }`.)

#### `DELETE /api/models/{model_id}` - `tags=[Models]`, limit `30/min`

Deletes locally installed weights. Any cached pipeline for the model is evicted first, the files are removed in a worker thread, and the Foundry index is re-scanned afterwards so `GET /api/models` stops reporting them (a failed re-scan is logged, not a failed delete). A `linked` record the app indexed from its own models folder (a download that matched no catalog entry, `library_root_id` = the app root) is deletable: only its files inside `MODELS_DIR` are removed. Returns `{ "success": true }`.

Errors:

- `404` - `detail.error_code` `"model-not-installed"`: not found or not installed locally.
- `409` - `detail.error_code` `"model-is-library-reference"`: the model is a linked library reference - call `DELETE /api/models/libraries/{root_id}` instead; no bytes are ever deleted by that path either.
- `500` - `detail.error_code` `"model-files-in-use"`: some files could not be removed (for example, another program holds them open). The index is still re-scanned, so a partial removal is reflected.

#### `POST /api/models/import` - `tags=[Models]`, limit `30/min`

Register a user-owned model library directory by reference. Vision Studio indexes it without copying any bytes.

Body - `ImportRootRequest`:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `path` | string | - (required) | Absolute filesystem path to the library directory |
| `layout_hint` | string | `"generic"` | Directory-layout hint: `generic \| comfyui \| a1111` |

Returns `201 LibraryRoot` on success. `400` with `detail.error_code` `"library-root-on-network-share"` for a UNC or device path (refused before it is touched) or `"library-root-not-found"` when the folder does not exist; an unknown `layout_hint` is a plain-text `400` (`"unknown layout hint: ..."`). The operation is idempotent - calling it twice with the same path registers once and re-indexes.

#### `POST /api/models/scan` - `tags=[Models]`, limit `30/min`

Re-index all feeds (built-in app tree, HF cache, and every registered library root) via `IndexService.scan` in `backend/foundry/index_service.py`. Returns:

```json
{ "records_indexed": 42, "warnings": [] }
```

`records_indexed` is the total count across all feeds. `warnings` lists any paths that were skipped due to permissions or parse errors.

A scan reads each `.safetensors` header once and sets `base_architecture` from its tensor names and shapes (`backend/foundry/architecture.py`; a diffusers folder's from its `model_index.json`), or `unknown` for a layout no shipped pipeline loads. A file downloaded from a search keeps the `name`, `license` and, when the download holds one model, the `repo_id` it was found under.

Concurrent scans (this route, `POST /api/models/import`, a model delete's re-index) are serialized on one lock, and the index state (`<MODELS_DIR>/.foundry/index_state.json`) is written atomically. A library root whose drive is unmounted keeps listing its last-known models as `availability: "unavailable"` - across a backend restart too. The app tree's own `.foundry/`, `.cache/` and `text-embedder/` folders are never indexed as library models.

#### `GET /api/models/libraries` - `tags=[Models]`, limit `60/min`

List every registered `LibraryRoot`:

```json
[{ "id": "a1b2…", "path": "C:/Users/me/ComfyUI/models", "layout_hint": "comfyui", "added_at": "2026-05-10T14:00:00Z" }]
```

#### `GET /api/models/libraries/detect` - `tags=[Models]`, limit `60/min`

First-run detection: checks well-known install locations for ComfyUI and Automatic1111 (`stable-diffusion-webui`) model folders. Returns candidate `DetectedRoot[]` - these are **offers only**, nothing is registered until the user confirms via `POST /api/models/import`.

```json
[{ "path": "C:/Users/me/ComfyUI/models", "layout_hint": "comfyui" }]
```

#### `DELETE /api/models/libraries/{root_id}` - `tags=[Models]`, limit `30/min`

Remove a registered library root. Drops all `ModelRecord` entries that were sourced exclusively from this root. **Never touches source bytes** - files on disk are left untouched.

Returns `{ "removed": true, "records_dropped": 17 }`. `404` if `root_id` is unknown.

### 2.7 Images

#### `POST /api/images/crop` - `tags=[Images]`, limit `30/min`

Body - `ImageEditRequest`:

```json
{
  "source_path": "C:/users/.../outputs/<job>/image_001.png",
  "crop_box": { "left": 0, "top": 0, "width": 1024, "height": 768 },
  "rotation": 0,
  "flip_horizontal": false,
  "flip_vertical": false
}
```

Validation: `crop_box.left/top` 0 to 65535, `crop_box.width/height` 1 to 65535, `rotation` -360 to 360 degrees (clockwise, fractions allowed), `source_path` at most 4096 characters (`422` otherwise). Response `{ "image": "/outputs/crop-<id>/image_001-crop.png", "width": 1024, "height": 768, ... }`. `400` if the media allow-list refuses `source_path` (`media-outside-allowed-folders`, `media-on-network-share`, `media-path-invalid`); `404` `source-not-found` if it doesn't exist.

There is no `/api/images/upscale` route: upscaling is [`POST /api/v1/edit/upscale`](#212-edit---apiv1edit).

### 2.8 Videos

#### `POST /api/videos/extract-frame` - `tags=[Videos]`, limit `30/min`

Body - `VideoFrameExtractRequest`:

```json
{ "source_path": "C:/.../my-video.mp4", "time_ms": 1500 }
```

Resolves to nearest frame; returns `{ "image": "/outputs/frame-<id>/<name>-frame.png", "output_path": "...", "width": 1920, "height": 1080, "time_ms": 1500, "frame_index": 36 }`. `400` if the media allow-list refuses `source_path` (`media-outside-allowed-folders`, `media-on-network-share`, `media-path-invalid`); `404` `source-not-found` if the source is missing.

### 2.9 Timeline

#### `POST /api/timeline/export` - `tags=[Timeline]`, limit `5/min`

Submit a fully resolved frame stream + audio plan; backend renders MP4 and (optionally) muxes audio via ffmpeg. Returns `JobResponse`. See [`ARCHITECTURE.md` §5.4](./ARCHITECTURE.md#54-timeline-export) for the rendering algorithm.

Body - `TimelineExportRequest`:

```json
{
  "sequence_name": "My Sequence",
  "width": 1920,
  "height": 1080,
  "fps": 24,
  "output_path": "C:/users/me/Documents/export.mp4",
  "frames": [
    { "time_ms": 0, "layers": [
      { "source_path": "/outputs/<job>/image_001.png", "media_type": "image", "source_time_ms": 0, "opacity": 1.0 }
    ]}
  ],
  "audio_layers": [
    {
      "source_path": "C:/.../music.mp3",
      "source_time_ms": 0,
      "timeline_offset_ms": 0,
      "duration_ms": 60000,
      "clip_offset_ms": 0,
      "clip_duration_ms": 60000,
      "gain": 1.0,
      "fade_in_ms": 500,
      "fade_out_ms": 1000
    }
  ]
}
```

Validation: `width/height` 64–4096; `fps` 1–60; `frames` length 1–24000; at most 64 `layers` per frame; at most 128 `audio_layers`; `sequence_name` at most 256 characters; per-audio-layer `gain` 0–2 (`422` otherwise). Every layer and audio `source_path` must resolve inside the media allow-list - a `400` media refusal (`media-outside-allowed-folders`, `media-on-network-share`, `media-path-invalid`) before a job exists otherwise. Each video source is decoded by ONE reader for the whole export (sequential forward reads, closed when the export ends or fails). The audio mux runs ffmpeg with a timeout of 120 s + 4 x the export's duration and stops within ~0.25 s when the job is cancelled. `output_path` must end in `.mp4`: an absolute path (the save-dialog choice) must be in a folder that exists, and a relative path resolves under the outputs folder and may not leave it - anything else is a `422` refusal before a job exists: `export-path-on-network-share` (a UNC or device path, refused before it is touched), `export-folder-missing` (the chosen folder does not exist), or `export-path-invalid` (empty, not `.mp4`, leaves the outputs folder, or names a folder). A failed export removes its partial MP4 and the silent pre-mux file, but never a file that was already at `output_path` and that the export did not write to.

### 2.10 ControlNet - removed

The standalone `/api/v1/controlnet/*` routes were removed. ControlNet is now the
`controlnet` field of [`POST /api/generate/image`](#24-generation): canvas layers
for SD 1.5, SDXL, FLUX.1 [dev] and SD 3.5 Large, resolved by
`backend/guided/controlnet_registry.py`.

### 2.11 LoRA - removed

The standalone `/api/v1/lora/*` routes were removed (`backend/tests/test_no_lora_stub.py`
asserts they stay gone). LoRAs are now the `loras` field of `POST /api/generate/image`
and `POST /api/generate/video`: installed adapters stacked with per-LoRA weights and
removed after every job (`backend/foundry/lora.py`).

### 2.12 Edit - `/api/v1/edit`

Each edit runs as a background job. The route answers `202 Accepted` with `EditJobResponse` (`{ job_id, status, message }`); poll `GET /api/jobs/{job_id}` for the result, which is `{ "images": ["/outputs/<job_id>/<name>"], ... }`. `source_path` must resolve inside the media allow-list (`400` `media-outside-allowed-folders` / `media-on-network-share` / `media-path-invalid` otherwise) and exist (`404` `source-not-found` otherwise), and each tool needs its Foundry weights installed (a missing weight fails the job with a pointer to the Foundry). `GET /api/v1/edit/models` was removed (it had no caller).

#### `POST /api/v1/edit/remove-background` - limit `30/min`

Body - `BackgroundRemoveRequest`:

```json
{ "source_path": "C:/.../outputs/<job>/generated.png", "edge_refinement": 50 }
```

`edge_refinement` 0–100. Runs U2-Net on onnxruntime.

#### `POST /api/v1/edit/upscale` - limit `30/min`

Body - `UpscaleRequest`:

```json
{ "source_path": "C:/.../outputs/<job>/generated.png", "scale": 2, "model": "general", "face_enhance": false }
```

`scale` ∈ `2 | 4`; `model` ∈ `general | anime` (Real-ESRGAN x4plus weights; fp16 on CUDA when the architecture supports it). The working canvas is the model's 4x even for `scale: 2` (it downsamples afterwards), so the source may be at most 4096 px on its long edge: a larger one is `422` `upscale-too-large` before a job exists.

#### `POST /api/v1/edit/restore-faces` - limit `30/min`

Body - `FaceRestoreRequest`:

```json
{ "source_path": "C:/.../outputs/<job>/generated.png", "strength": 50 }
```

`strength` 0–100. GFPGAN v1.4; the job result adds `faces_detected`.

### 2.13 Batch - removed

`POST /api/v1/batch/export-zip` (with `api/batch.py`, `services/batch_service.py` and `schemas/batch.py`) was removed in 3.5.0: neither the renderer nor the Main process ever called it. Exporting several assets is the `assets:export-many` IPC channel, which copies files without a backend round trip. (Batch image generation is a different route: [`POST /api/generate/image/batch`](#24-generation).)

### 2.15 Retrieval / AI Director - `/api/v1/retrieval`

Local-first retrieval store for M7. The embedding model (`all-MiniLM-L6-v2`,
manifest entry `embedder-all-minilm-l6-v2`, **core** provisioning tier, pinned
commit + per-file sha256) is installed by first-run provisioning into
`<MODELS_DIR>/text-embedder/embedder-all-minilm-l6-v2/` and loaded only from
there, on CPU, with `local_files_only` - it is **never downloaded at runtime**.
Until it is provisioned (or if it fails to load), ranking falls back to
deterministic lexical matching; items ingested in lexical mode are re-embedded
automatically once the model is available. Loading runs in a worker thread
(every route runs off the event loop), and the service singleton is created at
backend startup. The index persists as files under `RETRIEVAL_DATA_DIR`
(default `<DATABASE_PATH folder>/retrieval`): `vectors.npz` + `corpus.json`,
written under a lock, each via temp file + `os.replace`, and tagged with a shared
`generation` so a torn pair is never mis-ranked
([`DATABASE_SCHEMA.md` §8](./DATABASE_SCHEMA.md#8-persisted-json-state-not-sqlite)).
No SQLite, no native extension.

| Method | Path | Body → Response | Notes |
|---|---|---|---|
| POST | `/api/v1/retrieval/ingest` | `{ records: [{ source, text, boosted?, label? }] }` → `{ ingested, skipped, total }` | At most 10,000 records per request (`422` otherwise - send larger corpora in chunks). Allow-list: only `source/text/boosted/label` are read; content-hash dedupe. |
| POST | `/api/v1/retrieval/query` | `{ text, modelFamily?, sources[], maxTokens }` → `{ snippets: [{ id, source, text, label, score }], mode }` | `mode` is `semantic` or `lexical`. Snippets are budget-fit; KB entries merged by `modelFamily`. |
| POST | `/api/v1/retrieval/clear` | → `{ success }` | Empties the index. |
| GET | `/api/v1/retrieval/stats` | → `{ count, mode, semantic_available, semantic_unavailable_reason }` | `semantic_available` mirrors `GET /api/system/info` `availability.semanticRetrieval`. |

`source` is `prompt-history \| assets \| knowledge-base`. The curated knowledge
base ships in-repo (`backend/services/retrieval/prompting_kb/*.json`, keyed by
model family) and is always available as the cold-start source. Favorited /
successfully-completed items are score-boosted; no `trust_remote_code` path.

### 2.16 ComfyUI Interop - `/api/v1/comfy`

Runs an imported / authored ComfyUI graph on a connected Comfy server (replacing
the hardcoded template for graph-originated runs). Imported graphs are **untrusted
input**: every graph is validated by `comfy_graph_guard.validate_comfy_graph`
before it reaches `queue_prompt`.

| Method | Path | Body → Response | Notes |
|---|---|---|---|
| GET | `/api/v1/comfy/checkpoints` | - → `{ connected, checkpoints }` | Limit `60/min` (the default). The connected ComfyUI server's checkpoint names, read from its `GET /object_info/CheckpointLoaderSimple` (`ckpt_name`, in either the classic `[[names], {...}]` or the newer `["COMBO", { options }]` shape; any other shape lists nothing). `connected: false` with no names when no server is reachable after one on-demand reconnect; `502` when the server answers but its list cannot be read (10 s bound). The workflow editor offers these names in the Model Loader node, and Run on ComfyUI refuses a checkpoint the server does not list before anything is queued. |
| POST | `/api/v1/comfy/run-graph` | `{ graph, generation_type? }` → `{ job_id, status, message }` | Limit `10/min` (the generation limit). `generation_type` must be `image` (the default): `video` is refused with `422` because the safety gate's allow-list holds image nodes only, and any other value is `422` too. `200` schedules a background job (poll `GET /api/jobs/{job_id}`); `409` `comfy-not-connected` when ComfyUI is still unreachable after one on-demand reconnect attempt; `422` `comfy-graph-unsupported` when the graph fails the safety gate. The `generation_type` refusal is FastAPI's `422` `detail` array. When ComfyUI refuses the graph or a node fails, the job's `error` is ComfyUI's reason, naming the node. |

**Safety gate (Codex):** a **class-type allow-list** (the first-class core pipeline -
`CheckpointLoaderSimple`, `CLIPTextEncode`, `EmptyLatentImage`, `KSampler`,
`VAEDecode`, `SaveImage`, `PreviewImage`, `LoraLoader`, `VAELoader`) plus
`sanitize_path` / `sanitize_model_name` over every path/model field. Any
unsupported node type or unsafe path raises a structured, **leak-free** refusal
(no path or token in the message) and the graph is never submitted. The check runs
at the endpoint **and** as defense-in-depth at the start of `execute_comfy_graph`.
**Video-through-Comfy:** only **image-to-video** jobs from the flat video path
(`process_video_generation`, a request with `image_path`, an SVD `model` and no `loras`) go to a connected Comfy
server (`build_video_workflow`'s SVD-XT graph + image/gif/video output extraction),
falling back to `DirectVideoGenerator` if ComfyUI does not accept or cannot finish the job.
Text-to-video always runs on `DirectVideoGenerator`.

**Connection and progress:** the backend never connects just once. At startup it
tries once, then a background loop reconnects with backoff (2 s doubling to 60 s)
whenever the ComfyUI WebSocket drops, and every job path reconnects on demand
before queueing. Job progress comes from ComfyUI's real `progress` messages
(`{value, max}` for that prompt), mapped monotonically into 15-90%; the route
reports 10% when the prompt is queued and 95% when outputs are found. Nothing is
invented while ComfyUI is silent.

### 2.14 Static `/outputs/*`

Mounted via `StaticFiles(directory=OUTPUT_DIR)`. Authentication is **bypassed** for every path starting `/outputs/` (a prefix check in the auth middleware, not an `AUTH_EXEMPT_PATHS` entry) so the renderer can render media via `<img src="http://localhost:8000/outputs/<job_id>/generated.png">` without proxying through IPC. The trade-off: any process on this machine can fetch generated media over HTTP without the token (the files are on disk anyway), while the loopback bind keeps other machines out.

---

## Part 3 - WebSocket: `/ws`

Single endpoint, used for real-time progress updates.

### Connection

```
ws://127.0.0.1:8000/ws
x-vision-studio-token: <token>          (upgrade request header)
```

The token header is always required: the backend always has a token, generating one when `VISION_STUDIO_BACKEND_AUTH_TOKEN` is unset (the Main process passes it automatically). It is compared in constant time; a missing or wrong header closes the socket with code `1008`. The legacy `?token=` query parameter is **not accepted** (query strings leak into logs and crash reports), and uvicorn's WebSocket accept/reject log lines show the path with any query string redacted. Browsers cannot set WebSocket headers - connect from the Main process (Node `ws`, `new WebSocket(url, { headers })`).

The Main process (`electron/ipc-handlers/generation.ts`) opens this connection only once the backend has proven its identity over `/api/handshake` (it re-checks every second until then, and `kickBackendWebSocket` connects at once when the backend reports ready), so the token is never sent to an unverified listener. It reconnects with exponential backoff (1 s → 2 s → … capped at 30 s).

### Server → client

Every 500 ms the server pushes a `job_update` frame for each `processing` job, and one final `job_update` (with `status` `completed`, `failed` or `cancelled`) for each job it reported that has since finished:

```json
{
  "type": "job_update",
  "job_id": "9a2…",
  "status": "processing",
  "progress": 42.5
}
```

In the same tick, a job with a new step preview also gets one `step_image` frame (at most one per job per tick):

```json
{
  "type": "step_image",
  "job_id": "9a2…",
  "step": 12,
  "total_steps": 25,
  "image": "data:image/jpeg;base64,..."
}
```

The Main process forwards each frame unchanged: `job_update` over the `generation:progress` IPC event and `step_image` over `generation:step-image` (`electron/ipc-handlers/backendWsRouting.ts`).

### Client → server

Optional subscription messages filter this connection's frames:

```json
{ "action": "subscribe", "job_id": "9a2…" }
```

- `subscribe` with a `job_id` narrows the stream to the subscribed jobs (send it again to add more).
- `subscribe` without a `job_id` clears the filter: every job is reported again (the default).
- `unsubscribe` with a `job_id` drops that job from the filter.

Malformed JSON, binary frames and unknown actions are ignored; they never close the socket. The Main process does not subscribe, so it receives every job.

---

## Part 4 - Hosted provider integrations (OpenRouter + HuggingFace Inference)

### OpenRouter

When the active account's `imageGenerationProvider === 'openrouter'`, image jobs run **entirely in the Main process** without ever calling the Python backend. They:

1. Use the `OpenRouterService` (`electron/services/openRouter.ts`) to call OpenRouter's REST API with the per-account `apiKey` (decrypted via `safeStorage`).
2. Persist returned images as PNG/JPG/WebP/GIF (chosen from the response MIME type) under `<outputRoot>/openrouter/YYYY-MM-DD/<jobId>-<n>.<ext>`.
3. Maintain their own job entries in an in-memory job store (`openRouterImageJobStore`, made by `createOpenRouterImageJobStore` in `electron/ipc-handlers/openRouterImageJobs.ts` over the shared `createHostedJobStore`) - IDs are prefixed `openrouter-image-<uuid>` so `getStatus` and `cancel` can discriminate.
4. Emit `generation:progress` events directly so the renderer's progress UI is identical regardless of provider.

Limitations:

- ControlNet, inpaint, mask, and reference-image inputs are **not** supported on the OpenRouter route - those requests return `{ success: false, error: "OpenRouter still-image routing currently supports prompt-only generations…" }`.
- Cancel aborts the provider request and marks the job `cancelled` at once. A finished job is final (`electron/ipc-handlers/hostedJobStore.ts`): a provider reply that arrives after the cancel cannot flip it back to `completed`.
- Prompt-enhancement and negative-prompt suggestion routes use the account's `openRouterModel` (typically a chat model), not the image model.

Configuration is per-account; one account can route prompts to OpenRouter but generate locally, or vice-versa. See the `accounts:update` IPC for valid shapes.

### HuggingFace Inference (M6)

When the active account routes a job to HuggingFace - `imageGenerationProvider === 'huggingface'` (prompt-only still image), `videoGenerationProvider === 'huggingface'` (video), or a Local over-budget job carried over via the fallback policy - the job runs **entirely in the Main process** without calling the Python backend. They:

1. Use `HuggingFaceInferenceService` (`electron/services/huggingfaceInference.ts`) with the per-account BYOK token (decrypted via `safeStorage`); the token is used per-request, never logged, never returned to the renderer.
2. Post still images to the Inference Providers router - `https://router.huggingface.co/hf-inference/models/<model>` (returning raw bytes). Text-to-video does not use `hf-inference` (that provider serves no text-to-video models): it goes through the official `@huggingface/inference` client's `textToVideo` with provider `auto`. Chat uses the OpenAI-compatible router.
3. Validate returned bytes against image/video magic numbers (sanitization) before normalizing to a data URL, then persist under `<outputRoot>/huggingface/YYYY-MM-DD/` (`<jobId>-<n>.<ext>` for images, `<jobId>.<ext>` for video).
4. Track jobs in in-memory stores with IDs prefixed `huggingface-image-<uuid>` / `huggingface-video-<uuid>`, discriminated by `routedJobProvider` (`electron/ipc-handlers/hostedImageRouting.ts`) so `getStatus` / `cancel` route to the right store.
5. Emit `generation:progress` so the renderer's progress UI is provider-agnostic.

**Prompt-only, plus one LoRA.** HuggingFace image routing refuses ControlNet, reference-image, init-image, mask, inpaint, outpaint and background-replace inputs with a structured error (`electron/ipc-handlers/hostedImageRouting.ts`); `huggingfaceInference.ts` deliberately ships no ControlNet or inpaint client, so those passes stay Local. The one extension: a still-image job with a single Hub LoRA on a FLUX model dispatches adapter-by-model-id through the official `@huggingface/inference` client, at weight 1.0.

Prompt-enhancement and negative-prompt suggestion use the account's `huggingFaceModel` against the OpenAI-compatible router (`https://router.huggingface.co/v1/chat/completions`).

### Routing fabric & capability matrix (M6)

*Where* a still-image or prompt-assist job runs is decided by the pure resolver `resolveRoute` (`shared/resolveRoute.ts`) over the capability registry (`shared/providerRouting.ts`). The renderer reads it to gray out impossible combinations. `resolveRoute` runs in the renderer only: at dispatch the Main process applies its own per-provider input checks (`electron/ipc-handlers/generation.ts`) and refuses unsupported or unconfigured routes with a structured error.

| Modality | Local | OpenRouter | HuggingFace |
|----------|:-----:|:----------:|:-----------:|
| Still image | yes | yes | yes |
| ControlNet | yes | no | no |
| Inpaint | yes | no | no |
| Video | yes | no | yes |
| LLM prompt-assist | yes (heuristic) | yes | yes |

OpenRouter still-image is prompt-only (no ControlNet / inpaint / reference inputs). HuggingFace ships prompt-only still images (plus a single Hub LoRA), video and LLM-assist; the registry sets `controlNet: false` and `inpaint: false` on purpose, because the Inference Providers API documents no control-image or mask parameter (`shared/providerRouting.ts`). Because OpenRouter cannot do video, `resolveRoute` only ever surfaces HuggingFace as a hosted candidate for the `video` modality. The over-budget fallback prompt is currently wired for the still-image flow; video routing is an explicit per-account provider choice.

**Over-budget fallback.** A Local job that the M5 fit verdict marks `over-budget` triggers a fallback: when `autoRouteOnOverBudget` (Settings) is enabled and the account's `fallbackProvider` is capable + configured, the job routes silently (carried as a per-request `__providerOverride` on `generation:generate-image`); otherwise the renderer prompts (run locally / route to a hosted provider / cancel).

**New IPC.** `accounts:set-huggingface-token`, `accounts:clear-huggingface-token`; the `accounts:update` patch gains `huggingFaceModel`, `huggingFaceImageModel`, `huggingFaceVideoModel`, `videoGenerationProvider`, and `fallbackProvider`; `settings` gains `autoRouteOnOverBudget`.

This integration adds **no backend Python endpoint**, so `docs/api/openapi.json` is unchanged.

---

## Part 5 - Examples

### 5.1 Renderer: generate an image and watch progress

```ts
// In a React component
const start = async () => {
  const result = await window.electron.generation.generateImage({
    prompt: 'a serene mountain landscape at sunset, golden hour lighting',
    negative_prompt: 'blurry, low quality',
    width: 1024,
    height: 1024,
    steps: 30,
    cfg_scale: 7.5,
    model: 'flux-dev',
  });
  if (!result.success || !result.jobId) throw new Error(result.error);
  return result.jobId;
};

useEffect(() => {
  const unsubscribe = window.electron.generation.onProgress((evt) => {
    if (evt.job_id !== currentJobId) return;
    setProgress(evt.progress);
    if (evt.status === 'completed') {
      window.electron.generation.getStatus(evt.job_id).then((full) => {
        setImages(full.result.images);              // /outputs/... URLs
      });
    }
  });
  return unsubscribe;
}, [currentJobId]);
```

### 5.2 cURL: drive the backend directly

```bash
TOKEN="$VISION_STUDIO_BACKEND_AUTH_TOKEN"

# Start an image job
curl -X POST http://127.0.0.1:8000/api/generate/image \
  -H "Content-Type: application/json" \
  -H "x-vision-studio-token: $TOKEN" \
  -d '{"prompt":"a cyberpunk samurai under neon rain","width":1024,"height":1024,"steps":30}'

# Poll status
curl -H "x-vision-studio-token: $TOKEN" \
  http://127.0.0.1:8000/api/jobs/9a2…

# Cancel
curl -X POST -H "x-vision-studio-token: $TOKEN" \
  http://127.0.0.1:8000/api/jobs/9a2…/cancel
```

### 5.3 Node (Main process): subscribe to the WebSocket

```js
const WebSocket = require('ws');        // browsers cannot set upgrade headers
const TOKEN = '...';                    // Main-process-minted token
const ws = new WebSocket('ws://127.0.0.1:8000/ws', {
  headers: { 'x-vision-studio-token': TOKEN },
});

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.type === 'job_update') {
    console.log(`Job ${msg.job_id}: ${msg.status} ${msg.progress.toFixed(1)}%`);
  }
};

ws.onclose = (evt) => {
  // 1008 means the server rejected your token
  console.warn('ws closed', evt.code);
};
```

### 5.4 Python: generate an image and fetch the result

```python
import time
import httpx

BASE = "http://127.0.0.1:8000"
HEADERS = {"x-vision-studio-token": TOKEN}

job = httpx.post(
    f"{BASE}/api/generate/image",
    headers=HEADERS,
    json={
        "prompt": "a futuristic city skyline at sunset",
        "model": "sdxl-base",
        "width": 1024,
        "height": 1024,
        "steps": 25,
        "cfg_scale": 7.5,
    },
).json()

while True:
    status = httpx.get(f"{BASE}/api/jobs/{job['job_id']}", headers=HEADERS).json()
    if status["status"] in ("completed", "failed", "cancelled"):
        break
    time.sleep(2)  # this route allows 60 requests a minute

if status["status"] == "completed":
    # result.images holds /outputs/... paths; /outputs needs no token.
    image = httpx.get(BASE + status["result"]["images"][0])
    open("out.png", "wb").write(image.content)
```

---

## Part 6 - Status codes

| Code | Meaning | When |
|------|---------|------|
| `200` | Success | Normal response |
| `201` | Created | `POST /api/models/import` - new library root registered |
| `202` | Accepted | `POST /api/models/{id}/download` (body is the `DownloadJob`), `POST /api/models/provision/start`, and every `POST /api/v1/edit/*` job |
| `400` | Bad request | A media path the allow-list refuses (crop, extract-frame, timeline export, edit tools, guided sources, video `image_path`), with `detail.error_code` ∈ `media-outside-allowed-folders \| media-on-network-share \| media-path-invalid`; a library root on `/api/models/import` that is a UNC path (`library-root-on-network-share`) or does not exist (`library-root-not-found`); unknown `model_ids` on `POST /api/models/provision/start` (`detail.error_code` `unknown-provision-models`, `detail.unknown` lists them); plain-text `detail`: a malformed `nonce` on `/api/handshake`, unknown `source` on `/api/models/search`, unknown `kind` on `/api/models/consent`, an unknown `layout_hint` on `/api/models/import`, or a `Host` header outside the allow-list (`Invalid host header`) |
| `403` | Forbidden | Missing/invalid `x-vision-studio-token`; body `{ "detail": "Forbidden" }` |
| `404` | Not found | `detail.error_code` `source-not-found` (crop, extract-frame and edit sources) or `model-not-installed` (`DELETE /api/models/{id}`); plain-text `detail` for a missing job, model, library root, download job/action or provision action |
| `409` | Conflict | Refusals with `detail.error_code`: `model-is-library-reference` (`DELETE /api/models/{id}` on a linked library reference - remove its library root instead); `pickle-consent-required`, `no-pickle-source` or `already-converted` (download + convert routes); `comfy-not-connected` (`POST /api/v1/comfy/run-graph` when ComfyUI stays unreachable after an on-demand reconnect) |
| `422` | Unprocessable | Request validation failure (FastAPI's default, a `detail` array - including an empty image prompt, an unknown `scheduler`, an untyped `acceleration_settings`, out-of-range crop/rotation/timeline bounds, a `generation_type` other than `image` on run-graph, out-of-bounds search params such as `page` outside 1–50 or an over-length `q`/`author`/`task`). Refusals with `detail.error_code`: `remote-code-unsupported` (`POST /api/models/{id}/download`); `comfy-graph-unsupported` (run-graph safety gate); `checkpoint-not-convertible` (convert-safetensors); `export-path-invalid \| export-path-on-network-share \| export-folder-missing` (timeline export `output_path`); `upscale-too-large` (`POST /api/v1/edit/upscale`); `guided-setup-unsupported \| guided-model-not-installed \| guided-source-missing \| flux-fill-not-installed \| background-weights-not-installed \| guided-stack-too-large` (image and batch guided pre-flight) |
| `429` | Rate limited | Hit the per-client rate limit; response includes a `Retry-After: <seconds>` header (seconds until the window resets), `X-RateLimit-Limit` when the limiter reports it, and `{ "success": false, "error": "Rate limit exceeded", "error_code": "RATE_LIMITED", "retry_after": <seconds> }` |
| `500` | Server error | `DELETE /api/models/{id}` with `detail.error_code` `model-files-in-use` (files could not be removed); retrieval ingest/query failures (`RETRIEVAL_INGEST_ERROR`, `RETRIEVAL_QUERY_ERROR`), each as `{ "detail": { "error", "error_code" } }`; or any unhandled exception. Generation and edit failures are not HTTP errors: they mark the job `failed` with its `error` |
| `502` | Bad gateway | `GET /api/v1/comfy/checkpoints` when the ComfyUI server answered but its checkpoint list could not be read |
| `503` | Unavailable | `POST /api/models/{id}/convert-safetensors` with `detail.error_code` `conversion-unavailable` - stub mode, `torch` is not installed; `POST /api/models/{id}/download` with `detail.error_code` `repo-signals-unverifiable` - a transient HF record's full safety signals could not be fetched, so the download fails closed |
| WS `1008` | Policy violation | Missing or mismatched `x-vision-studio-token` header on `/ws` |

---

_Last verified against the codebase on 2026-12-28, at v4.0.5 (the parts changed since v4.0.1). Canonical source: `backend/main.py`, `backend/api/{edit,retrieval,comfy_graph}.py`, `backend/utils/{media_paths,log_redaction,job_store,refusals,comfy_workflows}.py`, `backend/middleware/rate_limit.py`, `backend/services/retrieval/*`, `backend/foundry/{schemas,library_roots,index_service,hub_search,civitai_search,security_policy,download_manager,convert,hardware,runtime_resolver}.py`, `shared/{ipcContract,ipcTypes,retrieval}.ts`, `electron/preload.ts`, `electron/ipc-handlers/{generation,hostedJobStore}.ts`, `electron/services/{mainIpc,downloadTokens,pathGrants,retrievalClient,contextAssembler,promptAugmentation}.ts`, `electron/main.ts`._
