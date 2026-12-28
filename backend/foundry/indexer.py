"""Library tree indexer (Model Foundry M3, spec 4.1/4.3/4.5).

Walks one root, types artifacts (header trumps layout hint), computes quick
identity, and keeps (mtime_ns, size) signatures so unchanged files are never
re-read on subsequent scans.
"""

import hashlib
import os
from dataclasses import dataclass
from typing import Dict, Iterable, List, Optional, Tuple

from foundry.architecture import (
    checkpoint_family,
    family_capability,
    lora_family,
    pipeline_folder_family,
)
from foundry.classifier import indexed_tier
from foundry.identity import quick_identity
from foundry.library_roots import layout_type_for
from foundry.model_record import ModelRecord
from foundry.safetensors_header import (
    HeaderError,
    classify_safetensors,
    detect_diffusers_dir,
    read_safetensors_header,
)

# signature dict: normalized path ->
#   [mtime_ns, size, artifact_type, identity, tier, tier_reason, family]
# Shorter entries come from versions that stored no family (4.0.4 and earlier):
# their identity is reused, the header is read once more, and they are persisted
# in the 7-entry form.
_SIGNATURE_LENGTH = 7
Signatures = Dict[str, List]


@dataclass
class IndexedArtifact:
    path: str
    artifact_type: str
    identity: str
    size_bytes: int
    mtime_ns: int
    root_id: str
    base_architecture: str = "unknown"
    # Post-index tier verdict (spec 5.2); None means "not yet classified"
    # (hand-built artifacts), resolved lazily by artifact_to_record.
    tier: Optional[str] = None
    tier_reason: Optional[str] = None


def _dir_identity(dirpath: str) -> str:
    """Content-sensitive identity for a diffusers dir: identical pipelines in
    two roots merge (dedup); different pipelines sharing a dirname do not."""
    index_path = os.path.join(dirpath, "model_index.json")
    try:
        with open(index_path, "rb") as handle:
            digest = hashlib.sha256(handle.read()).hexdigest()[:16]
    except OSError:
        # Unreadable index: fall back to a per-path identity (no cross-root merge).
        digest = hashlib.sha256(
            os.path.normcase(os.path.normpath(dirpath)).encode("utf-8")
        ).hexdigest()[:16]
    return f"dir:{os.path.basename(dirpath)}:{digest}"


def _classify_file(path: str, layout_hint: str, relative: str) -> Tuple[str, Optional[str]]:
    """(artifact_type, family) from ONE header read."""
    try:
        header = read_safetensors_header(path)
    except HeaderError:
        header = {}
    artifact_type = classify_safetensors(header)
    if artifact_type == "unknown":  # the header is the authority (seed test 11)
        artifact_type = layout_type_for(layout_hint, relative) or "unknown"
    detect = {"checkpoint": checkpoint_family, "lora": lora_family}.get(artifact_type)
    return artifact_type, detect(header) if detect else None


