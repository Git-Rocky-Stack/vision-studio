# Troubleshooting

Fixes for the problems people most often hit, roughly in the order they meet
them. For how the app is meant to work, see the [User Guide](./USER_GUIDE.md).

- [Installing and launching](#installing-and-launching)
  - [Windows: "Windows protected your PC"](#windows-windows-protected-your-pc)
  - [macOS: the app "cannot be opened"](#macos-the-app-cannot-be-opened)
  - [Linux: the AppImage will not start](#linux-the-appimage-will-not-start)
- [Backend offline](#backend-offline)
  - ["Port 8000 is in use by another application"](#port-8000-is-in-use-by-another-application)
  - [The backend keeps stopping](#the-backend-keeps-stopping)
  - ["The Vision Studio window keeps crashing"](#the-vision-studio-window-keeps-crashing)
- [GPU not detected](#gpu-not-detected)
- [Out of memory, and the over-budget dialog](#out-of-memory-and-the-over-budget-dialog)
- [Model downloads](#model-downloads)
  - [Gated models: 401 / 403, "is gated"](#gated-models-401--403-is-gated)
  - [Not enough disk space](#not-enough-disk-space)
  - [A model is missing from the picker](#a-model-is-missing-from-the-picker)
- [The app refused a file, a model or a setup](#the-app-refused-a-file-a-model-or-a-setup)
- [A result is not what I asked for](#a-result-is-not-what-i-asked-for)
- [Hosted routes (OpenRouter, Hugging Face)](#hosted-routes-openrouter-hugging-face)
- [Exporting](#exporting)
- [Using an external ComfyUI](#using-an-external-comfyui)
- [Reloading the window lost my work](#reloading-the-window-lost-my-work)
- [Where the logs are](#where-the-logs-are)
- [Reporting a problem](#reporting-a-problem)

## Installing and launching

Windows installers are code-signed from 3.5.0 on (publisher **Sharif
Elsalaymeh**); 3.4.1 and earlier, and all macOS builds, are not signed with a
trusted identity, so the operating system warns on first launch. The warnings
are expected.

### Windows: "Windows protected your PC"

SmartScreen warns about unsigned installers, and about newly signed ones until
their publisher builds reputation. Click **More info**, then **Run anyway**. If a
3.5.0 or later installer shows **Unknown publisher**, its signature is missing or
broken: do not run it, download it again from vision-studio-x.com, and report it
if it persists. The web installer then downloads the app package (several
gigabytes) from `updates.vision-studio-x.com`; if that download fails, check your
connection and run the installer again, or use the portable zip instead.

### macOS: the app "cannot be opened"

- **macOS 15 or later:** try to open the app once, then open **System Settings >
  Privacy & Security**, scroll to the message about Vision Studio and click
  **Open Anyway**.
- **macOS 14:** right-click (or Control-click) the app in Applications and
  choose **Open**, then **Open** again.

Vision Studio needs Apple Silicon and macOS 14 or later. There is no Intel build:
PyTorch publishes no macOS x64 wheels for the version the app ships.

### Linux: the AppImage will not start

- Make it executable: `chmod +x Vision-Studio-<version>-x86_64.AppImage`.
- AppImages need FUSE 2. On Ubuntu 22.04 install `libfuse2`; on Ubuntu 24.04
  install `libfuse2t64`.
- The build is made on Ubuntu 22.04 and needs its glibc version or newer.

### "Settings Reset", or "config.json is not valid JSON"

The settings file is encrypted with a key that your system unlocks. When that
key is lost (the profile was copied to another PC or account) or the file was
damaged by a power cut, the settings cannot be read. Vision Studio then starts
with the defaults and tells you where it kept the old file. No project or image
is deleted; set your output folder and add your provider accounts again.

Version 4.0.1 and earlier could not start at all in that case. Update, or rename
`config.json` in the app's data folder.

### "Settings Locked"

Your system keychain did not unlock the settings this time. Nothing was changed.
Unlock the keychain, then choose **Try Again**: the app restarts and reads your
settings. **Start With Defaults** is there for a keychain that will not open
again. It keeps the old settings and their key next to the new ones, as
`config.json.unreadable-<number>` and `store-encryption-key.unreadable-<number>`
with the same number. To go back, close the app, move the new `config.json` and
`store-encryption-key` away, and take that ending off the old pair.

## Backend offline

The header pill reads **Backend offline** or **Backend failed to start** (or
stays on **Backend warming**), the
Foundry header says **Backend offline**, or **Settings > AI & Models** shows
**AI Backend Offline**. Local generation, model downloads and timeline export
all need the backend.

1. **Wait for it to start.** The bundled engine can take several minutes to
   start, longest the first time and on a slow disk; antivirus scanning the
   engine's files makes it slower. The app waits up to five minutes before it
   gives up and shows **Could not start the AI backend**.
2. **Start it by hand.** In **Settings > AI & Models**, click **Start Backend** in
   the **AI Backend Offline** box.
3. **Check Backend Autostart.** If the backend never starts on its own, check
   that **Settings > General > Backend Autostart** is on.
4. **Restart the app.** Close every Vision Studio window and start it again.
5. **Read the log.** `backend.log` (see [Where the logs are](#where-the-logs-are))
   records why the engine stopped.

If the dialog says **No backend executable was found**, the installation is
incomplete: reinstall the app.

### "Port 8000 is in use by another application"

The engine listens on `127.0.0.1:8000`. If another program already holds that
port, Vision Studio says so and will not talk to it - it never sends requests or
its access token to a server it did not start. Close the other program (another
local AI tool or development server is the usual cause), then click **Start
Backend** in **Settings > AI & Models**. To see what holds the port: `netstat -ano | findstr :8000` on Windows,
`lsof -i :8000` on macOS and Linux.

### The backend keeps stopping

If the engine crashes, the app restarts it on its own, after 2 s the first time
and 4 s the second. A third crash within 5 minutes stops the restarts, so a fault
that recurs on every start does not loop forever; the app then shows **The AI
backend keeps crashing** ("The AI backend crashed repeatedly and was not
restarted") and the header pill reads **Backend failed to start**. Read `backend.log` (see
[Where the logs are](#where-the-logs-are)) for the cause - out-of-memory and a
broken model file are the common ones - then start it again with **Start
Backend** in **Settings > AI & Models**, or restart the app.

Job history survives a restart. A generation that was running when the engine
stopped is kept and marked failed with "The backend stopped before this job
finished."; run it again.

### "The Vision Studio window keeps crashing"

This is the app window, not the engine; it appears after several crashes in a
row. **Reload** opens the window again, and **Quit** closes the app. A reload
keeps your projects and assets but not unexported canvas edits (see
[below](#reloading-the-window-lost-my-work)). If it returns, start the app from a
terminal to capture the shell's own messages (see
[Where the logs are](#where-the-logs-are)) and report it.

When working from source, the backend comes from `backend/venv` (or the
interpreter named by `VISION_STUDIO_PYTHON`); see
[`CONTRIBUTING.md`](../CONTRIBUTING.md#clone-and-install) to set it up. A venv
with only `requirements.txt` installed starts the backend but cannot generate.

## GPU not detected

**Settings > AI & Models** shows **GPU not detected** and **CPU mode, No CUDA**,
the Foundry header shows **CPU only**, or generation is very slow.

- **Windows and Linux** use NVIDIA GPUs through CUDA 13.2. Install a current
  NVIDIA driver (CUDA 13 needs a driver from the R580 branch or newer, on both
  Windows and Linux) and restart the app. This build supports Turing (RTX 20 /
  GTX 16) and newer, RTX 50-series included. AMD and Intel GPUs are not used;
  the engine falls back to the CPU.
- **GTX 10-series and older NVIDIA cards** run on the CPU. The engine checks the
  card against the GPU generations the build has kernels for, so generation
  does not fail with "no kernel image is available"; instead **Foundry >
  Hardware** names the card, marks its compute capability **(unsupported)** and
  states the reason, and the first-run setup screen reads **Unsupported GPU,
  runs on CPU**. A newer driver does not change this; only a Turing or newer
  card does.
- **macOS** uses the Apple Silicon GPU through Metal; there is no CUDA, so "No
  CUDA" is expected there.
- **Foundry > Hardware** shows what the engine detected. Click **Refresh** after
  changing drivers.
- Check that **Master Enable** in **Settings > Performance** is on (it is by
  default).
- **TensorRT shows as unavailable** in **Settings > Performance** even on a
  supported NVIDIA GPU: the Windows/Linux app bundles the TensorRT runtime, but
  engines are built only for model families that have passed the TensorRT
  correctness sweep on real hardware, and none has yet - the toggle says "No
  model family has been verified for TensorRT yet". This is expected; every
  other optimization still applies. On macOS TensorRT does not exist.

## Out of memory, and the over-budget dialog

Before a local run, Vision Studio estimates whether the model fits your GPU. If
it does not, **This run is over your GPU budget** opens:

- **Route to OpenRouter** / **Route to HuggingFace** sends the job to a hosted
  provider your active account has set up (see the
  [User Guide](./USER_GUIDE.md#over-budget)).
- **Run locally anyway** runs it, with the risk of running out of memory.
- **Cancel** stops.

If a run still fails with "CUDA out of memory":

- Use a smaller model (SD 1.5 instead of SDXL or FLUX); **Foundry > Hardware >
  Model Fit** shows how each installed model fits.
- Lower the resolution (**Output** section) or the number of ControlNet and
  reference layers.
- Close other programs that use the GPU.
- The engine already retries a model load that runs out of memory, first with CPU
  offload and then with VAE tiling, before it gives up.
- Leave **Attention Slicing** on Auto (**Settings > Performance**). On is slower
  and, above 512 px, needs more memory.

## Model downloads

### Gated models: 401 / 403, "is gated"

A download fails with "Model '...' is gated. Accept the license at ..." and the
row shows **Accept license**. This happens for models you find in Discover, such as
FLUX.1 [dev]. The models in the first-run set come from the Vision Studio server
and never ask for an account.

1. Make sure your Hugging Face token is saved: **Foundry**, **Hugging Face
   token**, **Save**. "Saved until you quit" means your system has no secure
   storage and the token is lost when the app closes.
2. Click **Accept license**, sign in to Hugging Face in your browser and accept the
   licence on the model page. The token must belong to the same Hugging Face
   account.
3. Choose **Retry**, next to **Accept license** in **Discover** or under
   **Library > Downloads**.

A CivitAI download that answers 401 or 403 needs a CivitAI API key in **CivitAI
token**.

### "the model server responded ..." or "stopped responding"

The Vision Studio server could not deliver a file, and the model's original
publisher could not either. Check your internet connection, and that a firewall or
proxy allows `models.vision-studio-x.com`. Then choose **Retry failed**: the
download continues where it stopped.

### "Install FLUX.1 [schnell] from the Foundry first"

FLUX models share text encoders and a VAE that install with FLUX.1 [schnell]. An
install made before 4.0.2 does not have them: the Foundry shows FLUX.1 [schnell]
as not installed, and **Install remaining** adds the missing 10 GB. It keeps the
file you already have.

### Not enough disk space

The setup screen shows "Not enough disk space: ... needed, only ... free" and
**Install everything** is disabled, or a download stops with a disk-space error.
The full first-run set needs about 162 GB on the drive that holds your models
(the app's data folder); **Install core** and **Custom** need less. Free up
space, then click **Re-check** on the setup screen, or **Retry failed** / acquire
again. A paused or failed download keeps its partial files and
resumes where it stopped; a CivitAI download starts over. **Cancel setup** and
**Cancel download** delete the partial files.

### A model is missing from the picker

- FLUX.1 [dev] and LTX Video are not part of the first-run set; download them
  from **Foundry > Discover**.
- **Foundry > Model Library > Verify and repair** re-checks the installed files
  and re-downloads any that are corrupt.
- Models in another folder (a ComfyUI or Automatic1111 install, for example) can
  be added under **Foundry > Library > Library roots**: pick the layout, **Add
  folder**, **Scan now**.
- For video, only video models are listed; for a still, only image models.

## The app refused a file, a model or a setup

These messages mean the app stopped before doing something it should not, or
could not. Nothing was changed.

| Message | What to do |
|---------|------------|
| "Files on a network share cannot be used." | Copy the file to a local folder first |
| "A network share cannot be a library root." | Map the share to a drive letter and add that folder |
| "Exports cannot be saved to a network share." | Choose a local folder |
| "This file is outside the folders Vision Studio can read." | Use **Import** in Assets, or move the file into the outputs folder or a library root |
| "This model comes from one of your library roots." | Remove that library root to remove the model; its files stay on disk |
| "The model files could not be removed." | Close any program that is using them, then try again |
| "This model uses pickle weights, which can run code when they load." | Accept the pickle warning in the Foundry, or choose a safetensors version |
| "This model needs to run code from its publisher to load" | Choose another model; Vision Studio never runs downloaded code |
| "A ControlNet or IP-Adapter model this setup needs is not installed." | Install it from the Foundry |
| "The chosen model does not support this combination of guide layers." | Hide some layers or switch models; see [Control layers](./USER_GUIDE.md#control-layers) |
| "These guide layers need more GPU memory than is free." | Hide some layers or choose a smaller model |
| "The upscaled image would be too large." | Choose a smaller scale or a smaller image |
| "Too many requests in a short time." | Wait a moment and try again |

## A result is not what I asked for

- **My video is only a second or two long.** Each video model has a frame limit:
  25 for Stable Video Diffusion, 32 for AnimateDiff, 257 for LTX Video. Lower the
  frame rate for a longer clip, or join clips on the timeline. See
  [Video](./USER_GUIDE.md#video).
- **FLUX takes many minutes a picture.** On an RTX 30-series card or newer with
  12 GB or less it runs one layer at a time, which is fast but needs about 44 GB of
  free system memory. With less it is much slower, and below about 34 GB the app
  first warns that the model is over budget. RTX 20 and GTX 16 cards cannot use the
  fast way. Close other programs, and leave **Quantization** on **Auto** under
  **Settings > Performance**.
- **Stable Video Diffusion is very slow.** The clip does not fit in the free GPU
  memory. Choose **16:9** (1024 x 576) or a smaller size, and close other
  programs that use the GPU.
- **My Start Frame was refused.** Use a PNG, JPEG or WebP image of up to 24 MB.
- **My Start Frame was ignored.** Only Stable Video Diffusion uses it. AnimateDiff
  and LTX Video work from the prompt alone, and so does hosted video.
- **My reference image did not change a still.** Images under **Reference Inputs**
  are used for Stable Video Diffusion. For a still, add a **Reference** layer on
  the **Canvas** tab's **Control** tab.
- **CLIP Skip makes no difference.** It applies to SD 1.5 models only. SDXL
  always reads prompts the way 2 does, and other models have no such setting.
- **My prompt weights did nothing.** They work on the built-in engine and through
  ComfyUI. OpenRouter and Hugging Face read marks such as `(word:1.3)` as plain
  text. FLUX does not use a negative prompt, so weights there have no effect.
- **Brackets in my prompt changed the picture.** `(word)` and `[word]` are
  weights. Type `\(` and `\)`, or `\[` and `\]`, for the characters themselves.
  See [Prompt weights](./USER_GUIDE.md#prompt-weights).

## Hosted routes (OpenRouter, Hugging Face)

- **Verify fails, or Key Usage stays empty.** Check the key on openrouter.ai, then
  paste it again in **Settings > AI & Models > User Accounts & BYOK > OpenRouter
  API Key**, **Save Key**, **Verify**. Verify needs an internet connection.
- **The OpenRouter model lists are empty.** **Verify** first, then **Refresh**
  next to **Prompt model** or **Still image model**.
- **"Not set in Settings" on the Generate panel.** The account routes still images
  through OpenRouter but has no **Still image model** chosen.
- **The HuggingFace options are greyed out.** Save a token under **HuggingFace
  Inference Token** first. There is no Verify button for Hugging Face: a bad
  token shows up as an error on the first hosted job.
- **A hosted job is slow or times out.** It is not resent automatically, so you
  are not charged twice; run it again when the provider is responsive.
  Hosted generations are retried automatically only when they cannot have run:
  after a rate limit (429), a busy server (503) that says when to try again, or
  a connection that never reached the provider.
- **"This HuggingFace model is gated. Accept its license on huggingface.co, then
  try again."** The chosen Hugging Face model (Llama 3.1 8B Instruct, for
  example) needs its licence accepted on huggingface.co by the account that owns
  the token. Accept it there, or pick the default Qwen 2.5 7B Instruct.
- **ControlNet, references or canvas tools are disabled.** They only run on the
  local engine. Set **Still Image Provider** back to **Local**, or switch to an
  account that uses Local.
- **The backend is stopped.** Hosted still images still work with a verified key
  and a model chosen. Video on the local route, retakes and timeline export do
  not.

## Exporting

- **Timeline export fails with "The AI backend is not running."** Timeline export
  runs on the local engine, even for a sequence made of hosted stills. Start the
  backend (see [Backend offline](#backend-offline)) and export again.
- **Asset export fails with "Invalid destination path".** Exports may only be
  written inside your Desktop, Documents, Downloads, Pictures or Videos folder,
  or a folder below one of them. Choose a destination there.
- **"Refusing to open a path outside managed or export locations."** Open and
  Reveal work only on files in the app's output folders or in those same export
  folders.

## Using an external ComfyUI

The backend connects to a ComfyUI server when it finds one: `http://127.0.0.1:8188`, or
the address in the `COMFYUI_URL` **environment variable**. No `.env` file is
read; set the variable in the environment that starts Vision Studio, for example
`set COMFYUI_URL=http://192.168.1.20:8188` in a Windows command prompt before
running the app from it, or `COMFYUI_URL=http://192.168.1.20:8188 npm run dev`
from source.

- You can start ComfyUI before or after Vision Studio. The backend tries again
  when a job is queued, and reconnects by itself if the connection drops.
- While connected, plain image jobs and Stable Video Diffusion jobs run on
  ComfyUI. These stay on the built-in engine: jobs with LoRAs; SD 1.5 jobs with
  CLIP Skip 2; image jobs with
  ControlNet, reference, inpaint or other canvas layers; every other video model;
  and any model or scheduler with no ComfyUI equivalent.
- The hand-off uses fixed checkpoint file names (for example
  `flux1-dev.safetensors`), and the file must hold the whole model, text encoders
  and VAE included. A model ComfyUI has no such file for runs on the built-in
  engine. Stable Video
  Diffusion runs ComfyUI's SVD-XT workflow at 14 frames, whatever duration you
  asked for.
- If ComfyUI cannot finish a job, because one of its nodes fails or it is closed,
  the job runs on the built-in engine, and the backend log says why. A graph you
  start with **Run on ComfyUI** stops instead, with ComfyUI's own message, for
  example "ComfyUI failed in ...".
- "Running a workflow graph needs a connected ComfyUI server" means **Run on
  ComfyUI** found no server at that address.
- To keep every job on the built-in engine, close ComfyUI.

## Reloading the window lost my work

The installed app disables the reload and DevTools keys (Ctrl+R / Cmd+R, F5,
F12) and has no View menu, so this only happens in a development build
(`npm run dev`), where **View > Reload** and **Force Reload** remain. A reload keeps your projects,
storyboards, timeline sequences, assets, collections, prompt history and
settings, but it drops what lives only in the open window: the canvas edit layers
and their undo history, and the prompt and settings in the open Generate and
Quick forms. A job that was already running keeps running in the backend and
writes its file to the output folder, but the reloaded window may not show its
progress. Avoid reloading while you have unsaved canvas work.

## Where the logs are

The backend writes `logs/backend.log` in the app's user-data folder:

| Platform | Folder |
|----------|--------|
| Windows | `%APPDATA%\vision-studio` |
| macOS | `~/Library/Application Support/vision-studio` |
| Linux | `~/.config/vision-studio` |

If that folder does not exist, look for one named `Vision Studio` in the same
place. The same folder holds the database (`data/vision_studio.db`), the models
(`models/`) and, unless you chose another folder, the outputs (`outputs/`).

To see the Electron shell's own messages, start the app from a terminal with
logging on:

```bash
# Windows
"Vision Studio.exe" --enable-logging
# macOS
"/Applications/Vision Studio.app/Contents/MacOS/Vision Studio" --enable-logging
# Linux
./Vision-Studio-<version>-x86_64.AppImage --enable-logging
```

Remove paths, tokens and keys before you share a log.

## Reporting a problem

Open an issue at
[github.com/Git-Rocky-Stack/vision-studio/issues](https://github.com/Git-Rocky-Stack/vision-studio/issues)
with your version (**Settings > About**), operating system, GPU, the steps that
reproduce it, and the relevant part of `backend.log`. Never attach a generated
image you would not want to be public. Security problems go to
[`SECURITY.md`](../SECURITY.md), never to a public issue.
