# Changelog

All notable changes to Vision Studio will be documented in this file.

## [4.0.6] - 2027-01-01

A privacy fix for the update check. Curated release notes:
[`docs/release-notes/v4.0.6.md`](docs/release-notes/v4.0.6.md).

### Fixed

- **The update check carries no number that belongs to your copy.** On Windows and
  Linux, versions up to 4.0.5 made a random number at the first check, kept it in
  the file `.updaterId` in the user data folder, and sent it to
  `updates.vision-studio-x.com` with every check. Now every copy sends the same
  zeros. The old file is no longer read, and you can delete it.

## [4.0.5] - 2026-12-28

Fixes from a full sweep of the app: ComfyUI, LoRAs, linked models, lost work and
Cancel. Curated release notes:
[`docs/release-notes/v4.0.5.md`](docs/release-notes/v4.0.5.md).

### Added

- **Clips take a negative prompt**, and a portrait clip may be as large as a
  landscape one, up to 1080 x 1920.
- **Cancel for more jobs**: edit tools, Region Lock, timeline clip actions and
  workflows.

### Changed

- **AI tools, Crop and pipelines work on the picture as the canvas shows it.**
  Strokes, text and adjustments that were not saved yet are saved to Assets first
  and are part of the result.
- **A picture opened, or a change made, while a tool runs is kept.** The result
  waits in Assets, and the panel says so.
- **Attention Slicing is never automatic.** It needed more memory than the default
  attention, not less.

### Fixed

**ComfyUI**

- Jobs run on ComfyUI. It refused every job the app built, and the built-in engine
  ran them without a word. A job ComfyUI cannot finish still falls back, and **Run
  on ComfyUI** says what ComfyUI objected to.
- FLUX.1 [dev] gets its guidance as guidance, FLUX and SD 3.5 keep their own
  sampler, and a video made on ComfyUI is saved as an MP4.
- A workflow saved from the ComfyUI editor gets told which export to use.

**Models and LoRAs**

- SD 1.5 LoRAs run on a compressed model, the default on NVIDIA cards.
- Linked and downloaded checkpoints run. Each was refused as an unknown
  architecture, and each LoRA was hidden as incompatible.
- A new search in Discover no longer breaks downloads that are waiting, paused or
  failed.
- A ControlNet on FLUX, SD 3.5 or an SDXL union no longer damages the loaded model.
- Reference images work with Attention Slicing on.
- LTX Video, SD 3.5 and FLUX get a size they can make, and report it.
- A cancelled, failed or guided run gives the video memory back.
- A hosted file larger than listed is refused, and a resumed download passes the
  same safety checks as a new one.

**Generate, Batch and Prompt Studio**

- Templates, New Variant, Fork, Re-roll and Studio drafts keep their size.
- Number fields keep what you type. 1536 could not be typed in some of them.
- A prompt or clip size over the limit is named before it is sent.
- Cancel keeps a picture that had already finished, and a job the backend would
  not stop is still followed.
- Performance settings are kept over a restart. Batch settings and the Quick
  Generate form stay when you leave the panel.
- Text typed while an AI suggestion was loading is kept.
- A file that is not a template is refused. One such file kept the Templates tab
  from opening.

**Edit and Timeline**

- Pictures over 2048 px keep their shape in AI tools.
- A pipeline passes each step's own result on.
- Upscale and Restore Faces keep a removed background transparent.
- Photos stored on their side are turned the right way up.
- Audio fades are heard in exports, and an offset moves every channel.
- A clip of an imported file is as long as the file. It was always 5 seconds. AVI
  and GIF files still are.
- Small clips fill the exported frame, and a start frame is cropped instead of
  squeezed.

**Messages**

- Library folders, the AI Director index and **Export Selected** say why something
  failed.
- The user guide and the in-app guide match the app again.

## [4.0.4] - 2026-12-28

Retry for failed downloads, and the reasons behind skipped optimizations. Curated
release notes: [`docs/release-notes/v4.0.4.md`](docs/release-notes/v4.0.4.md).

### Fixed

- **A failed download can be tried again.** After accepting a model's license, only
  a restart brought **Acquire** back. **Retry** is now next to **Accept license** in
  Discover, and under **Library > Downloads**. It checks the repository's safety
  signals again, as a first download does.
- **A cancelled download offers Acquire again**, instead of a spinner that never
  ends.
- **The Performance tab says why an optimization was skipped**, and lists
  `layer_offload` when FLUX ran one layer at a time. The reasons were recorded but
  never shown.

## [4.0.3] - 2026-12-27

FLUX in under a minute on small NVIDIA cards, and two fixes. Curated release
notes: [`docs/release-notes/v4.0.3.md`](docs/release-notes/v4.0.3.md).

### Changed

- **FLUX runs one layer at a time when it does not fit the card.** A FLUX.1
  [schnell] picture took 26 minutes on an 8 GB card. The first now takes 33 seconds, loading included,
  and the next 14. It applies to RTX 30-series cards and newer with less than 12 GB
  of video memory free, or less than 24 GB with Quantization off, and needs about
  44 GB of system memory free. Otherwise FLUX runs as before.
- **The README screenshots and the guides describe this version.**

### Fixed

- **Quantization On compresses the model.** It turned compression off, because the
  backend knew only Auto and the names of the methods. The same seed can now give
  a slightly different picture with this setting.
- **A busy backend is not shown as not running.** The status check gave up after
  three seconds, and a missed answer blocked new generations until the next check,
  up to 30 seconds later. It now waits up to ten seconds.
- **The memory a loaded model holds counts as available** when the app checks
  whether the next render fits, because loading another model frees it first.

## [4.0.2] - 2026-12-26

Prompt weights on the built-in engine, and fixes across the timeline, settings,
video and control layers. Curated release notes:
[`docs/release-notes/v4.0.2.md`](docs/release-notes/v4.0.2.md).

### Added

- **Prompt weights work on the built-in engine.** `(word:1.3)`, `(word)` for 1.1
  and `[word]` for 0.9 change how much a word counts, in the prompt and the
  negative prompt, for still images, AnimateDiff and LTX Video. ComfyUI gets the
  same weights, `[word]` included. Weights stay within 0.1 to 2, and marks inside
  marks multiply.
- **CLIP Skip works for SD 1.5 models.** It was offered but never sent. An SD 1.5
  run with CLIP Skip 2 uses the built-in engine instead of ComfyUI.
- **The Motion card says when a clip will be cut short**, with the length the
  model can make.
- **A LoRA that could not be used is named**, with the reason, after Generate,
  timeline and workflow runs.

### Changed

- **Setup models download from the Vision Studio server and need no account.** SD
  3.5 and FLUX.1 [schnell] needed a Hugging Face account, a token and an accepted
  licence. The original publisher is the fallback. The OpenPose annotator still
  comes from its publisher, because its licence does not let anyone else host it.
- **The full set is 162 GB instead of 248 GB.** SD 3.5 and Stable Video Diffusion
  no longer download duplicate weights the app never opened.
- **Brackets in a prompt are weights.** They used to reach the model as plain
  characters, so a prompt with brackets gives a different picture with the same
  seed. `\(`, `\)`, `\[` and `\]` keep them as text.
- **Start Frame and Reference Inputs say when they are ignored** by the selected
  model, a hosted route or a still image, and what to use instead.
- **Removing a custom style asks first**, and takes its wording out of the prompt.
- **About says why updates are off on macOS.**
- **The Installed list and counts mean on disk.** They used the whole catalog.

### Removed

- **The storage bar in Settings**, which filled 8 percent for each asset and
  measured nothing.

### Fixed

- **The app starts when its settings cannot be read.** A lost key or a damaged
  file stopped every later start. The app now starts with the defaults and keeps
  the old file next to the new one.
- **A locked keychain changes nothing.** The app says the settings are locked and
  offers to try again, start with defaults, or quit.
- **The Start Frame takes an ordinary image**: PNG, JPEG or WebP, up to 24 MB.
  Before, almost every image was refused as too long a path.
- **A hosted timeline clip asks where to run** when the account is on Local. Before,
  Regenerate, Create Variant, Extend Shot and Retake sent the hosted model's name
  to the local engine and failed.
- **Timeline runs use the LoRAs, acceleration settings, denoising strength and
  Start Frame** set in Generate. They were left out without a message.
- **An installed model renders from disk.** The first render downloaded the whole
  model again from Hugging Face, or failed with a sign-in error. It now needs no
  internet connection.
- **FLUX.1 [schnell] runs on the built-in engine.** Its text encoders and VAE were
  never downloaded. An existing install needs about 10 GB more. FLUX.1 [dev] and
  Fill use the same parts.
