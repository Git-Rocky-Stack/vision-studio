# Vision Studio User Guide

How to install Vision Studio, get your models in place, make your first image,
and find your way around every workspace. For problems, see
[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md). The app carries a shorter guide of
its own under **Settings > User Guide**.

Vision Studio runs on your own computer. Generation uses your GPU (NVIDIA CUDA on
Windows and Linux, Metal on Apple Silicon), or the CPU, slowly, when there is no
GPU. Nothing is sent to a cloud service unless you add your own OpenRouter or
Hugging Face key and choose to route work there. There is no subscription and no
account to create.

## Contents

- [1. Install](#1-install)
- [2. First run: the model library](#2-first-run-the-model-library)
- [3. The Foundry: finding and managing models](#3-the-foundry-finding-and-managing-models)
- [4. Your first image](#4-your-first-image)
- [5. Hosted routes with your own key](#5-hosted-routes-with-your-own-key)
- [6. The workspaces](#6-the-workspaces)
- [7. Settings](#7-settings)
- [8. Keyboard shortcuts](#8-keyboard-shortcuts)
- [9. Privacy: what goes online](#9-privacy-what-goes-online)

## 1. Install

Download the build for your platform from
[vision-studio-x.com/download](https://vision-studio-x.com/download).

| Platform | Download | Requirements |
|----------|----------|--------------|
| Windows | `Vision-Studio-<version>-Setup.exe`, a small web installer (about 1 MB) that downloads the app package (several gigabytes) while it installs. A portable zip of the app needs no install | Windows 10 or 11, x64 |
| macOS | `Vision-Studio-<version>-arm64.dmg` (about 620 MB) | Apple Silicon (M-series) and macOS 14 or later; the installer refuses older systems. There is no Intel build |
| Linux | `Vision-Studio-<version>-x86_64.AppImage` (several gigabytes) | x64, Ubuntu 22.04 or a distribution with the same glibc or newer |

On Windows, installing or updating closes a running Vision Studio, and its
engine, first; an installer you run yourself asks before it does. Vision Studio
runs as a single instance: opening it again brings the window that is already
open to the front.

Plan for the disk space the models need as well as the app: the full first-run
model set is about 162 GB (see [section 2](#2-first-run-the-model-library)).
8 GB of RAM is the minimum; 16 GB and an NVIDIA GPU with 8 GB or more of VRAM, or
an Apple M-series chip, are recommended. NVIDIA cards must be Turing (RTX 20 /
GTX 16 series) or newer, RTX 50-series included, with driver 580 or newer;
older NVIDIA cards (GTX 10-series and earlier) run on the CPU, and the app says
so (see [Hardware](#hardware)).

### First-launch warnings

Your operating system may warn you the first time. This is expected and is not
a fault in the download.

- **Windows (SmartScreen).** Windows builds are code-signed from 3.5.0 on, with
  publisher **Sharif Elsalaymeh**. While that signature builds reputation,
  "Windows protected your PC" can still appear and names that publisher; for
  3.4.1 and earlier, which are unsigned, it says **Unknown publisher**. Click
  **More info**, then **Run anyway**. A 3.5.0 or later installer that shows
  **Unknown publisher** has been altered: do not run it. The installer then lets you choose the install
  folder and creates desktop and Start Menu shortcuts.
- **macOS (Gatekeeper).** macOS builds are not yet notarized. Open the `.dmg` and drag Vision Studio to
  Applications. On macOS 15 or later, try to open the app once, then go to
  **System Settings > Privacy & Security** and click **Open Anyway**. On
  macOS 14, right-click the app and choose **Open**.
- **Linux.** Make the AppImage executable, then run it:
  `chmod +x Vision-Studio-<version>-x86_64.AppImage`. If it does not start,
  see [Linux: the AppImage will not start](./TROUBLESHOOTING.md#linux-the-appimage-will-not-start).

### The first start is slow

The AI engine (PyTorch, diffusers and the CUDA or Metal runtime) ships inside the
app; there is nothing extra to install. It can take a few minutes to start,
longest on the first launch. While it starts, the status pill in the header
reads **Backend warming**; the Foundry header reads **Backend offline**. Give it time. If it still has not
started after several minutes, the app tells you so and offers the next steps -
see [Backend offline](./TROUBLESHOOTING.md#backend-offline).

## 2. First run: the model library

Once the engine is up, a **Welcome to Vision Studio** screen offers to install the
model library. It only appears while the library is incomplete, and only once the
engine has reported what is installed. It offers three choices:

- **Install core** - a smaller core subset of the set below. You can add the
  rest later from the Foundry (see [Coming back later](#coming-back-later)).
- **Install everything** - the whole set below. The screen counts 34 models: the
  AI Director's text embedder installs with the set but is not listed in the
  Model Library, so it is left out of every count, the header pill included.
  The set includes the OpenPose annotator, which is for non-commercial use only
  (see [Non-commercial: the OpenPose annotator](#non-commercial-the-openpose-annotator)).
- **Custom** - pick the models yourself. The list leaves out the AI Director's
  text embedder (about 90 MB), which installs with any Custom pick and is
  included in the size shown.

The screen also names the GPU the engine found. An NVIDIA card older than this
build supports reads **Unsupported GPU, runs on CPU** with the card's name.

### What the first-run set contains

The set is 35 entries (34 library models plus the AI Director's text embedder), about 162 GB in total. Every
file is checked against its recorded hash before use:

- **Image:** Stable Diffusion 1.5, Stable Diffusion XL (base and refiner),
  Stable Diffusion 3.5 Large and Medium, FLUX.1 [schnell], plus the SD 1.5 and
  SDXL VAEs.
- **Video:** Stable Video Diffusion (image to video) and AnimateDiff.
- **ControlNet:** canny, depth, normal, OpenPose and scribble for SD 1.5; canny,
  depth, OpenPose and Union for SDXL; canny and depth for SD 3.5 Large; plus the
  MiDaS depth, NormalBAE and OpenPose annotators (OpenPose is for non-commercial
  use only, see below).
- **IP-Adapter** for SD 1.5 and SDXL, with their image encoders.
- **Edit tools:** U2-Net (background removal), Real-ESRGAN x4plus and its anime
  variant (upscale), GFPGAN v1.4 with RetinaFace and ParseNet (face
  enhancement).
- **AI Director:** the all-MiniLM-L6-v2 text embedder its retrieval index uses
  (see [AI Director](#ai-director)).

Download sizes on the setup screen are in binary units, so the whole set on a
fresh install reads 150.7 GB - the same ~162 GB, counted in GiB.

### Non-commercial: the OpenPose annotator

The OpenPose annotator (about 510 MB) turns a photo into the pose skeleton the
OpenPose ControlNets follow. Its weights are under the Carnegie Mellon University
OpenPose license, which allows non-commercial use only; commercial use needs a
license from CMU
([license](https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE)).

- **Install everything** and **Install remaining** include it. Vision Studio
  downloads it from its upstream (lllyasviel/Annotators on Hugging Face, pinned
  and hash-checked) on your behalf; it is never bundled with the app or hosted
  by Vision Studio.
- **Install core** leaves it out. **Custom** lists it, unticked, under Extended
  with a **Non-commercial** tag.
- The setup screen, the Model Library card and the Custom list say it is for
  non-commercial use only and link the license. Once installed, its Foundry card
  carries a **Non-commercial** tag, and **Settings > About** lists it under
  **Non-commercial use only**.
- It is a pickle checkpoint, approved for you like the other curated pickle
  weights in the set.

Without it, a Pose guide layer says the annotator is missing and that it
installs with the full set or on its own from the Foundry.

### What is not included

Some models' licences do not let Vision Studio install them for you. They are
manual downloads through the Foundry (see
[Getting a model that is not in the set](#getting-a-model-that-is-not-in-the-set)):

- **FLUX.1 [dev]**, and the FLUX-only companions that depend on it: FLUX.1 Fill
  (inpainting), ControlNet Union for FLUX, and IP-Adapter for FLUX. These carry a
  non-commercial licence.
- **LTX Video** (text to video), also under a non-commercial licence.

Until you download them, features that need them stay disabled and say which
model is missing. The app's defaults can name FLUX.1 [dev]: when the Model
picker first loads and its selection is not installed, it moves to an installed
model, and any model whose weights are not on disk is marked **Not installed**.

### The buttons on the setup screen

- **Install core**, **Install everything** and **Custom** start the downloads
  you chose (see above).
- **Skip for now** closes the screen without downloading anything. You can come
  back to it from the Foundry at any time. Esc does the same.
- After you start, **Continue in background** closes the screen while downloads
  carry on; the header pill shows **Provisioning models** with the overall
  progress. Each feature
  unlocks the moment its model is ready, so you can keep working.
- **Pause all** and **Resume all** stop and restart every download. A paused
  download keeps its partial files and resumes where it stopped.
- **Retry failed (n)** restarts the downloads that failed.
- **Cancel setup** asks first, then stops the downloads and deletes their
  partial files. Installed models stay installed. To stop for a while and keep
  what has downloaded, use **Pause all** instead.

### The disk check

Before you start, the screen compares the free space on the drive that holds
your models with what is left to download:

- "Disk check: N GB free, enough for the remaining N GB": you are fine.
- "Space is tight": less than 10% headroom. You can still install.
- "Not enough disk space: N GB needed, only N GB free": free up space, then
  click **Re-check**, or install fewer models with **Install core** or
  **Custom**.

Every download also checks free space for itself, so a drive that fills up
part-way stops that download with an error rather than corrupting it.

### Where the models come from

The models in the set download from the Vision Studio server
(`models.vision-studio-x.com`). You need no account, no token and no sign-in, for
Stable Diffusion 3.5 and FLUX.1 [schnell] too. If the server cannot deliver a
file, the app tries the model's original publisher. An interrupted download
continues where it stopped, also after a restart. After installing, a model
renders without an internet connection.

The one exception is the
[OpenPose annotator](#non-commercial-the-openpose-annotator), which comes from
its publisher and needs no account either.

The Stability AI models install under the Stability AI Community License, which
is free for individuals and organizations under $1M annual revenue; the setup
screen links to it, and the full text of every model and dependency licence is
under **Settings > About**.

### Coming back later

The **Model Library** card at the top of the Foundry is the way back to the set:
it shows how many models are installed and how much is left, with **Install
remaining**, **Open setup screen**, **Pause** / **Resume**, and **Verify and
repair** (re-hashes the installed files against the manifest and re-downloads
any that are corrupt). **Install remaining** runs the same disk check as the
setup screen first: it is disabled with "Not enough disk space" and a
**Re-check** button when the drive cannot hold what is left, and warns when
space is tight. The card also states the OpenPose annotator's non-commercial
terms, with a link to the license.

## 3. The Foundry: finding and managing models

Open **Foundry** from the navigation bar. The header shows the GPU the
engine detected and the token fields (**Hugging Face token**, **CivitAI token**).
Below the Model Library card are three sections.

### Discover

Search Hugging Face or CivitAI (switch with the two buttons above the search
box), then **Acquire** a result to download it into your library. Each result
card shows:

- a **tier**: verified, compatible or experimental (hover it for the reason);
- downloads, likes, size and the licence;
- **security badges**: **Safetensors** (the safe format), **Pickle** and
  **Remote code** (both run code on your machine when the model loads), **Gated**
  (licence acceptance needed) and **NSFW**.

Acquiring a **Pickle** model opens a consent dialog first ("Pickle checkpoint -
security risk"). The download only starts if you choose **I understand,
continue**; your choice is recorded in the consent log. Only continue for
publishers you trust, and prefer a safetensors build when there is one. A
**Remote code** model has no Acquire button: Vision Studio never runs code from a
model's repository, so the card marks it **Unsupported** and says why. The
consent dialog only ever asks about pickle files; remote code cannot be allowed.

On CivitAI, **Show mature (NSFW) results** is off by default and resets every
launch.

### Library

- **Downloads** lists the jobs in progress, with pause, resume and cancel.
- **Installed models** lists what you have, with the same security badges. A
  model whose licence allows non-commercial use only (the OpenPose annotator,
  FLUX.1 [dev], LTX Video) also carries **Non-commercial**. A pickle checkpoint
  offers **Convert** (to safetensors). **Remove** deletes a model you
  downloaded; a model that comes from a library root has no Remove and leaves
  when you remove that root.
- **Library roots** lets you use model folders you already have: pick a layout
  (**Generic**, **ComfyUI** or **Automatic1111**), click **Add folder**, then
  **Scan now**. **Detect installs** looks for ComfyUI and Automatic1111 in their
  default locations and lists what it finds under **Detected installs**, each
  with an **Add** button. A network share cannot be a library root: map it to a
  drive letter first.
  Vision Studio reads each file's own tensors to tell what it was made for. SD 1.5,
  SDXL and FLUX.1 checkpoints, and LoRAs for those and for SD 3.5, can run; a FLUX file also needs
  FLUX.1 [schnell] installed, for its text encoders. Files for other models are listed
  but cannot run.

### Hardware

The detected GPU, VRAM total and free, system RAM, free disk, CUDA version and
compute capability, and a **Model Fit** list that checks each installed model
against that hardware. Fit is shown as a coloured light and a label: a model fits,
fits with offloading (slower), or is over budget for your GPU. **Refresh** reads
the hardware again.

If your NVIDIA card is older than this build supports (GTX 10-series and
earlier), the panel still names it, marks its compute capability
**(unsupported)**, and says why: the card is older than the build's CUDA
kernels support, so generation runs on the CPU.

### Getting a model that is not in the set

These come from their own publisher. Some are gated on Hugging Face, FLUX.1 [dev]
among them: you need a free Hugging Face account, an access token, and to accept
the model's licence.

1. For a gated model, create a token on huggingface.co (Settings > Access Tokens;
   read access is enough). Paste it into **Hugging Face token** at the top of the
   Foundry and click **Save**. "Saved" means it is stored encrypted and kept for
   the next launch; "Saved until you quit" means your system offers no
   encryption, so it is held in memory only.
2. **Foundry > Discover**, search Hugging Face (for example "FLUX.1-dev" or
   "LTX-Video").
3. **Acquire** the result. If it is gated, the card shows **Accept license**:
   accept it in your browser, then click **Retry**.
4. When it shows **Installed**, it appears in the Generate panel's Model picker.

FLUX.1 [dev] and FLUX.1 Fill use the text encoders and VAE that install with
FLUX.1 [schnell], so install that one too.

## 4. Your first image

1. Click **Generate** in the navigation bar. The settings dock has four modes
   along its top: **Full** (the full panel), **Quick** (a minimal
   still-image panel), **Batch** (many prompts at once) and **Studio** (Prompt
   Studio, for refining a prompt).
2. In **Full**, leave the **Workflow** switch on **Image**.
3. Type a prompt in the **Prompt** section. A negative prompt (what to avoid) is
   optional.
4. Under **Style and Model**, choose an installed model in the Model picker - for
   a first test, Stable Diffusion 1.5 is the fastest and lightest; SDXL and
   FLUX.1 [schnell] give better results and need more VRAM. On an RTX 30-series
   card or newer with 12 GB or less, FLUX needs about 44 GB of free system memory to
   run at a good speed. RTX 20 and GTX 16 cards run it slowly.
5. Under **Output**, choose an aspect ratio and a size: **Standard** (512 px on
   the long edge), **High** (768) or **Ultra** (1024). **Custom** takes any width
   and height from 256 to 2048.
6. Click **Generate Image** at the bottom. The button becomes a progress bar
   showing the step count, with **Cancel** to stop the run. A picture that was
   already finished when you pressed Cancel is kept.

Defaults, under **Advanced**: 25 sampling steps (1 to 50), CFG scale 7.5 (1 to
20), scheduler **Euler a**, and seed **-1** (a new random seed each run). Type a
fixed seed to make a run repeatable; **Random** fills in a new one. **CLIP Skip**
is for SD 1.5 models: 2 reads the prompt from the layer before the last, which
many SD 1.5 checkpoints ask for. SDXL always works that way, and other models
have no such setting. For video: duration 5 s at 24 fps, subject to the
[clip length limits](#video).

Before a local run the **Run Readiness** check at the bottom of the panel tells
you whether the model is installed and how it fits your GPU. If the run is
likely to run out of VRAM, the **over-budget dialog** opens instead of letting
it fail half-way - see [Over budget](#over-budget).

### Prompt weights

Marks in a prompt or negative prompt make a word count for more or less:

| You type | Weight |
| --- | --- |
| `(word:1.3)` | 1.3, or any number from 0.1 to 2.0 |
| `(word)` | 1.1 |
| `[word]` | 0.9 |

Marks can hold several words, and marks inside marks multiply: `((word))` is
1.21. A higher or lower number is taken as 2.0 or 0.1. For a bracket that is part
of the text, type `\(`, `\)`, `\[` or `\]`.

Weights work on the built-in engine, for still images and for AnimateDiff and
LTX Video, and through ComfyUI. OpenRouter and Hugging Face read the marks as
plain text. **Studio** highlights each weighted part as you type.

FLUX models react mostly to lower weights. To favour the apple there, type
`a red apple and a (green pear:0.3)` instead of raising the apple.

### Where results land

A finished image opens in the viewer in the centre of the window and is added to
**Assets**. Files are written to the output folder: by default `outputs` inside
the app's data folder, or the folder you choose under **Settings > General >
Default Output Location**. Images from a hosted route land in
`openrouter/<date>/` or `huggingface/<date>/` inside that folder and appear in
Assets with the rest.

### The centre views and the review dock

The tab bar above the Generate workspace switches the centre of the window:

- **Launchpad** is the starting point: buttons for a new generation, Quick,
  Batch and Storyboard, your recent renders, and your projects.
- **Stage** holds the timeline preview with the [Timeline](#timeline) under it.
- **Viewer** shows one output large, with its model and seed. **Send to Edit**
  opens it on Canvas (**Extract to Edit** for a video frame), **Add to Board**
  adds it to the open project as a scene, **Branch Variant** loads its settings
  back into Generate, and **Pin Compare** pins up to four outputs to compare
  Side by Side, with a Slider, as an Onion Skin or in a Grid.
- **Workflow** opens the [node graph](#workflows).

The review dock on the right keeps finished work in reach. On Generate it holds
**Gallery** (recent outputs; click one to open it in the Viewer), **Boards** (your
projects, scenes and reference counts) and **History**. Story and Workflows show
Gallery and Boards; Canvas shows Layers and Gallery. Drag a divider to resize a
dock and double-click it to reset. In a window narrower than 1280 px the dock
folds into a **Review** strip on the right edge: click it to open the dock, and
**Hide review** or Esc to close it.

### Iteration history

Every finished generation is recorded in **History**, linked to the run it came
from, with the settings that changed between the two. Select an iteration to:

- **Fork**: load its settings into Generate with the same seed. Your next run
  starts a new branch.
- **Re-roll**: load its settings with a random seed. Your next run stays on the
  same branch.
- **Compare**: pick two iterations to see them Side by Side, with a Slider or in
  a Grid. **Swap** trades sides; **Clear Compare** ends it.
- **Pin** it, or write a note on it.

With more than one branch, tabs switch between them and **Delete** removes the
current branch after asking. That removes history only: the files stay in Assets.
The 300 most recent iterations, plus the ones you pinned, are kept across a
restart. **Panel**, **Timeline** and **Overlay** choose how the history is drawn;
Overlay draws it over the canvas, which takes the place of the timeline preview
on the Stage while it is on, and over the [Story](#story) tab canvas.

### Style presets

**Style**, under **Style and Model**, holds 27 ready-made looks in seven groups:
Cinematic, Anime, Photography, Artistic, Illustration, Creative and Abstract. Open
a group and choose a style to add its wording to the end of your prompt; choose it
again to take the wording out. You can combine several.

The wording is ordinary prompt text, so you can edit it. Once you change it,
choosing the style again no longer finds it, and you delete it by hand.

**Add Style** saves your own: a **Name** and a **Prompt modifier**, the text it adds.
Two styles cannot share a name. Yours appear in a **Custom** group at the top and
are kept across a restart. **Remove**, next to a custom style, asks first; if the
style is applied, its wording leaves the prompt with it.
**Studio** offers built-in styles only.

### Video

Switch **Workflow** to **Video**. The Model picker then lists video models, and a
**Motion** section adds a **Start Frame** (the image to animate from) and the
duration and frame-rate controls.

- **Stable Video Diffusion** animates a still image: set a **Start Frame**, or
  attach a reference image under **Reference Inputs**, first (the panel warns
  until you do). A Start Frame is a PNG, JPEG or WebP image of up to 24 MB.
  On an 8 GB card choose **16:9**, which at **Ultra** is the 1024 x 576 the model
  was made for. A 1024 x 1024 clip only just fits there, and is several times
  slower when another program is using the GPU.
- **AnimateDiff** works from a prompt and ignores a Start Frame.
- **LTX Video** works from a prompt, once you have downloaded it, and also
  ignores a Start Frame.

AnimateDiff and LTX Video also read the negative prompt. A clip can be up to
1920 x 1080, wide or tall.

You can ask for 1 to 10 seconds at 12, 16, 24 or 30 fps, but each model has a
frame limit on the local engine, and a longer request is cut to it. The panel
warns you, with the length you will get, when that happens:

| Model | Frame limit | Longest clip at 24 fps | At 12 fps |
|-------|-------------|------------------------|-----------|
| Stable Video Diffusion | 25 | about 1 s | about 2 s |
| AnimateDiff | 32 | about 1.3 s | about 2.7 s |
| LTX Video | 257 | 10 s (the panel's maximum) | 10 s |

For a longer sequence, put several clips on the [Timeline](#timeline). Clips are
written as MP4.

### ControlNet, reference images and LoRA

- **ControlNet** guides (canny, depth, pose, scribble, normal) are layers on the
  **Canvas** tab's **Control** tab. They work with SD 1.5, SDXL, SD 3.5
  Large and, once downloaded, FLUX.1 [dev]. See [Control layers](#control-layers).
- **Reference images for a still** are also layers on the **Control** tab: choose
  **Add Reference Layer**, put the full path of an image file in **Source Path**,
  and draw a mask. One visible reference layer runs image-to-image over the whole
  frame, controlled by **Denoising strength** (0.05 to 1, default 0.75; lower stays
  closer to the source); two or more condition the render through IP-Adapter
  (SD 1.5, SDXL, and FLUX.1 [dev] once downloaded).
- **Reference Inputs** on the Generate panel (Current Run, the active scene, or
  the whole board) supply the source frame for Stable Video Diffusion when no
  Start Frame is set. They do not change a still-image run.
- **LoRA**: install LoRAs through the Foundry, then stack them in the LoRA mixer
  under **Control Layers** (or **Motion** for video), each with its own weight.

If a guide or reference needs a model you do not have, the warning above the
Generate button names it, with a **Manage in Foundry** link.

### Quick, Batch and Studio

- **Quick** is a minimal still-image panel for fast drafts: prompt, negative
  prompt, model and aspect ratio, on the active account's still-image route. Its
  Model picker moves to an installed model the same way.
- **Batch** gives each prompt its own card: **Add** adds a card,
  **Variations** adds one-click variations of a prompt, and import fills cards
  from a `.txt`, `.csv` or `.json` file of prompts, up to 500 in a batch. Cards can be duplicated,
  dragged to reorder, or all removed with **Clear**, and a seed strategy
  decides the seeds the batch uses. Each card becomes its own job with the
  shared model, size and settings. **Cancel Batch** stops the run; results can
  be previewed, then **Export all** or **Delete all**. There is no retry
  control.
- **Studio** (Prompt Studio) refines a prompt with **AI Enhance**,
  **Expand**, **Style Transfer** (adds a style's wording) and **Negatives**
  (suggests what to avoid). On the **Local** prompt provider, Enhance and Expand use built-in
  prompt heuristics on your machine; with an OpenRouter or Hugging Face prompt
  provider (section 5) they ask that model instead. Its template library
  applies a built-in or saved prompt template to the prompt (replace or merge);
  you can save the current prompt as your own template and delete the ones you
  saved.

### Templates

**Story > Templates** offers eight starting points (YouTube thumbnail,
TikTok/Reels, Instagram post, stories, cinematic wide, product showcase, AI
portrait, 4K wallpaper) that set the size, prompt scaffold, steps and CFG for a
new project. The templates name FLUX.1 [dev] as their model; if you have not
downloaded it, choose another model before generating.

## 5. Hosted routes with your own key

Everything above runs locally. If you want to, you can bring your own OpenRouter
or Hugging Face key and send some work to a hosted model instead - for example
to keep making stills on a machine without a capable GPU. You pay the provider
directly; Vision Studio adds no charge.

All of this lives in **Settings > AI & Models > User Accounts & BYOK**.

### Accounts

An account here is a local profile, not an online login. Each one has its own
keys and provider choices. Use **New Account** to add one, the **Active account**
picker to switch, and **Remove** to delete one with its stored keys. The active
account decides how the rest of the app routes work.

### OpenRouter

1. Paste your key into **OpenRouter API Key** and click **Save Key**. Keys are
   encrypted with your operating system's secure storage and never shown again;
   paste a new one to replace it, or **Clear** it.
2. Click **Verify**. On success, **Key Usage** shows the live **Credit
   Remaining**, **Total Usage**, **BYOK Usage**, and **Tier & Expiry**
   (**Refresh Usage** updates them).
3. Choose a **Prompt model** (text models that support JSON output) and a **Still
   image model** (models that output images). **Refresh** reloads either list.

### Hugging Face

1. Paste an access token into **HuggingFace Inference Token** and click **Save
   Token**. The status line reads **Token stored**.
2. Choose a **Still image model** (FLUX.1 schnell or SDXL 1.0), a **Video model**
   (LTX-Video) and a **Prompt model** (Qwen 2.5 7B Instruct by default, or Llama
   3.1 8B Instruct, which is gated: accept its licence on huggingface.co first).

The Hugging Face options in the provider pickers stay disabled until a token is
stored.

### Choosing what goes where

Three pickers decide, per account:

| Picker | Local | OpenRouter | HuggingFace |
|--------|-------|------------|-------------|
| **Prompt Enhancement Provider** | Built-in prompt heuristics, no key | The account's OpenRouter prompt model | The account's Hugging Face prompt model |
| **Still Image Provider** | The installed local models, with every canvas control | The account's hosted still-image model | The account's Hugging Face image model |
| **Motion / Video Provider** | The installed local video models | Not available - OpenRouter has no video | The account's Hugging Face video model |

### What stays local

A hosted still-image run sends the prompt, negative prompt, aspect ratio and
seed. Everything that depends on your canvas stays on the local engine:
ControlNet, inpainting, reference-image and other canvas-guided passes, the
Canvas AI tools, retakes, and timeline export. Hosted video is prompt-only.

**LoRA** is the one partial exception. On the Hugging Face still-image route,
exactly one FLUX LoRA hosted on the Hugging Face Hub can run, at weight 1.0.
Several LoRAs, other weights, LoRAs that exist only on your disk, and non-FLUX
LoRAs stay local, and OpenRouter takes no LoRA at all. The app tells you which
of these applies rather than dropping the LoRA silently.

A hosted still-image run does not need the local engine: with a verified key and
a model chosen, Generate, Quick, Batch and Workflow still-image runs keep working
while the backend is offline.

Hosted image and video generations on OpenRouter and Hugging Face are retried
only when they cannot have run: a rate limit (429), a busy server (503) that
says when to try again, or a connection that never reached the provider. A request that times out is never sent
again, so a slow hosted job is never charged to you twice.

### Over budget

Before a local run, Vision Studio estimates whether the model fits your GPU. If
it does not, **This run is over your GPU budget** opens with:

- **Route to OpenRouter** / **Route to HuggingFace** - for each hosted provider
  the active account has set up for this kind of job;
- **Run locally anyway** - accept the risk of running out of memory;
- **Cancel**.

If no hosted provider can take the job, the dialog says so. Under **Over-Budget
Policy** in the same settings section you can pick a **Fallback provider** and
tick **Auto-route over-budget local jobs to the fallback provider** to skip the
question.

### Two different Hugging Face tokens

- The **Foundry's Hugging Face token** is for downloading models (including
  gated ones) to your machine. It is shared by every account.
- The **account's HuggingFace Inference Token** is for running models on Hugging
  Face's servers. It belongs to one account.

You can use the same Hugging Face token for both, but you have to save it in
both places.

## 6. The workspaces

The navigation bar at the top of the window holds eight tabs: **Generate**, **Canvas**,
**Story**, **Workflows**, then **Assets**, **Collections**, **Foundry** and
**Settings**. Arrow keys move between them when the bar has focus.

### Canvas

The finishing surface for an image: layers, masks and AI passes. The canvas
works on the current image. To bring one in, open it in the viewer - a result
you just generated, or any image from **Assets** with **Open** - and
click **Send to Edit**. For a video, **Extract to Edit** takes the current frame.

- **Tool strip** (left): Move (V), Scale (T), Crop (C), Rotate (R); Brush (B),
  Eraser (E), Clone Stamp (S), Heal (J); Text (X), Shape (U), Pen (P); Hand
  (H), Zoom (Z), Eyedropper (I). Hover a tool to see its key. The keys work
  whenever the Canvas tab is open and you are not typing in a field.
- **Tool options** (under the tool strip): the settings for the active tool.
  Brush has size and colour, Eraser has size; Clone Stamp and Heal have size,
  hardness, opacity and the sampling source; Shape and Pen have outline colour
  and width, fill, and the shape kind or Smooth curves. [ and ] step the brush
  size for Brush, Eraser, Clone Stamp and Heal. Brush and Eraser offer **Clear
  strokes**; Clone Stamp and Heal offer **Clear source** (forget the Alt+click
  source) and **Clear retouching**; while you draw a Pen path, **Finish path**,
  **Close shape** and **Cancel** do what Enter, clicking the first point and Esc
  do.
- **Clone Stamp**: Alt+click the image to set the source, then paint to copy
  it. The source moves with the brush, so later strokes keep the same offset
  until you Alt+click a new one.
- **Heal**: paint over a blemish, dust or a small object. Heal finds matching
  texture nearby and blends it into the colour and light around the stroke (a
  spot heal). Alt+click first to heal from a source you choose. Retouching
  changes the image's own pixels, under the adjustments, filters, text and
  shapes. Each stroke is one undo step, **Compare** shows the image without
  it, and **Clear retouching** removes all of it.
- **Shape**: choose Rectangle, Ellipse, Line or Arrow in Tool options and drag
  on the image. Shift makes a square or circle, or snaps a line to 45 degrees.
- **Pen**: click to place points. Click the first point to close the shape;
  double-click or press Enter to finish an open path. Backspace removes the
  last point, Esc cancels. Smooth curves rounds the corners.
- Each shape and path is its own layer in **Layers**, with an outline and an
  optional fill. Select one and Tool options restyle it; Move, Scale and Rotate
  transform it. Shapes, paths, text and brush strokes are part of the exported
  image.
- **Properties** tabs: **Adjust** (exposure, contrast, colour and detail
  sliders), [**Filters**](#filters), [**Crop**](#crop-rotate-and-flip) (needs an
  image saved in Assets), [**Text**](#text), **AI Tools**, **Control** (see [Control layers](#control-layers)) and **Region** (region locks and masks). On **Control** and **Region**
  the keys switch to the mask tools: V select, R rectangle, L lasso, B brush,
  E erase, I invert the mask.
- **Region Lock**: on the **Region** tab, draw a mask, give the region a prompt,
  pick its AI tool, and choose **Generate Region**. The pass runs on the local
  engine over the current image and repaints only the masked area (**Invert
  Mask** repaints everything outside it instead); the result is added to Assets
  and becomes the canvas image. Upscale has no region pass and is shown disabled
  with the reason - run it from **AI Tools** on the whole image.
- **AI Tools**: Background Removal (with an optional replacement background
  prompt), AI Upscale, Style Transfer (Van Gogh, Monet, Ukiyo-e, Comic,
  Watercolor, Pencil Sketch), Generative Fill, Face Enhancement, Object Removal
  and AI Expand. They run on the local engine, and **Cancel** stops one that is
  running. They work on the picture as the canvas shows it: changes you have not
  exported are saved to Assets first and become part of the result. If you open
  another image or change this one while a tool runs, the canvas keeps your work
  and the result waits in Assets.
- **Undo and redo**: Ctrl+Z / Cmd+Z undoes, Ctrl+Y / Cmd+Y or Ctrl+Shift+Z /
  Cmd+Shift+Z redoes. Undo restores your edit layers as they were - a removed
  layer comes back, a moved one returns to its place. The Undo and Redo buttons
  at the top of the Properties panel do the same, and the **History** button opens a
  list of your edit steps: click one to jump back to it (Esc closes the list).
  **Compare** shows the original image without your edits.
- **Export** (at the top of the Properties panel) saves
  the edited image, with its retouching, layers, shapes and text, as a new asset
  in the `edits` folder inside your output folder. It is unavailable while
  Compare is on.
- **Zoom and pan**: scroll to zoom; the Hand tool (H) drags the view and the
  Zoom tool (Z) zooms in on a click, out on Shift+click.

#### Text

Type under **Content**, set the look, and choose **Add Text**. The text lands in the
centre of the image as its own layer. The Text tool (X) opens this tab.

| Control | Range |
|---------|-------|
| **Font family** | 10 fonts: three IBM Plex faces and seven common system fonts |
| **Size** | 12 to 200 |
| **Weight** | Light, Regular, Medium, Semi-bold, Bold |
| **Style** and **Alignment** | Italic, Underline; Left, Center, Right |
| **Color** | A swatch, a recent colour, or a hex value |
| **Text shadow** (off at first) | X and Y offset -20 to 20, blur 0 to 30, colour |
| **Text stroke** (off at first) | Width 0 to 10, colour |
| **Letter Spacing**, **Line Height**, **Opacity** | -5 to 20, 0.8 to 3, 0 to 100% |

Select a text layer, on the canvas or in **Layers**, and every control changes that
layer. **Add Text** still adds another one. Move, Scale and Rotate place it, and
**Delete** asks first.

#### Filters

The **Filters** tab has 12 looks, shown on your own image, in six groups: Cinematic,
Vintage, B&W, Portrait, Landscape and Creative. Choose a look to apply it, and
choose it again to take it off.

- **Intensity** appears once a look is on. It starts at 100% and blends toward the
  unfiltered image as you lower it. With several looks on, it sets them all
  together.
- **Stack filters** is off at first, so a new look replaces the last one. Turn it on
  to combine looks; they apply in the order you chose them.
- Filters work on the image, after the **Adjust** settings. Text and shapes on top
  keep their own colours.

#### Crop, rotate and flip

- **Aspect ratio**: **Free** keeps the whole frame. **1:1**, **16:9**, **9:16**,
  **4:3** and **3:2** keep the largest area of that shape from the centre.
  **Custom** keeps a centred area of the width and height you type, in pixels, up to
  the size of the image. There is no frame to drag on the canvas; **Crop area**
  shows the size you will get, before any rotation.
- **Rotation** turns the image from -45 to 45 degrees in half-degree steps; positive
  values turn it clockwise. The frame grows to hold the turned image, and its new
  corners are transparent.
- **Flip** mirrors the image **Horizontal** (left to right), **Vertical** (top to
  bottom), or both.
- **Apply Crop** crops first, then turns and flips, and saves the result to Assets as
  a new image. The original file stays as it was. Rotation and Flip then go back to
  off; the aspect ratio stays.

Text, shapes, retouching, adjustments and filters you have not exported become part
of the cropped image: Apply Crop saves the picture as the canvas shows it to Assets
first. The canvas and its undo history then start again with the new image, so crop
first if you want to keep them editable.

#### Control layers

The **Control** tab adds layers that steer a local Generate run. They belong to a
scene, so select one in **Story** first.

| Layer | What it does | What it needs |
|-------|--------------|---------------|
| **ControlNet** | Follows the structure of a source image | A mask, a **Source Path** and a **Preprocessor** |
| **Reference** | Follows the look of a source image | A mask and a **Source Path** |
| **Inpaint Mask** | Repaints the masked area of the canvas image | A mask and a still image on the canvas |

- **Weight**, **Start Step** and **End Step** set how strongly, and for which part
  of the run, a layer steers the image. The steps are a percent of the run, from
  0 to 100: 0 to 50 steers only the first half. Start Step must be lower than End
  Step. An Inpaint Mask can have its own prompt. Only one Inpaint Mask can be
  visible at a time.
- **Hide** keeps a layer without using it. **Up**, **Down**, **Duplicate** and
  **Delete** manage the stack.
- The panel reads **Layer ready for generation**, or lists what is missing. If a
  model is missing, **Manage in Foundry** takes you to it.
- The preprocessors offered depend on the model: SD 1.5 and SDXL take canny,
  depth, normal, openpose and scribble; SD 3.5 Large takes canny and depth;
  FLUX.1 [dev] takes canny, depth and openpose. FLUX.1 [schnell] and SD 3.5
  Medium take none.
- Some combinations are refused before the run starts: ControlNet with an
  Inpaint Mask on FLUX and SD 3.5, and ControlNet with a Reference layer on
  SD 3.5.

### Story

**Story > Storyboard** lays a project out as scene cards: **Add Scene**, drag to
reorder, set the transition into the next scene, and attach scene and board
references, characters and elements. **Import Script** parses a pasted script
into a draft of scenes and elements for you to review before anything is added.
**Build Timeline** turns the approved
scenes into one clip each on a project sequence; **Timeline** on a scene card
sends that scene alone.

The canvas in the centre of the Story tab is the generation canvas. The Generate
tab's Stage shows it too while **Overlay** is on. + or = zooms in, - zooms out, 0 resets; scroll to zoom;
Shift+drag or the middle mouse button pans. Right-click the image (or, with the
canvas focused, press Shift+F10 or the Menu key) for a menu with Copy Image,
Save As, Send to Edit, Open in Explorer, and a **Refine** list that runs any of
your pipelines on the image.

**Story > Templates** holds the eight project templates (see
[Templates](#templates)); choose one to preview it, then **Use Template**. That
loads its settings into Generate and creates a project named after it.

### Timeline

The timeline on the Generate tab's **Stage** view edits a sequence of clips on
video and audio tracks.

- Transport: Space plays and pauses, also after you click a clip, a track
  header or the time ruler (a button you reached with Tab keeps Space, which
  presses it); Home and End jump to the start and end of the range; the arrow keys step 250 ms (Shift: 1 s); Alt+arrow nudges the
  selected clip by one frame.
- Editing the selected clip: S splits it at the playhead, Ctrl+D / Cmd+D
  duplicates it, Delete or Backspace removes it (after a confirmation; the media
  stays in Assets). The same actions are buttons on the clip toolbar.
- **Add clip** puts the selected media asset on the timeline, at the length of the
  file (5 seconds for a still, and for a file whose length cannot be read, such as
  AVI or GIF); **Add track** adds
  a track. Click a track header (or focus it and press Enter or Space) to select
  the track; tracks can be muted, soloed, hidden, locked and deleted. The
  sequence's frame rate (FPS) can be changed.
- **In** and **Out** in the **Range** group set a play range that also limits
  export; **Clear** removes it.
- Audio clips have gain, fades and an offset, and are mixed into the export.
- **Onion**, in Storyboard mode, shows the neighbouring frames over the current
  one.
- **Retakes**: select a video clip and choose **Retake**, mark the part to redo
  with **In** and **Out**, choose **Create**, then **Done**. **Generate Retake**
  in the clip inspector makes a new take of up to 10 seconds, and each take
  offers **Accept** and **Reject**; **Revert** goes back to the original. Clips that were generated
  also offer **Regenerate In Place**, **Create Variant** and **Extend Shot**.
  For a clip made on OpenRouter or HuggingFace while your account now runs
  locally, they first ask whether to run there again or on your local model.
- **Export MP4** renders the sequence (or its range) to H.264 video with AAC
  audio. Export runs on the local engine, so it needs the backend running.

### Workflows

**Workflows > Workflows** is a node-graph editor. **Import graph** takes a
ComfyUI API-format graph (in ComfyUI, export it with **Export (API)**); **Validate** shows the exact request a run would send
(prompt, model, size) and any problems; **Run workflow** runs it on the built-in
engine; **Export ComfyUI JSON** hands it back to ComfyUI, and **Run on ComfyUI**
sends it to a ComfyUI server you run yourself. A graph with a single KSampler
runs as a normal generation, with its prompt, model, steps, CFG, seed, sampler
and LoRAs.

Select a node to edit its values in the panel under the graph: prompt text,
checkpoint, seed (-1 for random, up to 4294967295), steps (1 to 100), CFG (1 to
30), sampler name, scheduler, denoise (0 to 1), width and height (multiples of 8
from 256 to 2048), batch size (1 to 64; a local run needs 1), filename prefix,
and a LoRA and its strength. A value out of range shows an error and is not
applied. **Links** lists each input with the outputs that can feed it (MODEL,
CLIP, VAE, CONDITIONING, LATENT, IMAGE); **Not connected** removes a link, and a
link of the wrong type is refused with the reason. **Start connection** (with an
**Output** choice on a node with several outputs) wires by clicking the target;
**Cancel connection** or Esc cancels it.

The Model Loader starts empty. **Run workflow** uses the checkpoint you chose,
else the model of the draft handed to Workflows, else asks you to choose one;
hosted routes use their own model. A local run maps the Sampler's sampler name
and scheduler onto a local sampler:

| Local sampler | Sampler name / scheduler |
| --- | --- |
| Euler | euler / normal |
| Euler a | euler_ancestral / normal |
| DPM++ 2M | dpmpp_2m / normal |
| DPM++ 2M Karras | dpmpp_2m / karras |
| DPM++ SDE | dpmpp_sde / normal |
| DPM++ SDE Karras | dpmpp_sde / karras |
| DDIM | ddim / normal |
| UniPC | uni_pc / normal |

Any other pair, or a denoise other than 1, blocks **Validate** and **Run
workflow** on the local engine (a local run starts from an empty latent). FLUX
and SD 3.5 keep their own sampler. The scheduler under Generate's **Advanced**
does not apply to workflows; hosted runs ignore the sampler and denoise.

**Run on ComfyUI** fills an empty prompt from the active scene, then the draft,
picks a random seed for -1, and sends the sampler, scheduler and denoise as set.
The checkpoint must be one of the server's: the Model Loader lists them under
**ComfyUI server** (names with spaces or backslashes are listed but cannot be
chosen), and a checkpoint the server does not have is refused before anything is
queued. Workflows saved by an earlier version that assumed a FLUX checkpoint
load with the Model Loader empty.

**Workflows > Pipelines** builds reusable chains of post-processing steps for an
existing image - the built-ins are Upscale 4x, Face Restore, Denoise Clean,
Background Remove, Style Transfer and HDR Enhance. Built-ins are read-only:
**Duplicate** one to get an editable copy, then **Add step** and change its
steps there. Run one from the right-click menu of the Story tab canvas, under
**Refine**.

Every step setting changes what runs:

- **Upscale**: 2x or 4x with **Real-ESRGAN** (`edit-realesrgan-x4plus`, in the
  core set), **Real-ESRGAN Anime** (`edit-realesrgan-x4plus-anime`, about
  18 MB, extended set) or **Lanczos** (no AI model; it runs on your computer, up
  to 8192 px on the long edge). **Face enhance** adds a GFPGAN pass after a
  Real-ESRGAN upscale and needs the GFPGAN, RetinaFace and ParseNet weights.
- **Face Restore**: GFPGAN v1.4 with a 0 to 1 **Strength**. If it finds no
  faces, the step says so and the image is unchanged.
- **Background Remove**: U2-Net with **Edge refinement** from 0 to 100 (default
  50).
- **Style Transfer**: the same six styles as the AI Tools (Van Gogh, Monet,
  Ukiyo-e, Comic, Watercolor, Pencil Sketch), an optional **Description** that
  leads the prompt, and a 0 to 1 **Strength** (0.8 by default). It repaints with
  the image model selected in Generate, using its Advanced steps, CFG and
  scheduler, so that model must be installed. It takes no reference image.

When weights a step needs are missing, the step fails with the Foundry message
naming the model to install. Color Correct, Denoise, Sharpen, Blur, Crop /
Resize and a Lanczos upscale run in the background, so the app stays responsive
on large images, and **Cancel** stops them. A pipeline saved by an earlier
version loads with choices that no longer exist replaced by what runs: SwinIR
becomes Real-ESRGAN, an unknown style becomes Van Gogh, and the old CodeFormer,
RMBG, SAM and reference-image settings are dropped.

Workflows, including imported graphs, graph edits and run history, are saved as
you work and come back after a restart.

### Assets and Collections

**Assets** lists every generated and imported file: search, filter by
**all / image / video / audio**, switch between grid and list, favourite, open
in the viewer, extract a video frame to edit, export or delete. **Import** copies
outside images, videos and audio into the library; the originals are not
touched. The 500 most recent assets are kept across a restart; older files stay on
disk but leave the library.

With an asset card focused, Left and Right move to the card before or after it, Up
and Down move one row, and Home and End jump to the first and last. Space selects or
deselects the card, and Enter opens it in the Viewer (not for audio). Delete asks,
then deletes that one asset, even when others are selected. Tab moves on to the
card's own buttons, and these keys then act on the button instead.

**Export** copies a file to a folder you choose inside your Desktop, Documents,
Downloads, Pictures or Videos folder (or a folder below one of them). Any other
destination is refused, so the app can never be used to write elsewhere on your
disk.

**Collections** groups assets. **New Collection** creates a manual collection
that you fill yourself (**Add to collection** on an asset);
**Smart Collection** creates one that gathers matching assets on its own. The
**All / Manual / Smart / Tagged / Untagged** filters narrow the list.

### Prompt-based tagging

Assets are tagged with style, subject, colour and mood, derived from the prompt
you wrote - on your machine, with no cloud call and no extra model, and the same
every time. Tags cannot be edited on an asset by hand. A custom tag, added in the
**Smart Collection** dialog, matches every asset whose prompt contains it. The
prompt-based tagging setting under **Settings > AI & Models** (called **AI
Tagging Mode** in earlier versions) decides when:

- **On Generation** - every new asset as it arrives;
- **Background Batch** - new assets queue and are tagged together when the app
  is idle;
- **On Demand** - only when you click **Analyze n untagged** on the Collections
  page;
- **Off**.

### AI Director

**Settings > AI & Models > AI Director (RAG)** grounds prompt enhancement in your
own material: **Your prior prompts**, **Your asset library** and a
**Model-prompting knowledge base**. Turn on **Enable retrieval-augmented
assist**, choose the sources, and use **Rebuild index** / **Clear index**. The
index lives on your machine. When prompt assist runs on OpenRouter or Hugging
Face, the excerpts it retrieved are sent to that provider with your prompt.

## 7. Settings

| Tab | What is there |
|-----|---------------|
| **General** | **Default Output Location** (**Browse**; changing it restarts the backend so new work goes to the new folder), **Backend Autostart**, **Storage Usage** with **Clear Cache** (removes cached generated assets in the app's internal output folder; custom output folders are kept) |
| **AI & Models** | GPU status, **Start Backend** when the backend is offline, **User Accounts & BYOK**, **Over-Budget Policy**, prompt-based tagging, **AI Director (RAG)**, and **Installed Models** with **Manage in Foundry** |
| **Performance** | Acceleration: **Master Enable** and Auto / On / Off for each optimization (Compile, Quantization, SDPA, Channels Last, Attention Slicing, TensorRT). An optimization that cannot run here is disabled with the reason: TensorRT is bundled on Windows and Linux but stays off until a model family passes the TensorRT verification sweep, and none has yet. **Quantization** On compresses wherever the model and card allow it, as Auto does, but for FLUX on a card with 12 GB or less choose Auto: On prevents the faster way of running it one layer at a time. Compile does not run in the installed app. After a local run it reports what was applied, what was skipped and why, and what fell back; `layer_offload` under Applied means FLUX ran one layer at a time |
| **Appearance** | **Theme** (dark, light or system) and **Film Grain** (Off by default, or Static or Animated) |
| **Notifications** | Desktop notifications for **Generation Complete**, **Generation Failed** and **Model Downloads** |
| **User Guide** | The in-app guide |
| **About** | Version, **Updates** (**Check for updates**, **Download update**, **Restart to update**), and the licence text for every model and bundled dependency |

Projects and settings are saved automatically; there is no save setting to turn
on. Unexported Canvas layers are not kept across a restart - use **Export to
Assets** to keep an edit.

Update checks only run in the installed app, and are off on macOS. A found
update is never downloaded on its own: the installer is several gigabytes, so
**Download update** starts it when you choose and shows its progress (retry it
if it fails). The Windows updater installs only releases signed by the expected
publisher. Windows builds are signed from 3.5.0 on, so later updates install in
the app; a 3.4.x install cannot update itself, so download the latest version
once from the website. **Restart to update** asks you to confirm first while
generations are running.

## 8. Keyboard shortcuts

Press **?** anywhere (outside a text field) to show the shortcuts overlay; press
it again or Esc to close it. The complete reference, taken from the code, with
where each key is active, is [`KEYBOARD_SHORTCUTS.md`](./KEYBOARD_SHORTCUTS.md).

| Where | Keys | Action |
|-------|------|--------|
| Anywhere | ? | Show or hide the shortcuts overlay |
| Anywhere | Esc | Close a dialog or cancel |
| Anywhere | Ctrl+Z / Cmd+Z | Undo |
| Anywhere | Ctrl+Y / Cmd+Y, or Ctrl+Shift+Z / Cmd+Shift+Z | Redo |
| Navigation bar | Arrow keys, Home, End | Move between workspace tabs |
| Canvas tab | Scroll | Zoom |
| Canvas tab | V T C R | Move, Scale, Crop, Rotate |
| Canvas tab | B E S J | Brush, Eraser, Clone Stamp, Heal |
| Canvas tab | X U P | Text, Shape, Pen |
| Canvas tab | [ / ] | Smaller / larger brush (Brush, Eraser, Clone Stamp, Heal) |
| Canvas tab (Clone Stamp, Heal) | Alt+click | Set the source |
| Canvas tab (Pen) | Enter, Backspace, Esc | Finish the path, remove the last point, cancel |
| Canvas tab | H Z I | Hand, Zoom, Eyedropper |
| Canvas tab (Zoom tool) | Click / Shift+click | Zoom in / zoom out |
| Canvas tab (Control or Region open) | V R L B E | Select, rectangle, lasso, brush, erase mask tools |
| Canvas tab (Control or Region open) | I | Invert the mask |
| Story tab canvas, and the Stage with Overlay on | + or =, -, 0 | Zoom in, zoom out, reset zoom and pan |
| Story tab canvas, and the Stage with Overlay on | Shift+drag, middle mouse button | Pan |
| Story tab canvas, and the Stage with Overlay on | Scroll | Zoom |
| Story tab canvas, and the Stage with Overlay on | Right-click, or Shift+F10 / Menu key with the canvas focused | Canvas menu |
| Timeline | Space | Play or pause |
| Timeline | Home / End | Start / end of the range |
| Timeline | Left / Right | Step 250 ms (with Shift: 1 s) |
| Timeline | Alt+Left / Alt+Right | Nudge the selected clip one frame |
| Timeline | S | Split the selected clip at the playhead |
| Timeline | Ctrl+D / Cmd+D | Duplicate the selected clip |
| Timeline | Delete or Backspace | Delete the selected clip (asks first) |
| Timeline track header | Enter or Space | Select the track |
| Assets card | Arrow keys, Home, End | Move between assets |
| Assets card | Space / Enter / Delete | Select / open in the Viewer / delete (asks first) |
| Window (Windows, Linux) | Ctrl+M | Minimize |
| Window (macOS) | Cmd+M, Cmd+H, Cmd+Q | Minimize, hide, quit |

Single-letter keys do nothing while you are typing in a text field, and are
not triggered by Ctrl/Cmd chords. The timeline keys work while the Generate tab
shows its timeline (the **Stage** view, outside Studio mode); its Space,
Home/End and arrow keys are left to a focused button, slider, tab or menu
outside the timeline.

Ctrl+W does not close the window on Windows or Linux. Closing the window while
generation jobs are still running asks you to confirm first.

The installed app has no reload or DevTools keys: Ctrl+R / Cmd+R, F5, F12 and
the DevTools chords are disabled so a stray key press cannot discard unsaved
canvas layers or the open Generate form. Development builds (`npm run dev`)
keep the standard Electron menu - see
[Reloading the window](./TROUBLESHOOTING.md#reloading-the-window-lost-my-work).

## 9. Privacy: what goes online

Vision Studio has no telemetry and no analytics. It connects to the internet
only for:

- **Model searches and downloads you start** - Hugging Face and CivitAI. Your
  Foundry tokens are sent to those hosts with the requests that need them.
- **The first-run model set**, if you install it - from the Vision Studio server
  (`models.vision-studio-x.com`). If it cannot deliver a file, the app gets the file
  from the model's original publisher. The OpenPose annotator always comes from its
  publisher.
- **The automatic update check**, in the installed app on Windows and Linux -
  to `updates.vision-studio-x.com`. It carries no number or name that belongs to
  your copy. The update itself downloads only when you click **Download update**.
- **Hosted routes you configure** - OpenRouter or Hugging Face receive the
  prompts (and, for AI Director, the retrieved excerpts) of the jobs you route
  there, plus the Verify, model-list and usage requests for your key.
- **Licence pages** - **Accept license** and the licence links open in your
  browser.

Everything else - generation on the local engine, canvas edits, tagging, the AI
Director index, your projects and assets - stays on your computer. The engine
listens only on `127.0.0.1` and requires a per-launch token, so other machines
on your network cannot reach it.

---

Problems? See [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md). Testing a release?
See [`UAT_CHECKLIST.md`](./UAT_CHECKLIST.md).