def scan_tree(
    root_path: str,
    layout_hint: str,
    root_id: str,
    signatures: Signatures,
    excluded_top_level_dirs: Iterable[str] = (),
) -> Tuple[List[IndexedArtifact], Signatures]:
    """Index one root. Returns (artifacts, next_signatures).

    ``excluded_top_level_dirs`` names folders directly under ``root_path``
    that are never walked (the app tree's own state/caches and non-diffusion
    artifacts such as the retrieval embedder, which are not library models).

    Full-length signature hits never re-read a header; shorter ones (older
    versions) are typed again once.
    """
    artifacts: List[IndexedArtifact] = []
    next_signatures: Signatures = {}
    if not os.path.isdir(root_path):
        return artifacts, next_signatures

    excluded = set(excluded_top_level_dirs)
    for dirpath, dirnames, filenames in os.walk(root_path):
        if excluded and dirpath == root_path:
            dirnames[:] = [name for name in dirnames if name not in excluded]
        if detect_diffusers_dir(dirpath):
            try:
                stat = os.stat(dirpath)
            except OSError:
                dirnames[:] = []  # pruning a vanished dir is still safe
                continue
            identity = _dir_identity(dirpath)
            # Not persisted: a directory has no stable file-level cache key, so
            # its two small JSON files are read on every scan.
            family, safe = pipeline_folder_family(dirpath)
            if family is not None and not safe:
                dir_tier, dir_tier_reason = "experimental", f"diffusers {family} folder without safetensors weights"
            else:
                dir_tier, dir_tier_reason, _ = indexed_tier("diffusers-pipeline", family)
            artifacts.append(
                IndexedArtifact(
                    path=dirpath,
                    artifact_type="diffusers-pipeline",
                    identity=identity,
                    size_bytes=0,
                    mtime_ns=stat.st_mtime_ns,
                    root_id=root_id,
                    base_architecture=family or "unknown",
                    tier=dir_tier,
                    tier_reason=dir_tier_reason,
                )
            )
            dirnames[:] = []  # do not descend into pipeline component folders
            continue
        for filename in filenames:
            if not filename.endswith(".safetensors"):
                continue
            path = os.path.join(dirpath, filename)
            key = os.path.normcase(os.path.normpath(path))
            try:
                stat = os.stat(path)
            except OSError:
                continue
            cached = signatures.get(key)
            unchanged = cached and cached[0] == stat.st_mtime_ns and cached[1] == stat.st_size
            if unchanged and len(cached) >= _SIGNATURE_LENGTH:
                artifact_type, identity, tier, tier_reason, family = cached[2:_SIGNATURE_LENGTH]
            else:
                identity = cached[3] if unchanged else quick_identity(path)
                artifact_type, family = _classify_file(path, layout_hint, os.path.relpath(path, root_path))
                tier, tier_reason, _ = indexed_tier(artifact_type, family)
            next_signatures[key] = [
                stat.st_mtime_ns,
                stat.st_size,
                artifact_type,
                identity,
                tier,
                tier_reason,
                family,
            ]
            artifacts.append(
                IndexedArtifact(
                    path=path,
                    artifact_type=artifact_type,
                    identity=identity,
                    size_bytes=stat.st_size,
                    mtime_ns=stat.st_mtime_ns,
                    root_id=root_id,
                    base_architecture=family or "unknown",
                    tier=tier,
                    tier_reason=tier_reason,
                )
            )
    return artifacts, next_signatures


def _app_model_id(path: str, app_paths: Dict[str, str]) -> Optional[str]:
    """The catalog id whose install holds ``path`` (keys are normcased paths)."""
    current = os.path.normcase(os.path.normpath(path))
    while current:
        if current in app_paths:
            return app_paths[current]
        parent = os.path.dirname(current)
        if parent == current:
            return None
        current = parent
    return None


def artifact_to_record(
    artifact: IndexedArtifact,
    filename_reconciliation: Dict[str, str],
    app_paths: Optional[Dict[str, str]] = None,
) -> ModelRecord:
    """IndexedArtifact -> ModelRecord (spec 4.6 reconciliation rules).

    A filename matching a verified single-file artifact reconciles to that
    catalog id (closing the M1 flat-file presence TODO); anything else becomes
    a stable `local-<hash16>` experimental record.
    """
    filename = os.path.basename(artifact.path)
    catalog_id = _app_model_id(artifact.path, app_paths or {}) or filename_reconciliation.get(filename)
    if catalog_id is not None:
        record_id = catalog_id
    else:
        digest = artifact.identity.split(":")[-1]
        record_id = f"local-{digest}"
    if artifact.tier is not None and artifact.tier_reason is not None:
        tier, tier_reason = artifact.tier, artifact.tier_reason
    else:
        tier, tier_reason, _ = indexed_tier(artifact.artifact_type, artifact.base_architecture)
    return ModelRecord(
        id=record_id,
        name=os.path.splitext(filename)[0],
        artifact_type=artifact.artifact_type,
        capability=family_capability(artifact.base_architecture),
        base_architecture=artifact.base_architecture,
        source="linked",
        size=_human_size(artifact.size_bytes),
        status="ready",
        tier=tier,
        tier_reason=tier_reason,
        quality="local",
        description="Indexed from a linked library root.",
        locations=[artifact.path],
        identity=artifact.identity,
        library_root_id=artifact.root_id,
    )


def _human_size(size_bytes: int) -> str:
    if size_bytes <= 0:
        return "Unknown"
    value = float(size_bytes)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if value < 1024 or unit == "TB":
            return f"{value:.1f} {unit}" if unit != "B" else f"{int(value)} B"
        value /= 1024
    return "Unknown"