- **Stable Video Diffusion runs when GPU memory is tight.** Every run on an 8 GB
  card failed with a message about tiling, which its decoder does not have. It
  now also works through each step in halves, so a 1024 x 576 clip fits on the card.
- **A model is Ready only when all of it is on disk.** One file was enough before,
  so an interrupted download was never finished. Removing a model deletes every
  file.
- **Interrupted downloads continue where they stopped**, also after a restart, and
  a network error is no longer reported as a damaged file.
- **The memory warning no longer appears on every render after the first.** It
  counted the model already loaded as memory in use.
- **Model downloads show their progress.** A model that is one large file stayed at
  0% with no speed until it finished, and the Foundry list showed 1% at most.
- **Retakes work for any range up to 10 seconds.**
- **Control layer Start Step and End Step work.** The panel takes 0 to 100, but
  the numbers went to the backend unchanged and it takes 0 to 1, so almost every
  value was refused, 0 to 100 included. Layers saved with fractions keep the same
  range. Start Step must be lower than End Step.
- **Exports and generated clips keep their exact size.** Each side was rounded to
  a multiple of 16: 1920 x 1080 was written as 1920 x 1088.
- **Launchpad, timeline and workflow runs open the image they made**, not the
  newest one.
- **The model list loads when the backend connects late.** It stayed empty.
- **The highlight in Studio follows the text.** It drifted to the side, and read
  nested and escaped marks wrongly.
- **The Canvas mask tools no longer cover the Control Layers panel**, and the
  iteration Overlay shows on the Generate stage, where its control is.

## [4.0.1] - 2026-12-23

Follows 3.5.0; no 4.0.0 was published. Workflow graphs and pipelines become
editable and run as shown, the interface is words only, and the network and
download paths are tightened. Curated release notes:
[`docs/release-notes/v4.0.1.md`](docs/release-notes/v4.0.1.md).

### Added

- **Workflow nodes can be edited.** Select a node to change its prompt, seed,
  steps, CFG, size, sampler, scheduler, denoise or checkpoint. Links are typed,
  so CLIP, VAE and the negative prompt can be wired; a link of the wrong type is
  refused, and a link can be removed.
- **Every pipeline step runs.** Denoise, Sharpen, Color Correct, Blur and Crop /
  Resize were offered but refused at run time. They now run in the background,
  and Upscale can add a face-enhance pass.
- **Wipe Left, Wipe Right and Zoom transitions** play in the preview and render
  in the MP4 export. They were offered before but stopped the export.
- **Install everything includes the OpenPose annotator**, marked for
  non-commercial use only in the setup screen and the Foundry.
- **Refusals say what to do.** A refusal you can act on (a network share, a
  missing source file, a model from a library folder, a full rate limit) shows
  its own message instead of a generic error.
- **In-app Troubleshooting guide** under Settings > User Guide, with new sections
  on style presets, text, filters, crop, library keys, the review dock, iteration
  history and control layers.

### Changed

- **The interface is words only.** Icons are gone from every control; labels,
  states and headings follow one type scale.
- **Film grain is off by default.** Turn it on under Settings > Appearance.
- **Workflows are saved** as you work and come back after a restart. The Model
  Loader starts empty instead of assuming a FLUX checkpoint.
- **ComfyUI gets only what its workflow can honour.** A job with LoRAs, a model
  or scheduler with no ComfyUI equivalent, or a video model other than Stable
  Video Diffusion now runs on the built-in engine. Before, it could finish with a
  different model or without its LoRAs.
- **Built-in pipelines are read-only**; duplicate one to edit it.

### Removed

- **The batch dock's Filter, View and Sort controls**, which changed nothing.
  Results show in the Viewer.
- Five hardware components (`Faceplate`, `HexBolt`, `Lcd`, `PadButton`,
  `RecessedWell`) and a batch helper that nothing in the app used.

### Fixed

- **Long jobs are no longer reported as lost.** Timeline clips, workflow runs,
  Prompt Studio, canvas AI edits and MP4 exports checked on a job more often than
  the backend allows, so one that ran past about 40 seconds could end with "Lost
  connection to the AI backend" while it was still running.
- **Crop accepts half degrees.** The Rotation slider steps by half a degree, but
  the backend took whole degrees only, so Apply Crop failed on every other step.
  Turned edges are smooth, and a second Apply Crop no longer repeats the last
  turn and flip.
- **Crop sizes from the image on screen**, not from the last one to finish loading.
- **Setup acts only on the models you chose.** Resume, Retry failed and Verify and
  repair could queue models that were not installed.
- **A model in the app's own folder can be removed** from the Foundry even when it
  matches no catalog entry, and a refused removal says why.
- **Cancelling a download removes its own partial files**, including the ones the
  Hugging Face client keeps. Pause and Cancel also reach a download still waiting
  for a slot.
- **A failed ComfyUI job fails at once** and names the node, instead of waiting
  out a 10 or 30 minute timeout.
- **The Generate form survives a tab switch**, and a template applies once.
- **The timeline follows the active project.** A restart no longer leaves a clip
  busy, a locked track's clips cannot be deleted or moved off it, a split keeps
  its beat markers and retakes, one-frame nudges are exact, and a still can be
  lengthened.
- **Space plays the timeline** after you click a clip, a track header or the ruler.
- **An edit result replaces only the image it was run on**, so moving to another
  image during a run no longer loses your place.
- **Deleting an asset takes it out of its collections.**
- **Closing the app asks first while a hosted generation runs**, not only a local
  one, and a cancelled hosted job stays cancelled.
- **Hugging Face search works in the Foundry again.** Every search failed with an
  error, because the installed Hugging Face library no longer accepts three of
  the options the app passed.
- **A failed Foundry search says why** instead of always reading as offline.
- **A timeline export with audio** no longer overwrites a file of yours named
  `<name>-silent.mp4`.
- **The documentation matches the app.** The guides said Reference Inputs steer
  still images, that a cancelled setup keeps its partial files, and that tags can
  be edited on an asset. Clip length limits are now stated.

### Security

- **Network shares are refused before they are touched** for media, library
  folders and exports. On Windows, looking at one could send your credentials to
  the host it names.
- **The backend answers only loopback host names**, which closes a DNS-rebinding
  path from a web page.
- **A new output folder must come from the folder picker**, and consent to run a
  model's own code can no longer be recorded.
- **Updated dependencies** close published advisories: `ws` 8.23.4, `filelock`
  4.7.0 and `transformers` 5.27.1. Electron is 45.8.2.

## [3.5.0] - 2026-11-12

The first code-signed Windows release. Planned as 3.4.2, which was never
published; the version moved to 3.5.0 because it raises the GPU, driver and
macOS floors (see **Changed**) and adds the Canvas retouch and vector tools.
Windows 3.4.x installs need one manual download: they were unsigned, and their
updater expects a publisher name the signed build does not carry. Curated
release notes: [`docs/release-notes/v3.5.0.md`](docs/release-notes/v3.5.0.md).

