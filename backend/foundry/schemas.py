"""Pydantic schema mirroring ModelRecord for FastAPI response_model."""

import re
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from foundry.licenses import classify_license


class ModelRecordSchema(BaseModel):
    id: str
    name: str
    artifact_type: str
    capability: str
    base_architecture: str
    source: str
    repo_id: Optional[str] = None
    revision: Optional[str] = None  # commit sha pinned at classification; None = unpinned
    aux_repo_id: Optional[str] = None
    size: str = "Unknown"
    # Lifecycle: ready | downloading | error | not_found | queued | verifying | paused | cancelled
    status: str = "not_found"
    tier: str = "verified"
    quality: str = "balanced"
    runtime: str = "local"
    hardware_class: str = "unknown"
    vram: str = "Unknown"
    description: str = ""
    license: Optional[str] = None
    # foundry/licenses.py category of `license` (permissive | openrail |
    # stability-community | non-commercial | unknown), so a card can mark a
    # non-commercial model. Derived, never read from the payload.
    license_category: str = "unknown"
    gated: bool = False
    locations: List[str] = []
    identity: Optional[str] = None
    availability: str = "available"
    library_root_id: Optional[str] = None
    tier_reason: Optional[str] = None
    format: Optional[str] = None
    trust_remote_code: bool = False
    nsfw: bool = False
    download_url: Optional[str] = None
    sha256: Optional[str] = None
    # Dependency graph + calibrated hardware budget (M5)
    companions: List[str] = []
    measured_vram_bytes: Optional[int] = None

    @field_validator("sha256")
    @classmethod
    def _validate_sha256(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not re.fullmatch(r"[0-9a-f]{64}", v):
            raise ValueError("sha256 must be a 64-character lowercase hex string")
        return v

    @model_validator(mode="after")
    def _derive_license_category(self) -> "ModelRecordSchema":
        self.license_category = classify_license(self.license).category
        return self


class DownloadJobSchema(BaseModel):
    # model_config silences pydantic v2's "model_" protected-namespace warning;
    # the API contract requires the field be named model_id.
    model_config = {"protected_namespaces": ()}

    model_id: str
    status: str  # queued | downloading | paused | verifying | ready | error | cancelled
    progress: float = 0.0
    speed: float = 0.0
    eta: Optional[float] = None
    total_bytes: int = 0
    error: Optional[str] = None
    gate_url: Optional[str] = None


class ProvisionModelSchema(BaseModel):
    """One row of the first-run auto-provisioning status (#34 installer PR2)."""

    id: str
    name: str
    license: Optional[str] = None
    attribution: Optional[str] = None
    # Catalog estimate (legacy); size_bytes is the exact pinned footprint.
    approx_bytes: int = 0
    size_bytes: int = 0
    # K3 first-run tier: "core" (small essential set) | "extended".
    tier: Literal["core", "extended"] = "extended"
    # Registry weight format (pickle/safetensors/onnx); None when unknown. The
    # first-run disclosure derives the informed-auto-consent list from this.
    format: Optional[str] = None
    # Needs an HF account: gated upstream and not hosted on our own server.
    gated: bool = False
    # A runtime artifact (the AI Director embedder) that downloads with the
    # set but is never listed in the model library; model counts leave it out.
    manifest_only: bool = False
    # Downloads with the full install from its upstream but its license allows
    # non-commercial use only (provision-overrides.json non_commercial_auto,
    # today the OpenPose annotator). The install screens label it.
    non_commercial: bool = False
    # Canonical URL of the license's full text (foundry/licenses.py); None
    # when the license is unknown.
    license_url: Optional[str] = None
    # ready | missing | queued | downloading | paused | verifying | error | cancelled
    status: str
    progress: float = 0.0
    error: Optional[str] = None
    gate_url: Optional[str] = None


class ProvisionAggregateSchema(BaseModel):
    """Byte-weighted aggregate over a set of models (whole set or one tier)."""

    overall_progress: float
    total_bytes: int
    present_bytes: int
    remaining_bytes: int
    speed: float = 0.0
    eta: Optional[float] = None
    total_count: int
    ready_count: int
    active_count: int
    error_count: int
    complete: bool


class ProvisionReverifySchema(BaseModel):
    """Background integrity re-hash of present copies (B1: off the event loop)."""

    state: Literal["idle", "running", "done", "error"] = "idle"
    checked_bytes: int = 0
    total_bytes: int = 0
    corrupt: List[str] = []
    error: Optional[str] = None


class ProvisionStartRequest(BaseModel):
    """K3: optional body of POST /api/models/provision/start.

    ``model_ids`` scopes the run to a subset of the manifest auto-set (each id
    must be a member, else 400); omitted or empty provisions every model.
    """

    model_ids: Optional[List[str]] = Field(default=None, max_length=256)


class ProvisionStatusSchema(ProvisionAggregateSchema):
    """Aggregate + per-model snapshot of comprehensive auto-provisioning.

    ``schema_version`` (not ``schema``) avoids shadowing pydantic's reserved
    ``BaseModel.schema`` classmethod. ``tiers`` carries the same aggregate per
    tier so the first-run screen can show "core ready" independently of the
    extended set.
    """

    schema_version: int
    attribution: Optional[str] = None
    tiers: Dict[str, ProvisionAggregateSchema] = {}
    reverify: ProvisionReverifySchema = ProvisionReverifySchema()
    models: List[ProvisionModelSchema] = []


class LibraryRootSchema(BaseModel):
    id: str
    path: str
    layout_hint: str
    added_at: str


class DetectedRootSchema(BaseModel):
    path: str
    layout_hint: str


class ScanResultSchema(BaseModel):
    records_indexed: int
    warnings: List[str] = []


class ConsentRequestSchema(BaseModel):
    model_config = {"protected_namespaces": ()}

    model_id: str
    # pickle | trust_remote_code. Granting trust_remote_code is refused (422
    # remote-code-unsupported); revoking an older grant is allowed.
    kind: str
    granted: bool


class ConsentStateSchema(BaseModel):
    model_config = {"protected_namespaces": ()}

    model_id: str
    pickle: bool
    trust_remote_code: bool


class SearchResultSchema(BaseModel):
    # DELIBERATE omission: SearchResult's download_url/sha256 are server-side
    # acquisition data carried on the transient ModelRecord, never in browse
    # responses. Pydantic's extra='ignore' silently drops them at
    # SearchResultSchema(**asdict(result)) - keep it that way.
    id: str
    source: str
    name: str
    repo_id: Optional[str] = None
    tier: str
    tier_reason: str
    artifact_type: str = "diffusers-pipeline"
    base_architecture: str = "unknown"
    capability: str = "image"
    downloads: int = 0
    likes: int = 0
    author: Optional[str] = None
    license: Optional[str] = None
    gated: bool = False
    nsfw: bool = False
    format: Optional[str] = None
    trust_remote_code: bool = False
    size: str = "Unknown"
    tags: List[str] = []


class SearchResponseSchema(BaseModel):
    source: str
    query: str
    page: int
    results: List[SearchResultSchema] = []
    offline: bool = False
    warning: Optional[str] = None


class ConvertResultSchema(BaseModel):
    model_config = {"protected_namespaces": ()}

    model_id: str
    safetensors_path: str
    tensor_count: int


class HardwareProfileSchema(BaseModel):
    """Mirror of foundry.hardware.HardwareProfile (spec 6.1)."""

    gpu_available: bool
    gpu_name: Optional[str] = None
    vram_total_bytes: int = 0
    vram_free_bytes: int = 0
    compute_major: int = 0
    compute_minor: int = 0
    cuda_version: Optional[str] = None
    torch_available: bool = False
    system_ram_total_bytes: int = 0
    system_ram_available_bytes: int = 0
    disk_free_bytes: int = 0
    gpu_unsupported_reason: Optional[str] = Field(
        default=None,
        description=(
            "Set when an NVIDIA GPU is present but this build has no CUDA "
            "kernels for it (older than compute capability 7.5); generation "
            "then runs on the CPU. Null otherwise."),
    )


class VramEstimateSchema(BaseModel):
    """Mirror of foundry.fit.VramEstimate (spec 6.2)."""

    weight_bytes: int
    activation_bytes: int
    runtime_bytes: int
    total_bytes: int
    basis: str  # measured | estimated


class RuntimePlanSchema(BaseModel):
    """Mirror of foundry.runtime_resolver.RuntimePlan (spec 6.4).

    A refusal is an informational 200 payload, never a 4xx/5xx: preflight
    answers 'will this load here, and why not' - that answer is the product.
    """

    model_config = {"protected_namespaces": ()}

    pipeline_class: Optional[str] = None
    precision: Optional[str] = None
    offload: bool = False
    vae_tiling: bool = False
    attention_slicing: bool = False
    single_file: bool = False
    config_catalog_id: Optional[str] = None
    vram_plan: Optional[VramEstimateSchema] = None
    fit: Optional[str] = None  # fits | fits-with-offload | over-budget | cpu-only
    missing_components: List[str] = []
    fallback_ladder: List[str] = []
    readiness: str = ""
    refusal: Optional[str] = None
