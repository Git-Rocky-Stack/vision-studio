"""ModelRecord - the atomic unit of the Model Foundry registry.

M1 carries identity, classification, origin, and curated routing metadata.
Live download/location/hardware-fit fields are added in later milestones.
"""

import json
import os
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

_OVERRIDES_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "provision-overrides.json")


@dataclass
class ModelRecord:
    # Identity
    id: str
    name: str
    artifact_type: str          # checkpoint | diffusers-pipeline | lora | vae | controlnet | ip-adapter | embedding | motion-adapter | annotator | edit-model
    capability: str             # image | video | edit | inpaint
    base_architecture: str      # flux | sdxl | sd15 | sd35 | ltx | svd | animatediff | unknown
    source: str                 # huggingface | civitai | local | linked

    # Origin
    repo_id: Optional[str] = None
    revision: Optional[str] = None  # commit sha pinned at classification; None = unpinned (resolves to "main" at download)
    aux_repo_id: Optional[str] = None

    # State (M2: 8-value lifecycle status, single-sourced with the TS union)
    size: str = "Unknown"
    status: str = "not_found"   # ready | downloading | error | not_found | queued | verifying | paused | cancelled

    # Compatibility / curation
    tier: str = "verified"      # verified | compatible | experimental
    quality: str = "balanced"   # draft | balanced | pro | experimental | local
    runtime: str = "local"      # local | comfyui | cloud | byom
    hardware_class: str = "unknown"  # laptop | creator | workstation | unknown
    vram: str = "Unknown"

    # Provenance
    description: str = ""
    license: Optional[str] = None
    gated: bool = False

    # Location / index (M3)
    locations: List[str] = field(default_factory=list)
    identity: Optional[str] = None
    availability: str = "available"   # available | unavailable (separate axis from status)
    library_root_id: Optional[str] = None

    # Classification + security (M4)
    tier_reason: Optional[str] = None       # one-line "why this tier" (spec 5.2)
    format: Optional[str] = None            # safetensors | pickle | diffusers | onnx
    trust_remote_code: bool = False         # repo requires running its own code
    nsfw: bool = False                      # CivitAI channel; HF results always False

    # Acquisition provenance (CivitAI direct-URL path, M4)
    download_url: Optional[str] = None
    sha256: Optional[str] = None

    # Dependency graph + calibrated hardware budget (M5)
    companions: List[str] = field(default_factory=list)   # catalog ids required alongside this model
    measured_vram_bytes: Optional[int] = None              # null until calibration harness writes it

    # Acquisition scoping (#34 PR3): explicit repo paths to download. Empty =
    # the full filtered repo file list. Curated in the catalog, so entries are
    # trusted the same way _SINGLE_FILE_FILENAMES entries are.
    files: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


# Legacy id aliases -> canonical catalog ids. Saved projects / jobs that
# reference an old slug resolve here so nothing breaks.
LEGACY_ID_ALIASES: Dict[str, str] = {
    # Pre-foundry direct_generator slug: its hardcoded model_map accepted
    # both "sdxl" and "sdxl-base" for SDXL base (M5 Task 11 retired the map).
    "sdxl": "sdxl-base",
}


def known_licenses() -> Dict[str, str]:
    """Verified upstream licenses that fill catalog gaps, keyed by model id.

    The installer's own source (provision-overrides.json ``known_licenses``,
    read by foundry.provisioning), so the model list and the install screens
    name the same license. Missing or unreadable: no overlay.
    """
    try:
        with open(_OVERRIDES_PATH, "r", encoding="utf-8") as handle:
            return dict(json.load(handle).get("known_licenses") or {})
    except (OSError, ValueError):
        return {}


def load_catalog(path: str) -> Dict[str, "ModelRecord"]:
    """Load verified-catalog.json into ModelRecord objects keyed by id.

    Licenses take the same precedence as the installer's manifest build: a
    verified upstream license (``known_licenses``) first, then the catalog's.
    """
    with open(path, "r", encoding="utf-8") as handle:
        raw = json.load(handle)

    known = known_licenses()
    records: Dict[str, ModelRecord] = {}
    for model_id, entry in raw.items():
        if isinstance(entry, dict) and known.get(model_id):
            entry = {**entry, "license": known[model_id]}
        records[model_id] = ModelRecord(**entry)
    return records
