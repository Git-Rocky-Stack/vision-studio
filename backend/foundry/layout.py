"""Where the app-managed models tree keeps each downloaded artifact.

One home for the layout the download manager writes and every reader looks
up (edit-tool weights, provisioning re-verification), so acquisition and
resolution can never disagree on a path. Standard library only: light enough
for any module to import.
"""

import os
from typing import Optional

# Single-file artifacts share one folder per type.
_SHARED_SUBDIR = {
    "checkpoint": "checkpoints",
    "lora": "loras",
    "vae": "vaes",
    "embedding": "embeddings",
    "annotator": "annotators",
}

# Diffusers-format pipelines live under diffusers/<id>/.
_DIFFUSERS_TYPES = frozenset({"diffusers-pipeline", "motion-adapter"})

# Multi-file repos (and the edit-model and text-embedder single files) get a
# folder per record id under their type, so two records can never collide on
# config.json. Matches registry._is_present, which expects <type>/<id>/.
_PER_ID_TYPES = frozenset({"controlnet", "ip-adapter", "edit-model", "text-embedder"})

# A direct-URL file's extension tracks its format: a pickle is never named
# .safetensors (the indexer's header parse and the convert flow rely on it).
_FORMAT_EXTENSIONS = {"pickle": ".ckpt", "onnx": ".onnx"}


def target_dir(models_dir: str, record_id: str, artifact_type: Optional[str]) -> str:
    """The folder a record's files are downloaded into."""
    kind = artifact_type or "checkpoint"
    if kind in _DIFFUSERS_TYPES:
        return os.path.join(models_dir, "diffusers", record_id)
    if kind in _PER_ID_TYPES:
        return os.path.join(models_dir, kind, record_id)
    return os.path.join(models_dir, _SHARED_SUBDIR.get(kind, "checkpoints"))


def direct_filename(record_id: str, fmt: Optional[str]) -> str:
    """On-disk name of a direct-URL single file: the record id, so the
    indexer and registry key it the same way as hub single files."""
    return f"{record_id}{_FORMAT_EXTENSIONS.get((fmt or 'safetensors').lower(), '.safetensors')}"


def direct_path(
    models_dir: str, record_id: str, artifact_type: Optional[str], fmt: Optional[str]
) -> str:
    """Full path of a direct-URL single file."""
    return os.path.join(
        target_dir(models_dir, record_id, artifact_type), direct_filename(record_id, fmt)
    )
