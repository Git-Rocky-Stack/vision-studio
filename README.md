# Vision Studio

[![PR Gate](https://github.com/Git-Rocky-Stack/vision-studio/actions/workflows/pr-gate.yml/badge.svg)](https://github.com/Git-Rocky-Stack/vision-studio/actions/workflows/pr-gate.yml)
[![Release macOS + Linux](https://github.com/Git-Rocky-Stack/vision-studio/actions/workflows/release-mac-linux.yml/badge.svg)](https://github.com/Git-Rocky-Stack/vision-studio/actions/workflows/release-mac-linux.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Security Policy](https://img.shields.io/badge/security-policy-brightgreen.svg)](SECURITY.md)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20(Apple%20Silicon)%20%7C%20Linux-lightgrey.svg)](#system-requirements)

A professional AI-powered desktop application for image and video generation, free and open source under the [MIT license](LICENSE). No cloud required - generation runs locally on your own GPU by default, and the hosted OpenRouter and Hugging Face routes are opt-in, with your own key. No subscription.

> **Current release: v4.0.6** - see [What's New](#whats-new) and the [release notes](docs/release-notes/v4.0.6.md); features below marked *(4.0.1)* arrived with that version. Download at **[vision-studio-x.com/download](https://vision-studio-x.com/download)**.

## What's New

### New in 4.0.6

- **The update check no longer identifies your copy** - on Windows and Linux, it sent a random number that stayed the same for each copy of the app. Every copy now sends the same zeros

### New in 4.0.5

- **ComfyUI works** - images, FLUX, video and your own graphs run on your ComfyUI server. It refused every job before, and the built-in engine ran them instead
- **Your own model files run** - checkpoints and LoRAs from a linked folder or from Discover are recognized by what is in the file
- **SD 1.5 LoRAs on NVIDIA cards** - every run with one failed before
- **Edits are kept** - AI tools and Crop include canvas work you have not saved, and never overwrite newer changes
- **Cancel you can trust** - it says when a job could not be stopped, and keeps a picture that had already finished
- **Timeline** - audio fades are heard, and a clip of an imported file is as long as the file
- **Settings stay** - Performance and Batch settings are kept, and number fields take what you type

### New in 4.0.4

- **Retry a failed download** - after accepting a model's license, no restart is needed, and a cancelled download can be started again
- **Reasons for skipped optimizations** - **Settings > Performance** says why each one was skipped, and shows when FLUX ran one layer at a time

### New in 4.0.3

- **FLUX in under a minute on 8 GB cards** - a FLUX.1 [schnell] picture took 26 minutes before. It needs an RTX 30-series card or newer and about 44 GB of free system memory (see [GPU Support](#gpu-support))
- **Quantization On compresses models** - the setting turned compression off before
- **A busy backend is not called stopped** - loading a large model could block new generations for up to 30 seconds

### New in 4.0.2

- **No accounts for models** - every model in the setup screen downloads without a Hugging Face account, Stable Diffusion 3.5 and FLUX.1 [schnell] included
- **Installed models work offline** - a render no longer needs the internet
- **Stable Video Diffusion on 8 GB cards** - every run failed there before
- **Prompt weights** - `(word:1.3)`, `(word)` and `[word]` now work on the built-in engine, in the prompt and the negative prompt
- **CLIP Skip** - works for SD 1.5 models
- **Timeline runs use every setting** - LoRAs, acceleration, denoising strength and the Start Frame were left out
- **The app always starts** - a settings file it cannot read no longer stops it, and a locked keychain changes nothing
- **Start Frame takes an ordinary image** - PNG, JPEG or WebP, up to 24 MB
- **Exact video sizes** - exports are no longer rounded to a multiple of 16

### New in 4.0.1

- **Editable workflows** - select a node to change its prompt, seed, steps, CFG, size, sampler, scheduler, denoise or checkpoint. Links are typed, so one that does not fit is refused, and your workflows are still there after a restart
- **Every pipeline step runs** - denoise, sharpen, color correct, blur, and crop and resize now work alongside upscale, face restore, background removal and style transfer
- **Wipe and Zoom transitions** - in the timeline preview and in the MP4 export
- **Long jobs finish** - timeline clips, workflows, canvas AI edits and exports that ran past about 40 seconds could be reported as lost while still running
- **Hugging Face search works again** - every search in the Model Foundry failed with an error
- **Crop at any angle the slider offers** - half-degree rotations no longer fail, and turned edges are smooth
- **Words, not icons** - every control says what it does
- **Troubleshooting inside the app** - under **Settings > User Guide**, with new sections on styles, text, filters, crop and layers
- **Tighter security** - network shares are refused before they are touched, the local backend answers only loopback host names, and a new output folder must come from the folder picker

### New in 3.5.0

- **Code-signed Windows installer**, with signed in-app updates from here on
- **Clone Stamp, Heal, Shape and Pen** on the canvas, with non-destructive retouching
- **RTX 50-series support** - PyTorch 2.14 on CUDA 13.2, for RTX 20 / GTX 16 cards and newer
- **Jobs that survive a restart** - generation jobs outlive a backend restart, and a crashed backend restarts itself

Full details: [4.0.6 notes](docs/release-notes/v4.0.6.md), [4.0.5 notes](docs/release-notes/v4.0.5.md), [4.0.4 notes](docs/release-notes/v4.0.4.md), [4.0.3 notes](docs/release-notes/v4.0.3.md), [4.0.2 notes](docs/release-notes/v4.0.2.md), [4.0.1 notes](docs/release-notes/v4.0.1.md), [3.5.0 notes](docs/release-notes/v3.5.0.md) and the [changelog](CHANGELOG.md).

## Screenshots

![The Vision Studio workbench: prompt, style and model controls on the left, the canvas and timeline in the centre, and the gallery, boards and iteration history docked on the right](docs/images/hero.png)

<table>
<tr>
<td width="50%">

![The Model Foundry, showing the detected GPU, the model library with its installed count and remaining download size, and a Hugging Face / CivitAI search tab](docs/images/foundry.png)

**Model Foundry** - search Hugging Face and CivitAI, then acquire straight into your local library. Per-result tier, security badges and license, with pickle hits gated behind explicit consent and `trust_remote_code` hits refused outright.

</td>
<td width="50%">

![The Workflows screen: the workflow library on the left, a node graph with typed CLIP, conditioning, latent and VAE links in the centre, and the selected Sampler node's editable values below it](docs/images/workflows.png)

**Editable workflows** *(4.0.1)* - select a node to change its values, wire typed links, then run the graph on the built-in engine or on your own ComfyUI server. Import and export ComfyUI API-format graphs.

</td>
</tr>
<tr>
<td width="50%">

![The AI and Models settings pane, showing hardware detection and Local / OpenRouter / HuggingFace routing selectors for prompt enhancement, still images and video](docs/images/routing.png)

**Provider routing (BYOK)** - run fully local, or bring your own OpenRouter / Hugging Face key and route prompt tools, still images and video independently. Keys stay in the main process, encrypted with OS secure storage.

</td>
<td width="50%">

![The Story panel, with a storyboard scene list, project board references, continuity elements, and the boards dock](docs/images/story.png)

**Storyboard and timeline** - scenes, board references and project-wide continuity elements, onion skin across neighbouring scenes, and a timeline that exports MP4.

</td>
</tr>
</table>

<details>
<summary>Two more - the Canvas layer editor and the Performance panel</summary>

![The Canvas panel: the full editing tool strip on the left, an empty editing surface awaiting an image, the Adjust / Filters / Crop / Text / AI Tools / Control / Region inspector below it, and the layer list on the right](docs/images/canvas.png)

![The Performance settings pane, with tri-state Auto / On / Off controls for compile, quantization, SDPA, channels-last, attention slicing and TensorRT](docs/images/performance.png)

**Per-optimization acceleration** - Auto lets the engine pick the fastest safe path for your hardware; On and Off override a single optimization. The panel reports what was applied, skipped, or fell back. This capture is from a development setup without the TensorRT package, so TensorRT reads as unavailable. Released builds bundle it on Windows and Linux, where it stays off until a model family passes its correctness sweep.

</details>

> Captured from 4.0.3 running on a fresh profile, by
> [`scripts/capture-screenshots.mjs`](scripts/capture-screenshots.mjs) - no
> mock-ups and no seeded fixture data, which is why several panels show genuine
> empty states, no models are installed yet, and the hardware readout is a real
> 8 GB laptop GPU.
> Re-run it after a UI change to keep them true.

## Features

- **Image Generation** - FLUX.1 [dev] and [schnell], Stable Diffusion 3.5 Large and Medium, Stable Diffusion XL, SD 1.5 (FLUX.1 [dev] is a manual Foundry download - see [Quick Start](#option-1-download-pre-built-app-easiest))
- **Video Generation** - LTX Video and AnimateDiff from a prompt, Stable Video Diffusion from a still image; clips are written as MP4, each up to the model's frame limit (25 frames for Stable Video Diffusion, 32 for AnimateDiff, 257 for LTX Video; LTX Video is a manual Foundry download)
- **Guided Edit Tools** - background removal, AI upscale, face enhancement, generative fill, object removal, AI expand, background replace, and style transfer
- **ControlNet and Reference Images** - canny, depth, pose, scribble and normal guides as canvas layers (SD 1.5, SDXL, FLUX.1 [dev], SD 3.5 Large); two or more reference layers condition a render through IP-Adapter (SD 1.5, SDXL, FLUX.1 [dev])
- **Layer Editor** - a Konva canvas with real text layers (font, color, shadow, stroke, blend), click-to-select and drag/transform, kept in sync with the tool strip, layer list, and properties panel
- **Retouching and Vector Tools** - Clone Stamp (Alt+click a source, aligned sampling) and a Poisson-blended Heal brush with automatic spot healing, both undoable stroke by stroke; Shape (rectangle, ellipse, line, arrow) and Pen (straight or smooth, open or closed paths) as styleable, transformable layers; brush size on [ and ]
- **Storyboard and Timeline** - lay a project out as scenes, with onion skin ghosting the neighbouring scenes (adjustable count, opacity, and direction); cut clips on video and audio tracks and export an MP4 with cut, fade, dissolve, wipe *(4.0.1)* or zoom *(4.0.1)* transitions and AAC audio
- **Iteration Tree** - every render is a node; fork one to reload its prompt, model, sampler, steps, CFG and seed into the generator (re-roll draws a new seed), and record the new run as its child, with a settings diff against the parent
- **Prompt Tagging** - assets are tagged deterministically from the prompt you actually wrote (style, subject, colour, mood), on generation or on demand
- **LoRA, End to End** - install LoRAs through the Model Foundry, then stack them with per-LoRA weights in generation and in the workflow graph's `LoraLoader` node. Hosted routing is deliberately narrower than local: HuggingFace serves one FLUX LoRA per generation at weight 1.0, and OpenRouter has no LoRA contract at all - the app tells you which, rather than silently dropping the LoRA
- **Model Foundry** - search Hugging Face and CivitAI, then acquire straight into your local library: per-result tier, security badges, license, and live download status, with pickle hits gated behind an explicit consent step and `trust_remote_code` hits refused, since the app never runs repository code
- **Workflow Graph** - import ComfyUI API-format graphs, edit node values and typed links *(4.0.1)*, and run them on the built-in engine; a graph with a single KSampler becomes a normal generation with its prompt, model, steps, CFG, seed and LoRAs
- **Pipelines** - chain post-processing steps and run them on an image from its right-click menu on the canvas: upscale, face restore, background removal and style transfer, plus color correct, denoise, sharpen, blur, and crop and resize *(4.0.1)*
- **Provider Routing** - every route starts on Local; bring your own OpenRouter or Hugging Face key (BYOK) to route prompt tools and still images, or video through Hugging Face, per account. A job too large for your GPU asks before it switches route
- **AI Director** - retrieval-augmented context drawn from your own prompt history and assets, sent with prompt tools routed to OpenRouter or Hugging Face
- **GPU Acceleration** - per-optimization Performance panel (SDPA, channels-last, torch.compile, attention slicing, int8/fp8 quantization, and TensorRT - bundled on Windows/Linux, enabled per model family once that family passes the TensorRT correctness sweep) tuned to your hardware
- **Batch Generation** - queue a list of prompts at once, one job per prompt, with one-click prompt variations
- **Project Templates** - eight starting points (YouTube thumbnail, TikTok/Reels, Instagram post, stories, cinematic wide, product showcase, AI portrait, and 4K wallpaper) that set the model, size, prompt scaffold, steps and CFG for a new project
- **Private by Default** - generation runs on your machine and every route starts on Local; no telemetry or analytics. The app goes online for model searches and downloads you start, an automatic update check (Windows and Linux; the macOS updater is off), and any cloud route you configure

## Quick Start (End Users)

### Option 1: Download Pre-built App (Easiest)

1. Download for your platform from **[vision-studio-x.com/download](https://vision-studio-x.com/download)** - Windows x64, macOS on Apple Silicon, or Linux x64
2. Run the installer. The AI backend (PyTorch, diffusers, CUDA/MPS) is bundled - there is nothing extra to install. The backend can take a few minutes to start, longest on first launch
3. Windows builds are code-signed from 3.5.0 on (publisher **Sharif Elsalaymeh**); if SmartScreen still shows "Windows protected your PC" with that publisher while the new signature builds reputation, or for an unsigned build before 3.5.0, click **More info -> Run anyway**. macOS builds are not yet notarized. On macOS 15 or later, try to open the app once, then choose **Open Anyway** under **System Settings > Privacy & Security**; on macOS 14, **right-click -> Open**. On Linux, `chmod +x` the AppImage
4. On first launch, install starter models (the full set is 34 models, about 162 GB; the app shows 150.7 GB because it counts in GiB) or skip them and download only the models you want through the in-app **Foundry** (up to 34 GB per model, consent-gated) - then start creating. They download from the Vision Studio server: no account or token needed
5. **FLUX.1 [dev] and LTX Video are not in the starter set.** Their licences do not allow Vision Studio to install them for you, so FLUX.1 [dev] (with its Fill, ControlNet Union and IP-Adapter companions) and LTX Video are manual downloads: search for them in **Foundry > Discover**, accept each licence on Hugging Face when the Foundry shows **Accept license**, and add your Hugging Face token at the top of the Foundry.

New to the app? The [User Guide](docs/USER_GUIDE.md) walks through install, first run, your first image and everything after it.

### Option 2: Build from Source

```bash
# Clone repository
git clone https://github.com/Git-Rocky-Stack/vision-studio.git
cd vision-studio

# Quick start (Windows)
quickstart.bat

# Or manual setup:
npm install
npm run dev
```

## Developer Setup

### Prerequisites

- **Node.js** `^22.22.2 || ^24.15.0 || >=26` ([Download](https://nodejs.org/)) -
  the `engines` range in `package.json`, set by the toolchain (jsdom 31,
  Vitest 5 and lint-staged 17 refuse anything older; Node 20 is end-of-life).
  Node 22 LTS is the recommended choice (`.nvmrc`); CI builds and tests on the
  `.nvmrc` version
- **Python** 3.12 (for backend development) - the version every backend
  workflow pins, and the one the hash-locked backend dependencies
  (`backend/requirements/*.txt`) are compiled for. The shipped torch build is
  2.14.1 (2.14.1+cu132 on Windows/Linux, with torch-tensorrt 2.14.0 and
  TensorRT 11.1)
- **NVIDIA driver R580 or newer** (optional, for GPU acceleration) - the
  bundled CUDA 13.2 runtime needs it; RTX 20-series / GTX 16-series (Turing)
  through RTX 50-series (Blackwell) are supported. GTX 10-series and older
  cards have no CUDA 13 kernels and run on the CPU. No separate CUDA toolkit
  is needed

### Setup Options

#### Option A: Bundled Backend (the distribution build)

Build the native backend and package the app:

```bash
# Install frontend dependencies
npm install

# Build the native backend bundle (heavy-by-design; ~30-60 min)
npm run build:backend

# Fetch the step-preview decoders, build the frontend, then package
node scripts/fetch-preview-decoders.cjs
npm run build
npm run package:win    # macOS/Linux are built in CI (PyInstaller can't cross-compile)
```

#### Option B: System Python (Development)

Use your system Python installation:

```bash
# Windows - one step: the pinned PyTorch, the hash-locked runtime (server and
# generation stack) and, with an NVIDIA GPU, TensorRT, using the release
# build's own install steps (needs Python 3.12)
setup-python.bat

# Linux (NVIDIA) - the same hash-locked wheels the release bundles
cd backend
python3.12 -m venv venv
source venv/bin/activate
pip install --require-hashes --no-deps --index-url https://download.pytorch.org/whl/cu132 -r requirements/torch-linux-cu132.txt
pip install --require-hashes --no-deps -r requirements/runtime-linux.txt
# Optional: the bundled TensorRT runtime (~4.6 GB installed on Linux)
pip install --require-hashes --no-deps --no-build-isolation --only-binary torch-tensorrt,tensorrt-cu13-libs,tensorrt-cu13-bindings,dllist --extra-index-url https://pypi.nvidia.com --extra-index-url https://download.pytorch.org/whl/cu132 -r requirements/tensorrt-linux-cu132.txt

# macOS (Apple Silicon) - PyPI's torch 2.14.1 wheel is the MPS build (no TensorRT)
cd backend
python3.12 -m venv venv
source venv/bin/activate
pip install --require-hashes --no-deps -r requirements/torch-macos-pypi.txt
pip install --require-hashes --no-deps -r requirements/runtime-macos.txt
cd ..
npm install
npm run dev
```

`npm run dev` starts the engine with `backend/venv`'s Python whenever that
venv exists, so the venv does not have to be activated in the shell that runs
it. To use a different interpreter, set `VISION_STUDIO_PYTHON` to its absolute
path (UNC paths are refused); the app has no Python-path setting. A backend
bundle built by `npm run build:backend` (in `backend/dist/` or
`resources/backend/`) takes precedence over both: while one exists,
`npm run dev` runs it and ignores `VISION_STUDIO_PYTHON`.

The runtime lock (the second `pip install`) is everything the release build
bundles besides torch: the server and the generation stack
(`BUNDLED_RUNTIME_PACKAGES` in [`build-backend.cjs`](build-backend.cjs)).
`backend/requirements.txt` holds only the server dependencies, as loose floors;
a backend installed from it alone starts but cannot generate. On Windows,
`setup-python.bat` runs
[`scripts/setup-dev-backend.cjs`](scripts/setup-dev-backend.cjs), which calls
those same `build-backend.cjs` steps and finishes with the import check the
release build runs.

#### Option C: External ComfyUI (Advanced)

Vision Studio can hand work to a ComfyUI server you already run:

1. Install [ComfyUI](https://github.com/comfyanonymous/ComfyUI) separately and start it
2. Start Vision Studio. The backend connects to `http://127.0.0.1:8188`, or to the
   address in the `COMFYUI_URL` environment variable (no `.env` file is read), at
   startup or before a later job
3. While connected, plain image jobs and Stable Video Diffusion image-to-video
   jobs run on ComfyUI; text-to-video jobs, other video models, jobs with LoRAs,
   and image jobs with ControlNet, reference, inpaint or other canvas layers stay
   on the built-in engine

The hand-off maps each model to a fixed checkpoint file name (for example
`flux1-dev.safetensors`) and each scheduler to the matching ComfyUI sampler; a
model or scheduler with no mapping, such as an imported checkpoint, and a job
ComfyUI cannot finish run on the built-in engine instead. An image-to-video job there runs ComfyUI's SVD-XT
workflow (14 frames), which does not receive the prompt or duration. (Up to 4.0.4
ComfyUI refused every job the app sent, so they all ran on the built-in engine.)
Keep ComfyUI closed while Vision Studio runs to keep every job
on the built-in engine.

## Bundling the Python Backend

Vision Studio is **heavy-by-design**: every package ships the native backend
(PyTorch + diffusers + CUDA/MPS). Packaging aborts if the bundle is missing -
there is no slim or "download on first run" variant. Model *weights* are the only
thing fetched later, through the consent-gated in-app Foundry.

```bash
npm run build:backend                     # PyInstaller bundle -> resources/ (only if backend/ changed)
node scripts/fetch-preview-decoders.cjs   # step-preview decoders -> resources/ (keeps files already there)
npm run build                             # frontend -> dist/
npm run package:win                       # nsis-web installer + portable zip
```

See [BUNDLING.md](BUNDLING.md) for how the bundle is produced and
[DEPLOYMENT.md](DEPLOYMENT.md) for cross-platform build + R2 delivery.

## Project Structure

```
vision-studio/
|-- electron/              # Electron main process
|   |-- main.ts           # App entry, backend launcher
|   |-- preload.ts        # IPC bridge
|   `-- ipc-handlers/     # API handlers
|
|-- backend/               # Python FastAPI server
|   |-- main.py           # FastAPI app
|   |-- main.spec         # PyInstaller config
|   |-- requirements.txt  # Python deps
|   `-- utils/            # Job manager, model manager
|
|-- shared/                # IPC contract (zod) shared by preload and handlers
|
|-- src/                   # React frontend
|   |-- components/       # UI components (20 categories)
|   |-- pages/            # Panel views
|   |-- features/         # Domain logic per area
|   |-- store/            # Zustand state (16 slices)
|   |-- utils/            # Shared helpers, incl. the guarded bridge accessor
|   `-- App.tsx           # Main app
|
|-- tests/                 # Vitest integration + repo gates, Playwright E2E
|   |-- e2e/              # Playwright specs (a11y, performance, visual)
|   |-- integration/      # API contracts, store persistence
|   `-- support/          # Test-only helpers (not shipped)
|
|-- build-backend.cjs      # Build script
|-- quickstart.bat         # Windows quick start
`-- package.json
```

## Tech Stack

### Frontend
- **Electron 45** - Desktop shell
- **React 19** - UI framework
- **TypeScript** - Type safety
- **Tailwind CSS v4** - Styling
- **Framer Motion** - Animations
- **Zustand** - State management

### Backend
- **FastAPI** - API framework
- **PyTorch 2.14** (CUDA 13.2 + TensorRT 11.1 on Windows/Linux, or Metal/MPS on Apple Silicon) - ML runtime
- **Diffusers** - HuggingFace pipelines
- **WebSocket** - Real-time progress

## System Requirements

### Minimum
- Windows 10 x64 / macOS 14 (Apple Silicon) / Ubuntu 22.04 x64
- 8 GB RAM
- 15 GB free disk space for the app (the Windows installer downloads a 4.1 GB package that unpacks to over 6 GB), plus room for the models you install
- Internet connection (first-run model downloads)

### Recommended
- Windows 11 / macOS 14 / Ubuntu 24.04
- NVIDIA GPU with 8GB+ VRAM, or Apple M-series (runs on Metal/MPS)
- 16 GB RAM
- 180 GB free disk space to install the full first-run model set (about 162 GB) without a "Space is tight" warning; a few models need far less

macOS builds are **Apple Silicon (arm64) only** - PyTorch dropped macOS x64
wheels at 2.3 - and need **macOS 14 or later**: the release
targets macOS 14, CI checks every bundled binary against it, and the NumPy,
SciPy and ONNX Runtime wheels are the ones built for macOS 14. Linux builds are made on Ubuntu 22.04 and need its glibc or newer.
On Apple Silicon the engine runs on Metal (MPS); on Windows/Linux
it runs on NVIDIA CUDA 13.2 (RTX 20-series / GTX 16-series and newer, NVIDIA
driver R580+), and falls back to CPU (slowly) when no supported GPU is present.

The Windows/Linux backend also bundles the TensorRT runtime, which adds about
2.4 GB (Windows) / 4.6 GB (Linux) to the installed app. TensorRT engines are
built only for model families that have passed the correctness sweep in
[docs/TENSORRT_VERIFICATION.md](docs/TENSORRT_VERIFICATION.md) on real hardware;
no family has yet, so the Performance panel shows TensorRT as unavailable with
that reason until one does.

### GPU Support
| GPU | VRAM | Performance |
|-----|------|-------------|
| RTX 5090 / 4090 | 32 / 24 GB | Best |
| RTX 4080 | 16 GB | Great |
| RTX 4070 | 12 GB | Good |
| RTX 3060 | 12 GB | Good |
| RTX 2060 / GTX 1660 (Turing, the oldest supported) | 6-12 GB | Fair |
| GTX 10-series and older (Pascal and earlier) | - | runs on CPU (no CUDA 13 kernels) |
| Apple M-series | unified | Metal/MPS |
| CPU Only | - | Slow |

FLUX is larger than most cards. On an RTX 30-series card or newer with 12 GB or
less it runs one layer at a time, which takes under a minute a FLUX.1 [schnell]
picture on an 8 GB card ([dev] uses more steps, so it takes longer). It needs about
44 GB of system memory free, so in practice a 64 GB PC. With
less memory, or on an RTX 20 or GTX 16 card, a picture can take many minutes, and
below about 34 GB free the app first warns that the model is over budget. SD 1.5 and SDXL do not need this.

## API

The Python backend serves a REST API on `http://127.0.0.1:8000`. Every request
except `/api/health`, `/api/handshake`, the API docs and files under `/outputs/`
must carry the `x-vision-studio-token` header. The desktop app generates that
token at launch and sends it only after `GET /api/handshake?nonce=<hex>` returns
the HMAC-SHA256 of the nonce keyed by the token, proving the listener is its own
backend. A backend started by hand (`python main.py`) uses
`VISION_STUDIO_BACKEND_AUTH_TOKEN` when it is set; otherwise it generates a
token it never logs, so set the variable yourself to call the API by hand.

```bash
# Generate image (returns a job_id)
POST /api/generate/image
x-vision-studio-token: <token>
{
  "prompt": "a beautiful landscape",
  "width": 1024,
  "height": 1024,
  "model": "flux-dev"
}

# Get job status (result.images holds /outputs/... paths when complete)
GET /api/jobs/{job_id}

# WebSocket for real-time updates (token in the upgrade request's header;
# a ?token= query parameter is refused)
ws://127.0.0.1:8000/ws
x-vision-studio-token: <token>
```

## Troubleshooting

The common cases are below; [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md)
covers the rest, including where the logs are.

### "Backend not found"
- The bundled backend can take several minutes to start, longest on first launch; give it time, restart the app, or start it from **Settings > AI & Models**
- From source: build the backend with `npm run build:backend`, or use system Python (`setup-python.bat` on Windows; on Linux and macOS, the steps under Developer Setup)

### "CUDA out of memory"
- Reduce image resolution
- Close other GPU apps
- Use smaller models (SD 1.5 instead of FLUX); the Foundry shows how each model fits your GPU
- The engine already retries a model load that runs out of memory, first with CPU offload and then with VAE tiling, before it gives up

### Slow generation
- Check GPU is detected in **Settings > AI & Models**
- Check the Performance panel's master switch is on (it is by default)
- Lower step count (from 25 to 20)
- FLUX on an RTX 30-series card or newer with 12 GB or less: free about 44 GB of system memory, and leave **Quantization** on **Auto** in **Settings > Performance**

### Models not downloading
- Check internet connection
- The starter models need no account. Gated models you find in Discover, such as FLUX.1 [dev], do: accept the license on Hugging Face (the Foundry's **Accept license** link opens it) and paste an access token into the Foundry header. It is saved encrypted and kept across launches, or kept until you quit where the OS offers no encryption (versions before 3.5.0 keep it only until you quit)
- Or download the files yourself and add their folder with **Add folder** in the Foundry's library roots (a folder on a network share must be mapped to a drive letter first; `\\server\share` paths are refused)

## Testing

```bash
# Unit + component + integration tests (Vitest)
npm test

# Watch mode
npm run test:watch

# Specific test layers
npm run test:unit          # Pure logic + store + Electron services
npm run test:component     # React component tests (jsdom)
npm run test:integration   # API contracts, store persistence, workflows

# TypeScript type-check
npm run typecheck

# E2E tests (the run builds the app first)
npm run test:e2e           # Playwright + Electron
npm run test:e2e:headed    # With visible browser window
npm run test:a11y          # Accessibility smoke tests only
npm run test:perf          # Performance budgets (in-page measurement)
npm run test:visual        # Visual regression (Windows and Linux baselines)

# Backend tests
cd backend && python -m pytest
```

> Run the backend suite with **pytest**, not `python -m unittest discover` - the
> latter silently skips the pytest-style suites (security sanitization, DB
> migrations). CI runs `python -m pytest` (the backend job in [`.github/workflows/pr-gate.yml`](.github/workflows/pr-gate.yml)).

Run each command to see that layer's current count - this README does not quote
numbers, because they change with nearly every pull request.

| Layer | Framework | Count it with | What it covers |
|-------|-----------|---------------|----------------|
| Unit + Component + Integration | Vitest 5.1 | `npx vitest run` | Pure logic, Zustand store, Electron services, React components, API/workflow contracts, plus repo gates: Carbon Pro tokens, palette discipline, UI glyphs, preload-bridge mount paths, Playwright port, CI type-check, archived-doc provenance, documentation links, shipped dependency overrides, pinned torch stack |
| E2E + Visual | Playwright 1.66 | `npx playwright test --list` | Electron end-to-end, accessibility (axe-core), performance budgets, and the visual-regression suite (per-platform baselines for Windows and Linux) |
| Backend | pytest | `cd backend && python -m pytest --collect-only -q` | FastAPI + foundry + services; import-safe collection on CI, real model runs are local |
| Backend benchmarks (opt-in) | pytest-benchmark | `cd backend && python -m pytest tests/benchmarks -o addopts="" --benchmark-only --collect-only -q` | Excluded from the default run by `backend/pytest.ini`; needs the GPU/model stack |

## Documentation

### Getting help

| Doc | What it covers |
|-----|----------------|
| [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) | Install, first-run model setup, the Foundry, your first image, hosted routes with your own key, every workspace, shortcuts, and what goes online |
| [`docs/KEYBOARD_SHORTCUTS.md`](docs/KEYBOARD_SHORTCUTS.md) | Every keyboard shortcut, where it is active, and which keys packaged builds disable |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Backend offline, GPU not detected, out of memory, gated downloads, disk space, key verification, export errors, ComfyUI, unsigned-installer warnings, logs |
| [`docs/UAT_CHECKLIST.md`](docs/UAT_CHECKLIST.md) | The release-candidate acceptance matrix, per platform |

The app also has a built-in guide under **Settings > User Guide**.

### Technical documentation

Full technical documentation lives in [`docs/`](docs/). Start with the index:

| Doc | What it covers |
|-----|----------------|
| [`docs/INDEX.md`](docs/INDEX.md) | Documentation entry point - read this first |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Process model, source layout, data flows, persistence, security, build, release |
| [`docs/API_ENDPOINTS.md`](docs/API_ENDPOINTS.md) | Electron IPC + backend REST + WebSocket + OpenRouter - every channel and endpoint |
| [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) | SQLite schema, ER diagram, migration runner, how to add a migration |
| [`docs/api/openapi.json`](docs/api/openapi.json) | Machine-readable OpenAPI 3.0 spec (paste into Swagger UI / Redoc) |
| [`docs/diagrams/diagrams.md`](docs/diagrams/diagrams.md) | Standalone Mermaid diagram library for slides and presentations |

Build & release: [`BUNDLING.md`](BUNDLING.md), [`WINDOWS_BUILD.md`](WINDOWS_BUILD.md), [`DEPLOYMENT.md`](DEPLOYMENT.md)

The running backend also serves a live, fully introspectable spec at:

- **Swagger UI** - `http://127.0.0.1:8000/api/docs`
- **ReDoc** - `http://127.0.0.1:8000/api/redoc`
- **Raw JSON** - `http://127.0.0.1:8000/api/openapi.json`

## Contributing

Contributions welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow
and coding standards, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for what is
expected of everyone taking part.

```bash
# Fork and clone
git clone https://github.com/Git-Rocky-Stack/vision-studio.git

# Create branch
git checkout -b feature/amazing-feature

# Commit and push
git commit -m "Add amazing feature"
git push origin feature/amazing-feature

# Open Pull Request
```

## Security

Vision Studio runs models on your own hardware and downloads weights from
third-party hosts, so its security surface is unusual for a desktop app.
[SECURITY.md](SECURITY.md) sets out what counts as a vulnerability, what is
explicitly out of scope (unnotarized macOS and pre-3.5.0 unsigned Windows installers are a known, documented state), and
how to report one privately.

**Do not open a public issue for a vulnerability.** Email
[security@vision-studio-x.com](mailto:security@vision-studio-x.com) or open a
[private advisory](https://github.com/Git-Rocky-Stack/vision-studio/security/advisories/new).

## License

MIT License - see [LICENSE](LICENSE). Vision Studio bundles third-party runtime
dependencies and provisions AI models under their own terms; every one is listed
in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md), which ships inside each
installer alongside the MIT text.

## Acknowledgments

- [Black Forest Labs](https://blackforestlabs.ai/) - FLUX models
- [Stability AI](https://stability.ai/) - Stable Diffusion
- [Lightricks](https://www.lightricks.com/) - LTX Video
- [ComfyUI](https://github.com/comfyanonymous/ComfyUI) - Node system

---

**Star this repo if you find it useful!**

Built for creators who want AI on their own hardware.
