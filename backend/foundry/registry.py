"""ModelRegistry - the single backend-owned source of truth for the catalog.

M1 responsibilities: load the verified catalog, list/get ModelRecords as
plain dicts (FastAPI-serializable), resolve legacy id aliases, and reconcile
each record's status against what is actually present in the models dir.

M3 adds an indexed layer: records discovered by the IndexService (HF cache,
linked roots, app tree) are merged via apply_index, following the spec 4.6
reconciliation rules.
"""

import copy
import os
from typing import Any, Callable, Container, Dict, List, Optional

from foundry.model_record import LEGACY_ID_ALIASES, ModelRecord, load_catalog
from foundry.pipeline_configs import FLUX_PARTS_ID


class ModelRegistry:
    def __init__(
        self,
        models_dir: str,
        catalog_path: str,
        status_provider: Optional[Callable[[str], Optional[str]]] = None,
        location_provider: Optional[Callable[[str], List[str]]] = None,
    ):
        self.models_dir = models_dir
        self.catalog_path = catalog_path
        self.records: Dict[str, ModelRecord] = load_catalog(catalog_path)
        # Copy so tests/callers can extend without mutating module state.
        self.legacy_aliases: Dict[str, str] = dict(LEGACY_ID_ALIASES)
        # Optional authority for live status (the model_manager in the running
        # app). It knows how flat single-file artifacts are stored and tracks
        # in-flight downloads, which the dir-based check below cannot.
        self._status_provider = status_provider
        # Where the app's own installed copy is (empty while not installed). Known
        # from the install layout, so it needs no scan.
        self._location_provider = location_provider
        # M3: indexed records (HF cache / linked roots / app tree), applied by
        # the IndexService. Keyed by canonical id; replaced wholesale per scan.
        self._indexed: Dict[str, ModelRecord] = {}
        # M4: transient search results (spec 2.3). Lowest-precedence layer -
        # get-able for detail/download but never listed; replaced per search.
        self._transient: Dict[str, ModelRecord] = {}

    # -- public API --------------------------------------------------------
    def list_records(self) -> List[Dict[str, Any]]:
        records = [self._reconciled(record) for record in self.records.values()]
        known = set(self.records.keys())
        records.extend(
            self._reconciled(record)
            for record_id, record in self._indexed.items()
            if record_id not in known
        )
        return records

    def get_record(self, model_id: str) -> Optional[Dict[str, Any]]:
        canonical = self.legacy_aliases.get(model_id, model_id)
        record = (
            self.records.get(canonical)
            or self._indexed.get(canonical)
            or self._transient.get(canonical)
        )
        if record is None:
            return None
        return self._reconciled(record)

    def apply_index(self, indexed: List[ModelRecord]) -> None:
        """Replace the indexed layer (spec 4.6 reconciliation).

        Catalog ids gain locations/identity and report ready while available;
        unknown ids become first-class records; duplicate ids merge locations.
        """
        merged: Dict[str, ModelRecord] = {}
        for record in indexed:
            existing = merged.get(record.id)
            if existing is None:
                # Copy-on-apply: the registry owns its layer. Callers retain
                # their record objects (e.g. for unavailable-root degradation)
                # and must never alias registry-visible state.
                owned = copy.copy(record)
                owned.locations = list(record.locations)
                merged[record.id] = owned
            else:
                for location in record.locations:
                    if location not in existing.locations:
                        existing.locations.append(location)
                # Available if ANY location is available; locations may include
                # currently-unreachable paths (per-location availability is a
                # later milestone).
                if existing.availability == "unavailable" and record.availability == "available":
                    existing.availability = "available"
        self._indexed = merged

    def register_transient(self, records: List[ModelRecord], keep: Container[str] = ()) -> None:
        """Replace the transient search layer (spec 2.3: results merge transiently).

        ``keep`` names the ids with a download job. A queued, paused or failed
        download still needs its record, and the one it has carries the commit
        the download route verified, so a fresh search never replaces it.

        Transient records are get-able and download-able but never listed -
        the search response is their listing surface. They never shadow
        catalog or indexed records and always report not_found until acquired.
        """
        merged = {
            record_id: record for record_id, record in self._transient.items() if record_id in keep
        }
        for record in records:
            if record.id in self.records or record.id in self._indexed or record.id in merged:
                continue
            owned = copy.copy(record)
            owned.locations = list(record.locations)
            owned.status = "not_found"
            merged[record.id] = owned
        self._transient = merged

    def is_transient(self, model_id: str) -> bool:
        """True only for records living in the transient search layer.

        The download boundary uses this to decide which records need a
        full-signal reclassification before consent checks (search verdicts
        come from partial listing data); catalog and indexed records are
        authoritative and must never be reported transient.
        """
        canonical = self.legacy_aliases.get(model_id, model_id)
        return (
            canonical in self._transient
            and canonical not in self.records
            and canonical not in self._indexed
        )

    def update_transient(self, model_id: str, **fields: Any) -> None:
        """Refresh fields on a transient record after full-signal
        reclassification, so the UI and consent checks see the fresh verdict.
        Unknown ids and unknown attributes are safe no-ops."""
        canonical = self.legacy_aliases.get(model_id, model_id)
        record = self._transient.get(canonical)
        if record is None:
            return
        for key, value in fields.items():
            if hasattr(record, key):
                setattr(record, key, value)

    # -- internals ---------------------------------------------------------
    def _reconciled(self, record: ModelRecord) -> Dict[str, Any]:
        data = record.to_dict()
        indexed = self._indexed.get(record.id)
        if indexed is not None and indexed is not record:
            data["locations"] = list(indexed.locations)
            data["identity"] = indexed.identity
            data["availability"] = indexed.availability
            data["library_root_id"] = indexed.library_root_id
        installed = self._location_provider(record.id) if self._location_provider else []
        if installed:
            data["locations"] = list(installed)
        data["status"] = self._live_status(record)
        return data

    def _live_status(self, record: ModelRecord) -> str:
        """Resolve a record's live status.

        Precedence (spec 4.6):
          1. Wired status_provider - authoritative; detects flat single-file
             artifacts and in-flight downloads. It only knows the app's own
             folder, so its not_found yields to a linked checkpoint.
          2. Indexed layer with an available location - reports ready.
          3. On-disk directory check - fallback for catalog-known records.
          4. Indexed entry exists but no available location - not_found.
          5. Catalog default (record.status).
        """
        if self._status_provider is not None:
            provided = self._status_provider(record.id)
            if provided == "not_found" and self._linked_checkpoint(record):
                return "ready"
            if provided:
                return provided
        indexed = self._indexed.get(record.id)
        if indexed is not None and indexed.locations and indexed.availability == "available":
            return "ready"
        # Deliberate precedence: a copy present in the app dir is usable even
        # when an indexed location is currently unavailable.
        if self._is_present(record):
            return "ready"
        if indexed is not None:
            return "not_found"
        return record.status

    def _linked_checkpoint(self, record: ModelRecord) -> bool:
        """True when a file in a linked folder is all this catalog model needs.

        Only checkpoints load from any folder, and FLUX.1 [schnell]'s own file
        lacks the text encoders its install brings for every FLUX model.
        """
        indexed = self._indexed.get(record.id)
        return (
            indexed is not None and indexed.availability == "available"
            and record.artifact_type == "checkpoint" and record.id != FLUX_PARTS_ID
            and any(os.path.isfile(path) for path in indexed.locations)
        )

    def _is_present(self, record: ModelRecord) -> bool:
        """True when the model's expected files exist in models_dir.

        Detection is per-model and precise: diffusers pipelines / motion
        adapters live under diffusers/<id>/; single-file artifacts are matched
        by their typed subdir + id. A stray unrelated file in a typed subdir
        must NOT mark a different model ready. Flat single-file artifacts are
        reconciled by the M3 indexer's filename map; this dir check remains as
        the no-index fallback.
        """
        candidates = []
        if record.artifact_type in {"diffusers-pipeline", "motion-adapter"}:
            candidates.append(os.path.join(self.models_dir, "diffusers", record.id))
        subdir = _ARTIFACT_SUBDIR.get(record.artifact_type)
        if subdir:
            candidates.append(os.path.join(self.models_dir, subdir, record.id))
        for path in candidates:
            if os.path.isdir(path) and os.listdir(path):
                return True
        return False


_ARTIFACT_SUBDIR = {
    "checkpoint": "checkpoints",
    "diffusers-pipeline": "diffusers",
    "motion-adapter": "diffusers",
    "lora": "loras",
    "vae": "vaes",
    "controlnet": "controlnet",
    "ip-adapter": "ip-adapter",
    "embedding": "embeddings",
    "annotator": "annotators",
    "edit-model": "edit-model",
}
