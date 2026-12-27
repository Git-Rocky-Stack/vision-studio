# Third-Party Licenses

Vision Studio's own source code is released under the MIT License (see `LICENSE`, shipped with the application). The application additionally bundles the runtime dependencies and provisions the AI models listed below; each retains its own license, linked here in accordance with its terms. The full license text of every model Vision Studio hosts ships with the application in `licenses/models` and sits beside the hosted files.

The FLUX.1 [dev] models (non-commercial license) and LTX-Video are NOT provisioned - they remain optional, user-initiated installs through the in-app Foundry.

## Provisioned AI Models

- **AnimateDiff** (`animatediff`) - [CreativeML Open RAIL-M License](https://huggingface.co/spaces/CompVis/stable-diffusion-license)
- **MiDaS Depth Annotator** (`annotator-midas`) - [MIT License](https://opensource.org/license/mit)
- **NormalBAE Annotator** (`annotator-normalbae`) - [CreativeML Open RAIL-M License](https://huggingface.co/spaces/CompVis/stable-diffusion-license)
- **OpenPose Annotator** (`annotator-openpose`) - [CMU OpenPose Non-Commercial License](https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE) - non-commercial use only
- **ControlNet Canny (SD 1.5)** (`controlnet-canny-sd15`) - [Open RAIL-M License](https://www.licenses.ai/)
- **ControlNet Canny (SD 3.5 Large)** (`controlnet-canny-sd35`) - [Stability AI Community License](https://stability.ai/community-license-agreement) - Powered by Stability AI
- **ControlNet Canny (SDXL)** (`controlnet-canny-sdxl`) - [CreativeML Open RAIL++-M License](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md)
- **ControlNet Depth (SD 1.5)** (`controlnet-depth-sd15`) - [Open RAIL-M License](https://www.licenses.ai/)
- **ControlNet Depth (SD 3.5 Large)** (`controlnet-depth-sd35`) - [Stability AI Community License](https://stability.ai/community-license-agreement) - Powered by Stability AI
- **ControlNet Depth (SDXL)** (`controlnet-depth-sdxl`) - [CreativeML Open RAIL++-M License](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md)
- **ControlNet Normal (SD 1.5)** (`controlnet-normal-sd15`) - [Open RAIL-M License](https://www.licenses.ai/)
- **ControlNet OpenPose (SD 1.5)** (`controlnet-openpose-sd15`) - [Open RAIL-M License](https://www.licenses.ai/)
- **ControlNet OpenPose (SDXL)** (`controlnet-openpose-sdxl`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **ControlNet Scribble (SD 1.5)** (`controlnet-scribble-sd15`) - [Open RAIL-M License](https://www.licenses.ai/)
- **ControlNet Union (SDXL)** (`controlnet-union-sdxl`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **RetinaFace ResNet50 (face detection)** (`edit-face-detection`) - [MIT License](https://opensource.org/license/mit)
- **ParseNet (face parsing)** (`edit-face-parsing`) - [MIT License](https://opensource.org/license/mit)
- **GFPGAN v1.4** (`edit-gfpgan-v14`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **Real-ESRGAN x4plus** (`edit-realesrgan-x4plus`) - [BSD 3-Clause License](https://opensource.org/license/bsd-3-clause)
- **Real-ESRGAN x4plus Anime** (`edit-realesrgan-x4plus-anime`) - [BSD 3-Clause License](https://opensource.org/license/bsd-3-clause)
- **U2-Net Background Removal** (`edit-u2net`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **all-MiniLM-L6-v2 (AI Director retrieval embedder)** (`embedder-all-minilm-l6-v2`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **FLUX.1 [schnell]** (`flux-schnell`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **IP-Adapter Image Encoder (CLIP ViT-L/14)** (`ip-adapter-encoder-clip-vit-l`) - [MIT License](https://opensource.org/license/mit)
- **IP-Adapter Image Encoder (ViT-H)** (`ip-adapter-encoder-vit-h`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **IP-Adapter (SD 1.5)** (`ip-adapter-sd15`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **IP-Adapter (SDXL)** (`ip-adapter-sdxl`) - [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- **Stable Diffusion 1.5** (`sd-1-5`) - [CreativeML Open RAIL-M License](https://huggingface.co/spaces/CompVis/stable-diffusion-license)
- **SD VAE FT MSE** (`sd-vae-ft-mse`) - [MIT License](https://opensource.org/license/mit)
- **Stable Diffusion 3.5 Large** (`sd3.5-large`) - [Stability AI Community License](https://stability.ai/community-license-agreement) - Powered by Stability AI
- **Stable Diffusion 3.5 Medium** (`sd3.5-medium`) - [Stability AI Community License](https://stability.ai/community-license-agreement) - Powered by Stability AI
- **Stable Diffusion XL Base** (`sdxl-base`) - [CreativeML Open RAIL++-M License](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md)
- **Stable Diffusion XL Refiner** (`sdxl-refiner`) - [CreativeML Open RAIL++-M License](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md)
- **SDXL VAE** (`sdxl-vae`) - [MIT License](https://opensource.org/license/mit)
- **Stable Video Diffusion** (`svd`) - [Stability AI Community License](https://stability.ai/community-license-agreement) - Powered by Stability AI

## Non-commercial use only

The full install downloads the models below from their upstream source on your behalf. Vision Studio does not bundle or host them, and their licenses restrict how they may be used.

- **OpenPose Annotator** (`annotator-openpose`) - [CMU OpenPose Non-Commercial License](https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE). It may be used for non-commercial purposes only; commercial use requires a license from Carnegie Mellon University.

## Required Attributions

- Powered by Stability AI

## Bundled Runtime Dependencies

### Python

- **PyTorch (torch, torchvision)** - [BSD-3-Clause](https://github.com/pytorch/pytorch/blob/main/LICENSE)
- **Torch-TensorRT (torch-tensorrt; Windows and Linux CUDA bundles)** - [BSD-3-Clause](https://github.com/pytorch/TensorRT/blob/main/LICENSE)
- **NVIDIA TensorRT (tensorrt-cu13, tensorrt-cu13-libs, tensorrt-cu13-bindings; Windows and Linux CUDA bundles)** - [NVIDIA proprietary (TensorRT Software License Agreement)](https://docs.nvidia.com/deeplearning/tensorrt/latest/reference/sla.html)
- **NVIDIA CUDA 13.2 runtime libraries (cuBLAS, cuFFT, cuRAND, cuSOLVER, cuSPARSE, cuSPARSELt, NVRTC, nvJitLink, CUPTI, NCCL, NVSHMEM, NVTX, cuFile), redistributed inside the PyTorch cu132 build** - [NVIDIA proprietary (CUDA Toolkit End User License Agreement)](https://docs.nvidia.com/cuda/eula/index.html)
- **NVIDIA cuDNN 9 (nvidia-cudnn-cu13), redistributed inside the PyTorch cu132 build** - [NVIDIA proprietary (cuDNN Software License Agreement)](https://docs.nvidia.com/deeplearning/cudnn/latest/reference/eula.html)
- **diffusers** - [Apache-2.0](https://github.com/huggingface/diffusers/blob/main/LICENSE)
- **transformers** - [Apache-2.0](https://github.com/huggingface/transformers/blob/main/LICENSE)
- **accelerate** - [Apache-2.0](https://github.com/huggingface/accelerate/blob/main/LICENSE)
- **peft** - [Apache-2.0](https://github.com/huggingface/peft/blob/main/LICENSE)
- **controlnet_aux** - [Apache-2.0](https://github.com/huggingface/controlnet_aux/blob/master/LICENSE.txt)
- **safetensors** - [Apache-2.0](https://github.com/huggingface/safetensors/blob/main/LICENSE)
- **huggingface_hub** - [Apache-2.0](https://github.com/huggingface/huggingface_hub/blob/main/LICENSE)
- **onnxruntime** - [MIT](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)
- **spandrel** - [MIT](https://github.com/chaiNNer-org/spandrel/blob/main/LICENSE)
- **facexlib** - [Apache-2.0](https://github.com/xinntao/facexlib/blob/master/LICENSE)
- **optimum-quanto** - [Apache-2.0](https://github.com/huggingface/optimum-quanto/blob/main/LICENSE)
- **sentence-transformers** - [Apache-2.0](https://github.com/UKPLab/sentence-transformers/blob/master/LICENSE)
- **imageio-ffmpeg** - [BSD-2-Clause](https://github.com/imageio/imageio-ffmpeg/blob/main/LICENSE)
- **FFmpeg (the ffmpeg 9.0.x executable bundled by imageio-ffmpeg, run unmodified as a separate process; exact builds, corresponding source and written offer: licenses/FFMPEG-NOTICE.md with the full GPL-3.0.txt, shipped inside the backend bundle)** - [GPL-3.0-or-later](https://ffmpeg.org/legal.html)
- **numpy** - [BSD-3-Clause](https://github.com/numpy/numpy/blob/main/LICENSE.txt)
- **Pillow** - [MIT-CMU (HPND)](https://github.com/python-pillow/Pillow/blob/main/LICENSE)
- **opencv-python-headless** - [Apache-2.0](https://github.com/opencv/opencv-python/blob/4.x/LICENSE.txt)
- **FastAPI** - [MIT](https://github.com/fastapi/fastapi/blob/master/LICENSE)
- **uvicorn** - [BSD-3-Clause](https://github.com/encode/uvicorn/blob/master/LICENSE.md)
- **pydantic** - [MIT](https://github.com/pydantic/pydantic/blob/main/LICENSE)

### JavaScript

- **Electron** - [MIT](https://github.com/electron/electron/blob/main/LICENSE)
- **React / React DOM** - [MIT](https://github.com/facebook/react/blob/main/LICENSE)
- **Vite** - [MIT](https://github.com/vitejs/vite/blob/main/LICENSE)
- **Zustand** - [MIT](https://github.com/pmndrs/zustand/blob/main/LICENSE)
- **Tailwind CSS** - [MIT](https://github.com/tailwindlabs/tailwindcss/blob/main/LICENSE)
- **Framer Motion** - [MIT](https://github.com/framer/motion/blob/main/LICENSE.md)
- **Konva / react-konva** - [MIT](https://github.com/konvajs/konva/blob/master/LICENSE)
