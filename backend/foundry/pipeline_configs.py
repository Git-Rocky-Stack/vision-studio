"""Local configuration for single-file checkpoints.

A single file holds weights only. diffusers takes the rest (model layout,
tokenizers, scheduler) from a config folder, and fetches one from Hugging Face
when it is given a repository name. These helpers give it a local folder, so
opening a checkpoint never needs the internet:

* SD 1.5 and SDXL: ``backend/pipeline_configs/<catalog id>/``, shipped with the
  app because every imported checkpoint of those families needs it.
* Other families: the folder of the installed model that carries the config.
* FLUX: a FLUX file is the transformer alone. Its layout ships with the app; the
  text encoders, VAE and tokenizers install with FLUX.1 [schnell].
"""

import os
from typing import Callable, Dict, List, Optional

_ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "pipeline_configs")

# The catalog model whose install carries the parts every FLUX file needs.
FLUX_PARTS_ID = "flux-schnell"


def _pipeline_folder(path: str) -> bool:
    return os.path.isfile(os.path.join(path, "model_index.json"))


def single_file_config_dir(
    catalog_id: str, installed_paths: Callable[[str], List[str]]
) -> Optional[str]:
    """The local config folder for ``catalog_id``, or None when there is none."""
    shipped = os.path.join(_ROOT, catalog_id)
    if _pipeline_folder(shipped):
        return shipped
    for path in installed_paths(catalog_id):
        for folder in (path, os.path.join(path, "base")):  # AnimateDiff keeps its base in base/
            if _pipeline_folder(folder):
                return folder
    return None


def flux_parts_dir(installed_paths: Callable[[str], List[str]]) -> Optional[str]:
    """The installed folder with FLUX's text encoders, VAE and tokenizers."""
    return next((path for path in installed_paths(FLUX_PARTS_ID) if _pipeline_folder(path)), None)


def flux_config_dir(header: Dict) -> str:
    """The shipped FLUX layout that matches the checkpoint's own tensors:
    [schnell] has no guidance input; Fill takes 384 image channels, not 64."""
    tensors = {name.removeprefix("model.diffusion_model."): value for name, value in header.items()}
    channels = ((tensors.get("img_in.weight") or {}).get("shape") or [0, 64])[-1]
    if channels == 384:
        name = "flux-fill"
    elif any(key.startswith(("guidance_in.", "time_text_embed.guidance_embedder.")) for key in tensors):
        name = "flux-dev"
    else:
        name = "flux-schnell"
    return os.path.join(_ROOT, name)