UAT and go-to-market readiness release. A full design and engineering audit:
every unwired action found is wired or honestly disabled, the hosted AI routes
stop double-billing and mislabelling cancels, the local GPU path stops breaking
flow-matching models, the packaged app can edit the images it shows, and the
renderer stops rewriting its whole persisted store on every update. Carries the
cancel / Background Batch / ComfyUI-video / token-storage fixes (#93), the dev
venv launch fix (#94) and the 41-item design pass (FINDING-001 to 041) that
landed after 3.4.1, plus a second full audit's remediation: a hardened
Electron boundary (typed and validated IPC, authenticated backend handshake,
no path traversal), crash supervision, durable jobs, a pinned and hash-locked
backend that ships inside every installer, and a current toolchain.

### Added
- **Clone Stamp (S).** Alt+click to set a source, then paint to copy it under a
  soft round brush. Sampling is aligned: the source follows the brush and later
  strokes keep the same offset until a new Alt+click. Size, hardness and
  opacity live in the new Tool options
- **Heal (J).** A Poisson-blended healing brush: texture from the source,
  colour and light from the pixels around the stroke, so the patch has no seam.
  With no source set it spot-heals, picking the best-matching nearby
  neighbourhood on its own. Large strokes solve from a coarse-grid seed, so a
  typical dab heals in tens of milliseconds
- **Retouching is non-destructive and undoable.** Clone and Heal strokes are
  stored as paths and replayed (incrementally) over the base image, under the
  adjustments, filters and layers; each is one undo step, Before/After shows
  the original, and Clear retouching removes them all. Export carries them
- **Shape (U)** draws rectangles, ellipses, lines and arrows (Shift for squares,
  circles and 45-degree lines), and **Pen (P)** draws open or closed, straight
  or smooth paths (click the first point to close; Enter or double-click to
  finish; Backspace and Esc). Each is a layer with outline and fill that
  selects, restyles, moves, scales, rotates and exports like text
- **Tool options** under the tool strip: brush size and colour (the Brush tool
  had neither control before), retouch hardness, opacity and source, shape kind
  and style, and the Pen's Finish, Close and Cancel. [ and ] step the brush
  size; the canvas shows the brush footprint and the clone source

### Changed
- **GPU floor is Turing (RTX 20 / GTX 16) and newer, RTX 50-series included.**
  The bundled PyTorch is 2.14.1 on CUDA 13.2, with Torch-TensorRT 2.14 bundled
  on Windows and Linux (TensorRT stays off until a model family passes the
  verification sweep, and Settings says so); NVIDIA driver 580 or newer is
  required. The Windows backend grows by about 2.4 GB with TensorRT
- **Older NVIDIA cards run on the CPU, and the app says why.** CUDA reported a
  GTX 10-series card as available although the build has no kernels for it,
  so the first generation failed with "no kernel image is available". The
  backend now checks the card against the build's architectures, uses the CPU,
  and the Foundry hardware panel and first-run setup name the card and the
  reason
- **macOS 14 (Sonoma) or newer on Apple Silicon.** The bundled PyTorch arm64
  wheel requires it, so the installer now refuses older systems
- **The backend ships as a one-folder bundle** (`resources/backend/`) built
  from hash-locked requirements, with a startup self-check; the Windows
  release job builds it natively, and every installer carries its own
  dependencies (Python is not needed on the user's machine)
- **Updates are downloaded on request.** Settings > About shows Download
  update once a newer signed build is found (auto-download is off)
- **Ctrl+W no longer closes the window**; closing with work in flight asks
  first, and a second launch focuses the running window
- **Generation jobs survive a backend restart** (persisted, with a schema
  migration), and a crashed backend is restarted by a supervisor
- **Toolchain:** Electron 45.3.1, TypeScript 6.0, Vite 8.3, Vitest 5.1,
  jsdom 31, lucide-react 1.72, framer-motion 14 and electron-store 12. Node
  `^22.22.2 || ^24.15.0 || >=26` (in `engines` and `.nvmrc`)

### Removed
- The video End Frame control (no backend path consumed it), the unused
  `react-router-dom` dependency and two dead release scripts
  (`scripts/model-downloader.js`, `scripts/prepare-release.js`)
- The backend's batch ZIP export endpoint (`/api/v1/batch/export-zip`) and the
  unused model linker: nothing in the app called them, and every unused route
  is attack surface on a token-bearing port

### Security
- **The renderer cannot reach outside the app's own folders.** Every
  file-system IPC call resolves real paths and checks them against the output
  roots and files the user picked (path traversal and symlink escapes are
  refused), and the backend serves media only from the same allow-list
- **Every IPC channel is typed and validated** against one zod contract shared
  by the preload and the handlers, and handlers refuse senders other than the
  app's own window. The raw `store:*` channels are gone
- **The backend is authenticated.** Electron and the backend complete an HMAC
  handshake at launch and every HTTP and WebSocket call carries the session
  header, so another local process cannot drive the GPU or read outputs
- **Strict Content Security Policy** (no `unsafe-inline`), deny-by-default
  permission handlers, and remote fetches limited to the hosted AI routes
- **Stored API keys** (OpenRouter, Hugging Face) are encrypted with the OS
  keychain (`safeStorage`) only after the app is ready, migrated in place, and
  clearing a key really removes it
- **Supply chain:** every GitHub Action is pinned to a commit SHA, workflows
  default to read-only tokens, Dependabot watches npm and Actions, the
  backend installs with `--require-hashes` and `pip-audit` runs in the PR
  gate, and the bundled FFmpeg carries its GPL notice
- **Every high advisory in the shipped and dev trees is cleared.** axios 1.20.0,
  zod 4.6.7, fast-uri 3.1.9 and follow-redirects 1.16.1 on the shipped path;
  Electron 45.3.1 (the runtime), Vite 8.3.8 and Vitest 5.1.0 in the
  toolchain. `npm audit` and `npm audit --omit=dev` both report zero
- **Hosted API keys never reach logs or error causes.** OpenRouter errors no
  longer carry the AxiosError (whose config holds the bearer key) as `cause`,
  and every backend-call log line records only the message and HTTP status
- **Windows releases are code-signed** through Azure Artifact Signing
  (publisher `Sharif Elsalaymeh`, the identity-validated certificate subject).
  `win.signtoolOptions.publisherName` now matches that subject, so
  `verifyUpdateCodeSignature` accepts signed updates; the tag-triggered Release
  workflow signs in CI with a service principal limited to the signer role on
  one certificate profile, and refuses to publish without curated notes in
  `docs/release-notes/`
- **Packaged builds drop the reload and DevTools accelerators.** A minimal
  application menu keeps the Edit roles text fields need; Ctrl/Cmd+R, F5,
  F12 and the DevTools chords are swallowed, so a stray reload can no longer
  discard a running session
- **Timeline export writes only `.mp4` files**, to an existing folder or inside
  the output directory, and removes its partial files on failure

### Fixed
- **FLUX, FLUX Fill and SD 3.5 generate correctly on the local GPU path.** The
  scheduler swap no longer replaces their flow-matching scheduler with an
  Euler/DPM one (the default `Euler a` hit every run). Swaps derive from the
  scheduler the model loaded with, and Karras sigmas are a constructor argument
- **A fresh install's first Generate targets an installed model.** The default
  `flux-dev` is outside the first-run install set; the model picker now moves an
  unknown or not-installed selection onto an installed model on first load,
  and badges models whose weights are not on disk
- **Prompt Studio Enhance and Expand work on the Local provider** (the handler
  returned no `success` flag, so every call read as a failure)
- **Hosted generations are sent once.** Billed OpenRouter and Hugging Face
  generations retry only on 429 or a 503 with Retry-After, never on a timeout,
  and local generation, edit, export and conversion submits are no longer
  resubmitted when the backend is slow to answer
- **Cancelled Hugging Face jobs stay cancelled** instead of being overwritten as
  failed or completed
- **Hugging Face text-to-video uses provider routing** (`textToVideo`, provider
  `auto`, 600 s deadline); the prompt-assist default is the ungated Qwen 2.5 7B
  Instruct, and a 403 on a gated model says to accept its license
- **Random video seeds are random** (seed -1 always rendered seed 0), video
  frame counts are capped per model family, video progress is reported per step,
  and an installed video model is resolved by its architecture, not its id
- **One model stays resident.** The image and video generators release each
  other's pipelines before loading, so switching models no longer stacks two
  multi-GB pipelines in VRAM; deleting a model evicts it and re-indexes
- **A dead ComfyUI connection is noticed**, and jobs fall back to the built-in
  engine when queueing to ComfyUI fails
- **Canvas undo and redo restore the edit**, the panel's Undo/Redo buttons work,
  and Before/After and History are real
- **Canvas tool shortcuts work on the Canvas tab** (they were wired to the Story
  canvas and also fired on Ctrl combinations); Eyedropper works
- **All 15 adjustment sliders and the Filters tab change the image**, and edits
  can be **exported** as a new asset (`<output>/edits/`)
- **The packaged app can read back the pixels it edits** - backend outputs and
  imported files no longer taint the canvas, which had disabled adjustments, the
  eyedropper and Export in the build users run
- **Pipelines run**, step by step, with live status and cancel; Region Lock
  Generate runs a masked inpaint instead of the first pipeline in the list; and
  custom pipelines survive a restart
- **Collections can be used**: add to collection from assets and the preview,
  rename, delete, and open a collection to see its assets
- **The Region tab no longer traps you**, and region mode turned on from the
  canvas toolbar is no longer switched straight off
- **Failures are no longer silent** in export, copy, bulk delete, crop,
  settings saves, AI Director actions and Start Backend
- **Cancel Batch clears its spinners** and says how many prompts were cancelled
- **Quick Generate runs the HuggingFace still-image route** - it sent the local
  checkpoint id to the hosted route and refused to run with the backend offline
- **Window-wide shortcuts leave keys to the focused control**: Space presses a
  focused button again, arrows on a slider no longer scrub the timeline, and
  Ctrl/Cmd chords no longer also split clips, zoom the canvas or pick mask tools
- **The timeline's Storyboard/Animation/Canvas switch fits at 1280 px** (the
  zoom group clipped it to its first button)
- **The `?` shortcut sheet and the guides list only real bindings**, with
  Ctrl/Cmd, alternatives and where each key is live
- **The in-app User Guide matches the app**: seven Settings tabs, HuggingFace
  routes (video included), the `Euler a` default, per-card batch prompts, no
  phantom drop targets, context menus or timeline keys
- **`VISION_STUDIO_SKIP_BACKEND=0` starts the backend** (any non-empty value
  skipped it), and the no-backend dialog no longer points at a Python-path
  setting that does not exist
- `/ws` cleans up after bad frames and sends each job's final state, and
  oversized upscales are refused before allocating
- Backend: Pydantic v2 `model_dump()` throughout (29 deprecation warnings gone)
- **Packaging builds again**: the app icons are back in `build/`, the Windows
  and shared builder configs agree (publish feed, signature check, licenses),
  and signing verification runs on Windows without `npx.cmd` errors
- **Region Lock** exposes strength, invert, blend and feather, and the masked
  inpaint honours them
- **A failing panel no longer blanks the app** (per-view error boundaries),
  job progress is tracked in the store so it survives switching views, and the
  Video Start Frame reaches the backend
- **Persisted state moved to IndexedDB** (with a one-time migration), and the
  results grid lays out by measured width
- Large retrieval ingests are sent in chunks the backend accepts, the rate
  limiter keys on the socket peer (a forged `X-Forwarded-For` could bypass
  it), and free VRAM is measured only after the previous model is released,
  so precision and offload are chosen from the memory actually available
- Dialogs trap and restore focus, modal shortcuts stay inside the open dialog,
  the asset grid is keyboard navigable, and lint enforces the jsx-a11y rules

### Performance
- **Entry bundle 782 kB -> 442 kB** (gzip 205 -> 120 kB): every non-startup
  view is lazy-loaded
- **Persisted state is written once per 400 ms** instead of synchronously on
  every store update, and flushed on hide/unload
- The full-screen film grain is a static tile with a stepped transform (it
  re-rasterized an SVG filter ten times a second, forever); dock resizing,
  playback, polling, galleries (poster-only video tiles), long lists
  (virtualized) and the iteration graph (capped when persisted) no longer
  re-render or rewrite the store on every frame

### Design
- Reduced motion is honoured app-wide (`MotionConfig`), chrome buttons show
  their hover and press states, overlay radius is reserved for overlays (with a
  guard test), fields share the recessed-well recipe with a visible focus
  border, UI labels are mono, dialogs share one shell, empty states share one
  component, and route LEDs reflect real configuration

### Documentation
- **The Canvas guides cover the new tools**: the in-app User Guide, the `?`
  sheet, `docs/USER_GUIDE.md`, `docs/KEYBOARD_SHORTCUTS.md`, the README and
  UAT rows CAN-15 to CAN-21
- **npm 10 can update the lockfile again.** A vite 8 peer chain under vitest
  crashed npm 10's resolver (`reading 'edgesOut'`); `overrides.vite: "$vite"`
  stops it, npm 10 and 11 write identical lockfiles, and a new PR-gate
  Lockfile job guards both. CONTRIBUTING documents the workflow
- New [User Guide](docs/USER_GUIDE.md), [Troubleshooting](docs/TROUBLESHOOTING.md),
  [Keyboard shortcuts](docs/KEYBOARD_SHORTCUTS.md) and
  [UAT checklist](docs/UAT_CHECKLIST.md); dated audits and handoffs moved to
  `docs/archive/`; setup docs state the real Node (`^22.22.2 || ^24.15.0 ||
  >=26`, in `engines`) and Python (3.12, the version the hash locks are
  compiled for) requirements; every current doc's links and
  anchors are checked

## [3.4.1] - 2026-09-16

### Security
- **The js-yaml override is narrowed from the 5.x line to `^4.3.2`, the actual
  patch.** 3.4.0 cleared
  [GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh) by
  overriding `electron-updater`'s `js-yaml` to `^5.4.2`. That was broader than
  the advisory required: the fix shipped on the 4.x line as 4.3.2, and
  `electron-updater@6.8.9` declares `js-yaml: ^4.1.0`, which 4.3.2 satisfies.
  The override is now `^4.3.2` - still scoped to `electron-updater`, but a floor
  on the line the package actually declares rather than a substituted major
  sitting on the code path that parses a network-fetched update feed. The tree
  resolves a single js-yaml 4.3.2, shared by the shipped path and the packaging
  toolchain; the nested 5.4.2 copy is gone. `npm audit` and
  `npm audit --omit=dev` both report zero, and the three live production feeds
  (`win/latest.yml`, `mac/latest-mac.yml`, `linux/latest-linux.yml`) were
  fetched and parsed through the resolved 4.3.2 - all three return version
  3.4.0 with the expected keys

### Fixed
- **A test that asserted nothing now asserts what its name claims** -
  `tests/dependency-overrides.test.ts` ended with
  `expect(parseVersion(v).length).toBe(3)`, which is true of every semver
  string. It stayed green with the advisory range deliberately broken, so it
  was coverage in name only. It now range-checks the js-yaml the root tree
  resolves; break-checking by widening the range fails two assertions where it
  previously failed one

## [3.4.0] - 2026-09-13

Canvas and measurement release: the region tools on the Canvas tab can draw
again, the Konva stage and the edit inspector stop re-rendering on project
writes that have nothing to do with them, two panels stop crashing when the
renderer runs outside Electron, and the performance suite measures the shipped
bundle - and the page rather than its own harness - instead of the dev server it
had been benchmarking. Carries a HIGH advisory fix on the shipped auto-update
path. Additive - no known breaking changes.

### Security
- **[GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh)
  cleared from the shipped update path.** js-yaml
  4.0.0-4.3.1 does not bound CPU use in `maxTotalMergeKeys` for empty merge
  sources, so a crafted document can pin the parsing thread. It reached the
  shipped tree through one package: `electron-updater` calls `load()` at three
  sites, one of them `out/providers/Provider.js:97` - the parse of the update
  feed fetched over the network. js-yaml published the 4.x patch as 4.3.2 on
  2026-08-26 under dist-tag `v4-legacy` - the advisory range is
  `>=4.0.0 <4.3.2` - and `electron-updater@6.8.9` declares `js-yaml: ^4.1.0`,
  which 4.3.2 satisfies, so a plain install already resolves the shipped path
  to a patched parser. It is additionally pinned by an override scoped to
  `electron-updater` alone, putting that subtree on 5.4.2 and leaving the
  non-shipped packaging toolchain on 4.3.2. The override is broader than the
  advisory required; it is retained for now and tracked in
  `docs/dependency-security.md`. Verified by parsing the three live production
  feeds under 4.3.2 and 5.4.2 and diffing: identical.
  `tests/dependency-overrides.test.ts` asserts the
  override is declared and scoped, that the *installed* tree resolves outside
  the advisory range, and that the substituted parser still round-trips a real
  feed with numeric scalars intact
- **Four dev-tree advisories taken rather than documented as exceptions** -
  `vitest`/`@vitest/mocker` 4.1.8 -> 4.1.11
  ([GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9)),
  `browserslist` 4.28.1 -> 4.28.9
  ([GHSA-c83g-rgw3-j3cx](https://github.com/advisories/GHSA-c83g-rgw3-j3cx),
  [GHSA-73wf-gq98-2v4g](https://github.com/advisories/GHSA-73wf-gq98-2v4g)) and
  `baseline-browser-mapping` 2.10.0 -> 2.11.23
  ([GHSA-w5vr-8v7q-w6rv](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv)).
  `npm audit` and `npm audit --omit=dev` both report zero

### Fixed
- **The torch stack is pinned, so macOS stops resolving its own version** -
  `installPyTorch` installed bare `torch torchvision torchaudio`, unpinned. On
  the CUDA rungs that was invisible, because the cu121 index stops at torch
  2.5.1 and so pinned them by accident. macOS has no CUDA wheels, falls through
  to the `cpu` rung, and that index tracks latest - so macOS was the one
  platform whose torch version could move on its own, and it moved. The v3.4.0
  macOS release build resolved `torch-2.14.0 torchaudio-2.11.0
  torchvision-0.29.0` from the same spec that shipped 3.3.0 in August, and the
  bundle died on startup: `transformers/image_utils.py:54` raised
  `RuntimeError: operator torchvision::nms does not exist`, cascading into
  `diffusers.loaders.peft` and then `diffusers.models.unets.unet_motion_model`,
  so the macOS job failed its backend smoke gate. Linux, never leaving cu121,
  built and published from the identical commit, and the backend source had not
  changed between the two releases at all - only the resolved dependency set
  had. All four install rungs now install one pinned triple - torch==2.5.1,
  torchvision==0.20.1, torchaudio==2.5.1 - with only the wheel flavour differing
  (`build-backend.cjs:160`, spec at `:163`, applied at `:177`, `:182`, `:187`
  and `:195`). Those versions are not a guess: they are the set Linux built,
  smoke-tested and published on that same run. `tests/torch-pins.test.ts:37`
  holds all three to `==` with torchaudio in lockstep, `:50` refuses a rung that
  resolves its own version, and `:66` ties the pin to the PyTorch version
  `README.md:227` advertises
- **Settings and the workflow workbench no longer crash outside Electron** -
  `src/types/electron.d.ts:509` declares `window.electron` as a required
  property. That holds inside the shipping app and nowhere else, so the compiler
  could not flag mount-path code that assumed it, and there is no preload in the
  two hosts this bundle is also loaded into: the `vite preview` build the
  performance suite measures and the dev server used for headless design review.
  `SettingsPanel` evaluated `window.electron.settings.get()` synchronously in a
  mount effect, throwing "Cannot read properties of undefined (reading
  'settings')" before first paint and rendering its ErrorBoundary instead of the
  panel; a second effect produced an unhandled rejection; `WorkflowWorkbench`
  did the same with `accounts.list()`. All six mount-path call sites now resolve
  the bridge through `getElectronBridge()`
  (`src/utils/electronBridge.ts:30`, used at `src/pages/SettingsPanel.tsx:202`,
  `:231`, `:294`, `:333`, `:455` and
  `src/components/workflow/WorkflowWorkbench.tsx:113`) and degrade to an empty
  state instead of throwing. A browser run against the shipped bundle now
  reports zero page errors across all five panels, against one before. Event
  handlers are deliberately untouched: they only run in a window Electron
  opened. Covered by `src/utils/electronBridge.test.ts`,
  `src/pages/SettingsPanel.test.tsx:292`,
  `src/components/workflow/WorkflowWorkbench.test.tsx:316` and, structurally,
  by `tests/electron-bridge-mount-paths.test.ts`
- **Node tests get the test timeout the config says they get** -
  `vitest.config.ts` set `testTimeout: 20000` with a comment explaining that
  full-suite runs under the pre-commit hook saturate CPU and flake on the
  default. That value never reached the `unit` project: a project declaring its
  own `test` block does not inherit it, so every node test - most of the suite -
  ran against the 5s default. Demonstrated directly: a 6s test fails with "Test
  timed out in 5000ms" without a project-level value and passes with one. The
  `unit` project now restates it (`vitest.config.ts:28`), as the `component`
  project already did. Found when a new whole-repo scan test passed in isolation
  and failed in the pre-commit gate
- **The edit inspector no longer re-renders on unrelated project writes** - the
  same defect the Konva stage was fixed for, in a fourth component:
  `EditPropertiesPanel` derived the active region lock and the active scene by
  hand from a `projects` array subscription, so a write to another project or
  another scene re-rendered the whole inspector, filter grid and sliders
  included. It now subscribes through the same identity-preserving selectors
  (`src/components/edit/EditPropertiesPanel.tsx:140`), which also removes the
  duplicated derivations. Covered by Profiler commit-count tests
  (`src/components/edit/EditPropertiesPanel.test.tsx:46`)
- **Region-lock masks can be drawn on the Canvas tab** - the Canvas tab renders
  `EditCanvas`, not the generation `Canvas`
  (`src/components/layout/DockviewLayout.tsx:64`), and `EditCanvas` mounted the
  region mask toolbar without any drawing surface behind it. Selecting Rectangle
  and dragging could never reach a region lock, so a lock's mask stayed at its
  default bounds. `EditCanvas` now renders the mask surface over the displayed
  image (`src/components/edit/EditCanvas.tsx:553`), scaled to the stage and
  bound to the active lock; the AI inpaint mask still takes precedence while it
  is open, so only one surface ever owns the pointer
- **The Konva canvas no longer re-renders on unrelated project writes** - the
  region-lock work above resolved the active lock from a `projects` array
  subscription, and `CanvasControlLayerRail` resolved the active scene the same
  way. Every project writer rebuilds `projects` wholesale
  (`src/store/slices/projectSlice.ts:715`), so renaming a project or writing a
  region on another scene re-rendered the whole Konva stage. Both now subscribe
  through selectors that resolve the object and preserve its identity -
  `selectActiveRegionLock` (`src/store/slices/projectSlice.ts:940`, used at
  `src/components/edit/EditCanvas.tsx:79`) and `selectActiveScene`
  (`src/store/slices/projectSlice.ts:956`, used at
  `src/components/canvas/CanvasControlLayerRail.tsx:181`). Covered by a Profiler
  commit-count test (`src/components/edit/EditCanvas.test.tsx:218`) and selector
  identity tests (`src/store/slices/projectSelectors.test.ts`)
- **CI's TypeScript job type-checked nothing** - both gating workflows ran
  `npx tsc --noEmit`. `tsconfig.json` is a solution file (`"files": []` plus
  `references`), and TypeScript only follows references under `--build`, so that
  command compiled zero files and the job passed by construction - on every pull
  request and on every release. Measured rather than reasoned about: with a
  deliberate `TS2322` in `src/utils/electronBridge.ts`,
  `npx tsc --noEmit --listFiles` lists 0 files and exits 0, while
  `npm run typecheck` exits 2 and names the error. Both workflows now run
  `npm run typecheck` (`.github/workflows/pr-gate.yml:35`,
  `.github/workflows/release.yml:46`). Note that this gate had been inert since
  the solution-style `tsconfig.json` was introduced, so a type error could have
  reached `main` at any point before now
- **Public documentation stated test counts, commands and CI gates that were no
  longer true** - the README told contributors to run the backend suite with
  `python -m unittest discover`, which `CONTRIBUTING.md` separately and
  correctly forbids because it silently skips the pytest-style suites;
  `CONTRIBUTING.md` documented `npm run dev:frontend` and `npm run dev:backend`,
  neither of which exists in `package.json`; and `docs/ARCHITECTURE.md` §10
  listed Vitest 3 with 16 files / 119 tests, a `unittest` backend of 7 files, a
  `happy-dom` environment the repo does not depend on, and `npm run lint` as a
  CI gate that no workflow runs. Every count in the README, `CONTRIBUTING.md`
  and `ARCHITECTURE.md` is now the measured v3.4.0 figure and names the command
  that reproduces it
- **The Windows installer stops stamping a hardcoded version** -
  `scripts/installer.iss` carried `#define MyAppVersion "3.2.0"` as a literal and
  it had already gone stale: at 3.3.0 `npm run build:windows` would have produced
  `Vision-Studio-3.2.0-Setup.exe`, carrying AppVersion 3.2.0 into Add/Remove
  Programs - an installer that misreports which release it contains, and that
  overwrites the real 3.2.0 artifact if published. The define now arrives on the
  ISCC command line sourced from `package.json`
  (`scripts/build-windows.cjs:338`), and the script `#error`s when it is absent
  (`scripts/installer.iss:11`) rather than defaulting to a value that could go
  stale again; `AppVersion`, `AppVerName` and `OutputBaseFilename` all read the
  define (`scripts/installer.iss:23`, `:24`, `:33`).
  `tests/version-sync.test.ts:69` fails on a reintroduced literal, and `:81`
  fails if the build ever stops passing the define

### Added
- **A gate on unguarded mount-path uses of the preload bridge** - the rule that
  mount paths must reach `window.electron` through `getElectronBridge()` while
  event handlers need not was carried by an argument in a comment, so nothing
  stopped the next unguarded mount-path call from being added. It is now
  enforced by `tests/electron-bridge-mount-paths.test.ts`, which builds a
  per-file call graph over `src` - module scope, component and hook render
  bodies, and effect callbacks as roots - and reports any bare `window.electron`
  dereference reachable from one. Optional-chained access and a guard that
  precedes the dereference are both accepted; 15 fixtures pin the classifier in
  both directions so a scanner that silently stops finding anything is not
  mistaken for a clean repo. It found one call site the earlier scan had missed
  (`src/pages/SettingsPanel.tsx:455`, reached from the account effect at `:358`),
  now guarded
- **A gate on the CI type-check gate** - `tests/ci-typecheck-gate.test.ts` fails
  the suite if either gating workflow reverts to a bare `tsc --noEmit`, and -
  the part that keeps this fixed rather than fixed-once - if a project is added
  to `tsconfig.json`'s `references` without being added to the `typecheck`
  script, which would reopen the same blind spot on a narrower surface. That is
  not hypothetical: `tsconfig.tests.json` was added to both in this release, and
  nothing but review would have caught it if it had not been

### Changed
- **The archived design records declare their own provenance.** `docs/plans/`
  and `docs/superpowers/` ship in a public repository, and `docs/INDEX.md`
  framed them correctly as historical - but only for a reader who arrived
  through the index. A reader landing on one file from a search engine got no
  framing at all, and a plan written in the present tense read as a description
  of the shipped product. Every dated record now opens with a blockquote banner
  naming its date and its status as a record of intent, and each archive
  directory has a README saying what it holds and what it is not.
  `tests/docs-provenance.test.ts` enforces both, and asserts it found >50
  documents first so a sweep that silently matched nothing cannot pass
- **The README shows the application.** Six screenshots captured from the
  running app by [`scripts/capture-screenshots.mjs`](scripts/capture-screenshots.mjs),
  which drives the real navigation against a throwaway profile - no mock-ups and
  no seeded fixture data, so the genuine empty states and hardware readout are
  what appear. Re-running the script is how they stay true
- **`WINDOWS_BUILD.md` no longer advertises an NSIS licence page.**
  app-builder-lib emits one only for `nsis.license` or a `license.*`/`eula.*`
  file in `build/`; Vision Studio sets neither, and the synthesised
  `LICENSE.txt` was deliberately removed in 3.3.0. The doc went on describing
  the page after it stopped existing. Two `tests/packaging-config.test.ts` cases
  now assert in both directions, so wiring a real licence page fails the test
  rather than silently re-stranding the doc
- **`docs/API_ENDPOINTS.md` anchors what `POST /api/models/scan` merges** to
  `backend/foundry/index_service.py`, and the test checks each advertised feed
  against `IndexService.scan` itself
- **`docs/dependency-security.md` no longer carries a resolved exception.** Its
  table still described the `electron-builder@25` `tar` tree against a deferred
  "upgrade 25 -> 26" remediation; that upgrade had already landed (the repo
  builds on `electron-builder@26.15.3`) and none of those packages appear in the
  audit any more. A stale exception reads as a live accepted risk, so the table
  is deleted rather than left standing
- **The performance suite measures the shipped bundle, not the dev server** -
  `tests/e2e/performance/performance.spec.ts` ran against `vite dev`, so its
  numbers described Vite: a cold dev server reported 250 resource entries
  against a `< 250` budget and timed out the page-load test, where the
  production bundle reports 17 and loads in ~0.7s. Playwright now starts a
  second web server on :4273 serving a fresh production build
  (`playwright.config.ts:72`, `npm run preview:web`) and the performance specs
  point there; every other spec still uses the dev server on :5173. Three
  further measurement defects are fixed with it: panel switches are measured
  warm, because the first visit to a code-split panel pays a one-time chunk
  download; clicks skip Playwright actionability waits, which were timing the
  settle of a 150ms CSS transition rather than the 11ms panel render. No budget
  was loosened
- **The settings panel now has a switch-time budget** - it had functional
  coverage (`tests/e2e/accessibility.spec.ts:107` and the visual suite, both on
  the Electron fixture) but no performance budget anywhere, because it could not
  mount outside Electron. With its mount paths guarded it mounts in a browser,
  so it joins the panel matrix
  (`tests/e2e/performance/performance.spec.ts:99`) and is measured against the
  same budget as every other panel; the switch into it measured 13.2-20.7ms
  once the measurement moved into the page (see below)
- **The page-load budget measures the page, not the harness** - the test wrapped
  a Node-side stopwatch around `waitForLoadState('networkidle')`, so it measured
  Playwright RPC and a 500ms no-request debounce on top of the load. Broken down
  on the shipped bundle: the page's own navigationStart to loadEventEnd is
  40-86ms and `networkidle` adds a further 410-620ms, which is how a 3000ms
  budget came to report 700-769ms idle and 2499ms on a contended run - a 3.5x
  swing in a number the app never moved. It now reads
  `PerformanceNavigationTiming.duration` inside the page
  (`tests/e2e/performance/performance.spec.ts:352`). Re-measured with 7 of 8
  cores saturated, the new figure moved 40-82ms to 47-86ms where the old form
  went 545-590ms to 627-967ms, so the budget is tightened to 1000ms and no
  longer fails for a busy runner
- **The panel-switch and time-to-interactive budgets measure the page, not the
  harness** - the last two Node-side stopwatches in the suite. Panel switching
  wrapped `Date.now()` around a Playwright click and a `waitForSelector`, so it
  timed two RPC round trips and the runner's scheduling alongside the app: the
  same switches read 198-419ms run to run and produced 448ms and 593ms outliers
  under load, which `retries: 1` absorbed rather than reported. Time to
  Interactive started its clock after `page.goto` had already resolved, so it
  measured neither the navigation nor the mount cleanly. Both now take both
  endpoints inside the page - a capture-phase click listener and a
  MutationObserver plus frame pump on the target selector
  (`tests/e2e/performance/performance.spec.ts:168`). Measured across 9 full
  matrices, 45 switches: 12.5-90.8ms idle and 10.9-62.1ms with 7 of 8 cores
  saturated, so the contended run is no longer the slower one. The panel-switch
  budget is tightened 350ms to 250ms on that evidence
  (`tests/e2e/performance/performance.spec.ts:51`); the TTI budget is held at
  2000ms because the figure it guards now covers strictly more work than before
  (568-912ms measured). Proven capable of failing: a 300ms stall injected into
  `GeneratePanel`'s render took `settings -> generate` from ~50ms to 344.3ms and
  tripped the budget, while the four switches that do not render that panel
  stayed at 14-22ms
- **The performance suite can no longer measure a different application** -
  `vite preview` defaults to :4173 and Playwright's `reuseExistingServer` probes
  the URL before running its own command, so whatever answered first was
  measured. That port was found serving an unrelated project's preview build
  (title "WealthWise OS") while this work was in progress. The performance
  server moves to a port no other Vite project claims by default
  (`playwright.config.ts:20`) and no longer reuses an existing server, which is
  what makes the config's long-standing claim that the numbers describe the
  current source actually true - previously a stale build from an earlier run
  was adopted as-is. The dev server stays on :5173, where the port is
  load-bearing for the backend CORS allow-list (`backend/main.py:436`) and the
  documented workflow (`CONTRIBUTING.md:92`), and where a foreign app fails the
  behavioural specs loudly instead of yielding a plausible wrong number. Guarded
  by `tests/playwright-config.test.ts`
- **Everything under `tests/` is typechecked** - `tsconfig.app.json` covered
  only `src`, `shared` and `tests/setup.ts`, so no integration test and no e2e
  spec was ever seen by `tsc`. A new `tsconfig.tests.json` covers the tree and
  runs in `npm run typecheck` (`package.json:33`); it found 20 errors on first
  run, including five in `tests/vite-config.test.ts` where a
  `ManualChunksOption` union was called without narrowing. Two release scripts
  gained declaration files (`scripts/publish-r2-core.d.cts`,
  `scripts/verify-release-signing.d.cts`) rather than enabling `allowJs`, which
  measured 27s against 10s on a config the pre-commit hook runs
- **The version-sync test no longer pins a release date** -
  `tests/version-sync.test.ts:57` compared the newest changelog heading against
  a hardcoded `2026-08-24`, so a release that slipped a day failed as a
  version-sync defect and every release needed a hand-edit. It now matches the
  heading by shape and validates the date by round-tripping it through `Date`,
  which still fails on a stale `## [Unreleased]`, a stale version, a missing
  date, and an impossible one like `2026-13-45`
- **Frame rate and heap growth are recorded, not gated** - both measured the
  runner rather than the app: a headless runner does not drive
  `requestAnimationFrame` from a real compositor (the same idle production page
  measured 35.4fps and 56.8fps on consecutive runs against a `>= 55` gate) and
  exposes no dependable GC hook. Both tests now record their measurement as a
  Playwright annotation and assert only that the probe returned a usable
  reading. The 55fps threshold was not lowered - it was removed as a gate. These
  two tests are explicitly not coverage of frame rate or of memory leaks

- **CONTRIBUTING links the policy documents** - a contributor lands on
  `CONTRIBUTING.md`, not on the README badge row, and it linked neither the code
  of conduct nor the security policy. The security gap was the one that mattered:
  "Where to Report" gave an email address with no route to a private advisory and
  no statement of scope, so the fastest path for someone who had found a
  vulnerability was to open a public issue - which is itself the disclosure. Both
  policies are now linked from the top of the document (`CONTRIBUTING.md:7`,
  `:10`, and again in the index at `:22`, `:23`), and the reporting section routes
  to a GitHub private advisory (`CONTRIBUTING.md:454`) with `SECURITY.md` named
  for scope and disclosure timelines (`:455`)

## [3.3.0] - 2026-08-23

Codebase audit release: ten shipped-but-hollow features made real, three dead
modules removed, the whole class of design-system colour drift closed off with a
guard test, and every known dependency advisory cleared. Additive - no known
breaking changes.

### Added
- **Model Foundry acquire flow** - Discover results now render the full result
  card (tier, security badges, downloads/likes/size, license) with a working
  **Acquire** action, live download-job status, and the license-gate hand-off.
  Pickle and `trust_remote_code` results route through the security consent
  dialog and only download once consent is granted. Search previously listed
  nothing but a model name, so there was no way to install what you found
- **Layer canvas mounted in the Edit workspace** - the Konva surface that draws
  and transforms `editLayers` now renders in the centre of the Canvas tab. The
  tool strip, layer list, and text controls already wrote to that model; nothing
  had been drawing it
- **Real asset tagging** - `assetAnalysis` derives style, subject, colour, and
  mood tags from the positive prompt by whole-word lexicon match, longest term
  first. Confidence is the term's positional weight in the prompt (earlier
  tokens carry more), colour tags resolve to their real sRGB hex, and the
  negative prompt is excluded. Nothing is guessed or fabricated
- **Tagging modes wired** - the Settings tagging control now governs behaviour:
  `on-generation` analyses as renders land, `background-batch` and `on-demand`
  queue for the Analyze control, `off` does nothing. The queue is drained, and
  smart collections re-evaluate whenever new metadata arrives
- **Keyframe authoring** - the animation editor can add a keyframe at the
  playhead for the selected layer, edit its interpolation and easing, and
  delete it. (Corrected: this entry originally also said keyframes could be
  retimed via the filmstrip. They cannot - the filmstrip only selects and adds
  keyframes, and no caller updates a keyframe's time.) `addKeyframe`/`updateKeyframe`/`deleteKeyframe` had no
  callers, so the editor could only ever show its empty state
- **Onion-skin controls** - depth, opacity, and direction controls, with the
  overlay mounted over the active storyboard scene. The toolbar toggle
  previously flipped a flag nothing consumed
- **Scene camera moves** - a `SceneCameraPanel` in the storyboard inspector adds,
  selects, retimes, and deletes `Scene.camera` keyframes through the existing
  camera editor. Playback already badged a scene "CAM", but nothing could
  author one
- **Launchpad workspace** - the Launchpad centre view is now a real entry
  surface: quick actions into Generate/Quick/Batch/Storyboard, the most recent
  renders (click to open in the viewer), and the project list. It previously
  rendered the word "Launchpad"
- **Character-to-scene assignment** - character cards assign and unassign on the
  active scene and reflect selection; they were inert with `isSelected={false}`
- **Collection cards** - real asset thumbnails (cover asset first), working
  activation, and the query terms a smart collection matches on. The Tagged and
  Untagged filters now filter
- **Palette guard test** - `carbon-pro-palette.test.ts` fails on any stock
  Tailwind hue class in `src/`, so single-accent discipline cannot drift again

### Fixed
- **Iteration tree could corrupt itself** - "Fork" passed the node's own job, so
  the node became its own parent *and* its own child, producing a cycle that
  made the tree unwalkable. `addIteration` now rejects a self-parent and a
  parent id that names no node
- **Fork and re-roll fabricated renders** - both minted a tree node carrying the
  previous render's thumbnail without generating anything. They now load the
  iteration's real settings into the generator (fork keeps the seed, re-roll
  releases it) and record the node as the parent of whatever renders next
- **Iteration lineage was never recorded** - completed jobs were always attached
  as roots, so branches and settings diffs could never appear
- **Onion skin ghosted empty frames** - a frame slot with no image rendered
  `<img src="">`, which draws nothing and makes the browser re-request the
  current document. Blank slots are now skipped
- **Filmstrip reported a fixed 100ms** under every frame regardless of the real
  keyframe spacing; durations are now measured gaps
- **Analyze control did nothing** - it called `analyzeAssets([])` and disabled
  itself whenever the queue was non-empty. It now reports and drains the real
  untagged count, and explains itself when tagging is off
- **Dead interactions announced as controls** - collection cards
  (`role="button"`), character cards, and pipeline step dots all carried
  accessible names and pressed state while doing nothing. Each is now wired, and
  the pipeline dots degrade to plain status indicators when no handler is passed
- **Design-system colour drift** - 54 stock Tailwind palette classes across six
  files moved onto Carbon Pro tokens: region-lock and prompt-syntax states onto
  `--color-status-*`, category badges onto surface depth, theme swatches onto
  literal preview values

### Removed
- `CollectionsPanel.tsx` - a divergent duplicate of the mounted `CollectionsPage`
- `ScenePlaybackStrip.tsx` - superseded by the store-integrated `StoryboardPlayback`
- `hostedControlAssets.ts` - built for hosted ControlNet/inpaint, then superseded
  by the authoritative decision to reject those passes (HuggingFace documents no
  such contract)

### Changed
- `MonoLabel` forwards an `id`, so a region can name itself via `aria-labelledby`
- `FrameFilmstrip` takes `addLabel`/`addDisabled`/`addTitle`, so a host can name
  and gate its add control instead of always saying "Add frame"
- The backend no longer carries its own version literal. It had drifted two
  releases behind, reporting `3.1.1` from a 3.2.0 install in its OpenAPI spec, on
  its root endpoint, and in the User-Agent it sent to Hugging Face and CivitAI.
  Electron now passes `app.getVersion()` down when it spawns the process, and
  `backend/version.py` resolves that single number

### Security
- **All 19 known dependency advisories cleared.** Seven in the shipped tree,
  including an `electron-updater` flaw that leaked `PRIVATE-TOKEN` and
  `Authorization` credentials across a cross-origin redirect
  ([GHSA-p2f4-r6v6-j797](https://github.com/advisories/GHSA-p2f4-r6v6-j797)), and
  twelve in the build toolchain - a `node-tar` chain under electron-builder 25
  carrying path-traversal, symlink-poisoning and DoS advisories
  ([GHSA-34x7-hfp2-rc4v](https://github.com/advisories/GHSA-34x7-hfp2-rc4v),
  [GHSA-23hp-3jrh-7fpw](https://github.com/advisories/GHSA-23hp-3jrh-7fpw), and
  others). `npm audit` and `npm audit --omit=dev` both report zero
- **Installers now carry Vision Studio's own MIT notice.** `LICENSE` was never
  packaged, and `THIRD-PARTY-LICENSES.md` - the one licence document inside an
  installer - pointed readers at a `LICENSE.txt` that was not there either. MIT
  requires the notice to travel with every copy
- `scripts/build-windows.cjs` no longer synthesises licence text. It used to
  write its own `LICENSE.txt` when one was absent, naming the wrong copyright
  holder and stopping short of the entire liability limitation
- Published a security policy ([`SECURITY.md`](SECURITY.md)) with private
  reporting, disclosure timelines, an explicit scope, and safe harbour

### Build
- **electron-builder 25 -> 26.** The major moved every signtool option under
  `win.signtoolOptions`; `tests/packaging-schema.test.ts` now validates both
  packaging configs against the installed electron-builder schema, so a removed
  option fails as a unit test instead of aborting a 40-minute CI package run
- `verify-release-signing.cjs` mirrors the publisher name into the Azure signing
  block, read back from `electron-builder.yml`. app-builder-lib ignores
  `signtoolOptions` entirely when Azure signing is active, which would have left
  update-signature verification resolving against no publisher name at all

## [3.2.0] - 2026-07-18

Feature + design release on top of 3.1.1. Real canvas text layers in the Edit
workspace, the workflow LoRA Loader node wired to the installed-LoRA library,
the hosted HuggingFace LoRA slice, and full Carbon Pro design conformance.
Additive - no known breaking changes.

### Added
- **Canvas text layers (Edit workspace)** - the Text panel now drives the real
  layer model end to end: add, edit, and delete text layers with live styling
  (font, size, weight, color, shadow, stroke, blend mode, opacity), rendered on
  the canvas via Konva with click-to-select and drag/transform persistence. A
  single shared selection keeps the canvas, layer list, and Text panel in
  agreement, and every mutation records a history entry. The font list
  (`src/features/edit/textLayers.ts`) offers only the bundled IBM Plex families
  plus OS-safe stacks, so a layer can never silently fall back to a missing
  pre-Plex font
- **Workflow LoRA Loader node** - the graph's LoraLoader is now first-class: a
  node-inspector LoRA picker fed from the installed-LoRA library (incompatible
  entries shown but disabled), a model-strength control, and ComfyUI-faithful
  defaults so graphs export cleanly. The sampler's model input walks
  checkpoint -> LoraLoader chains (cycle-guarded) and validates each selection
  with per-node issues (missing, unknown, incompatible base architecture, or
  invalid strength)
- **Hosted HuggingFace LoRA** - a flux-family Hub-hosted LoRA at full weight now
  dispatches through HuggingFace adapter-by-model-id via the official
  `@huggingface/inference` client, which resolves the live provider mapping
  (fal-ai / replicate / wavespeed) and per-provider payload. Combinations
  outside that verified contract decline with the specific unmet condition
  instead of a blanket prompt-only message

### Changed
- **Carbon Pro design conformance** - the app now fully matches the Carbon Pro
  design language:
  - Removed the runtime Google Fonts CDN (IBM Plex is bundled locally, so the
    load was dead weight) and tightened the CSP `style-src`/`font-src` to
    `'self'`, restoring the zero-CDN, offline-first guarantee
  - Aligned the right-rail History dock header with its Gallery and Boards
    siblings (faceplate-stripe strip + chrome mono label) so the three docks
    read as one unit

### Fixed
- The chrome **Generate** call-to-action label is now legible in the light
  theme: it was pinned to a token the light theme remaps to near-white,
  rendering the engraving at ~1.03:1 on the theme-independent metal cap. It is
  now pinned dark in both themes
- Error surfaces lead with friendly copy and tuck the raw exception behind a
  collapsed "Technical details" disclosure (the generic ErrorBoundary and the
  run-readiness PreflightFooter), instead of showing a raw JS exception string
  as the headline
- Removed a stale, hardcoded `<html class="dark">` that never tracked theme
  changes; `data-theme` is now the single source of truth for theming
- Hosted still-image routes now refuse a LoRA-bearing job that fails the hosted
  contract outright, instead of silently dropping the adapter and generating a
  prompt-only image

## [3.1.1] - 2026-06-27

Security hardening patch on top of 3.1.0, from an independent review of the
release. Additive and behavior-preserving for normal use.

### Security
- The allow-list for opening, revealing, and exporting files is now scoped to the
  standard user content directories (Desktop, Documents, Downloads, Pictures,
  Videos) instead of the entire home folder. Including `home` had widened
  acceptance to the whole user profile (AppData, dotfiles, Startup), letting a
  renderer-supplied path reach sensitive locations through the OS shell
- `app:open-path` now refuses to launch executable and script file types, so the
  in-app "Open" action can never run a program even from an allowed directory

### Fixed
- External-backend mode (`VISION_STUDIO_BACKEND_EXTERNAL`) now logs a clear
  startup warning when no shared `VISION_STUDIO_BACKEND_AUTH_TOKEN` is set:
  previously the app and a manually-started backend generated mismatched tokens,
  so authenticated requests failed with HTTP 403 and the backend appeared
  disconnected. The shared-token requirement is now documented in the
  architecture reference

## [3.1.0] - 2026-06-20

Hardening + feature-consolidation release on top of the public 3.0.0. Folds the
M6-M9 work into a coherent, documented, shippable build. Additive only - no known
breaking changes.

### Added
- **Provider Routing Fabric (M6)** - local-first generation plus optional OpenRouter BYOK; per-account routing of prompt tools and still images, hosted image/video/ControlNet/inpaint providers, and over-budget fallback
- **AI Director + RAG Context (M7)** - retrieval-augmented prompt assistance grounded in project context
- **ComfyUI Interop Deepening (M8)** - import and run ComfyUI API-format graphs in the workbench
- **Accelerator + Inference Enhancement (M9)** - per-optimization Performance panel (SDPA, channels-last, torch.compile, quantization, attention slicing) tuned to your GPU, with an honest applied/skipped/fell-back readout
- **TensorRT engine path (M10)** - opt-in `torch_tensorrt` engine build/cache, auto-off until hardware-verified (see `docs/TENSORRT_VERIFICATION.md`)
- `THIRD-PARTY-NOTICES.md` and a license-compatibility scan

### Changed
- Attention slicing is now derived from VRAM headroom instead of always-on, removing a per-generation slowdown when the model fits with room to spare
- Documentation refreshed across the user guide, build docs, and README for the M6-M9 surface

### Fixed
- Acceleration optimizations are best-effort and never fail a generation; failures fall back to eager and are surfaced honestly in the Performance panel
- Local (non-ComfyUI) image generation crashed on its first denoising step on Python 3.12 - the progress callback captured the event loop from a worker thread; it now schedules onto the main loop thread-safely
- ControlNet/LoRA load failures no longer masquerade as success and emit placeholder images as a 200 OK; a real failure now surfaces an error
- Changing Performance-panel acceleration settings is honored on a re-load of an already-cached model instead of silently reusing the first load's settings
- The local backend now fails closed when no auth token is configured (a bare `python main.py` gets a generated token) instead of leaving non-exempt routes unauthenticated
- Imported ComfyUI graphs are bounded by node count and numeric input ranges to prevent resource exhaustion on the connected server
- The over-budget fallback dialog now traps focus so keyboard and screen-reader users can reach its actions; the AI Director provenance no longer goes stale while the Prompt Studio panel stays mounted

## [3.0.0] - 2026-05-30

First public release. Vision Studio-X is now open source under the MIT license,
with the full source available at https://github.com/Git-Rocky-Stack/vision-studio.
No application code changed at 3.0.0 - the release commit touched only packaging
and metadata - so what became public here is the codebase as it stood at 2.5.0.
Every entry below this one is pre-public development history, kept for lineage.

### Added
- Public, MIT-licensed source release of the full application (Electron 33 + React 19 + Python FastAPI/PyTorch)

### Changed
- Renamed project to Vision Studio-X
- Pointed repository, homepage, and installer metadata at the public GitHub repository

## [2.5.0] - 2026-04-23

### Added
- Canvas-native control layers with reusable inspector, rail, mask editing, and generation/timeline payload resolution
- Script-to-storyboard import pipeline with parsed drafts, review flow, merged Elements, and scene-linked continuity metadata
- Storyboard-to-timeline derivation that creates or reuses project sequences, derives one clip per approved scene, and preserves beat markers and reference context

### Changed
- Timeline side columns can now be collapsed to reveal the full strip, and timeline action button typography now matches the rest of the shell
- ControlNet panel icon styling now uses the same neutral chrome treatment as the rest of the app

## [2.4.0] - 2026-04-23

### Added
- Real timeline playback preview driven by the shared sequence composition resolver
- Silent local MP4 export pipeline with backend encoding and progress tracking
- Timeline export dialog with active-range summary, success/failure state, and open/reveal actions
- First-class video review and edit round-trip improvements across timeline, viewer, canvas, and clip inspector

### Changed
- Timeline editing now behaves like a real clip workflow with playback, range-aware transport, and export entry points in the shell
- Exported files can now be opened or revealed directly even when saved outside managed output roots

## [2.3.0] - 2026-04-21

### Added
- **Enhanced Timeline** with three modes: Storyboard, Animation, and Canvas
  - Storyboard mode: Scene playback and transitions
  - Animation mode: Frame filmstrip and keyframe diamonds
  - Canvas mode: Keyframe markers and integration tests
  - Onion skin overlay compositor
- **Refinement Pipeline** with visual builder
  - 6 built-in pipeline presets (`src/store/slices/pipelineSlice.ts`)
  - Visual PipelineBuilder with node palette, configuration panel, and preview
  - Refine context menu for quick access
  - Pipelines sub-mode in Workflows tab
- **Pipeline Types & Store**: Complete types system and Zustand slice with 8 actions
- **Main Process Services**: Enhanced guide schema and service architecture

### Fixed
- Replaced non-existent Pipeline icon with Workflow icon from lucide-react
- Wired EditPropertiesPanel TODO for pipeline configuration

### Changed
- Complete dockview layout migration with 6 consolidated tabs
- 26 style presets in 7 collapsible categories (was 9 flat presets)

## [2.2.0] - Previous Release

### Added
- Initial dockview layout foundation
- Three-panel layout architecture
