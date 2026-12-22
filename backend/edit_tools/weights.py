"""Foundry-record resolution for the real edit tools (#34 second half).

Weights arrive ONLY as consent-gated Foundry records under
``<models>/edit-model/<record-id>/`` (the download manager's direct-URL
layout). No module here ever downloads anything; missing weights refuse
loudly with the record id so the user knows exactly what to install.
User-facing messages never contain filesystem paths.
"""

from __future__ import annotations

import os
from typing import Any, Callable, Dict, Optional

from foundry.layout import direct_path

RecordResolver = Callable[[str], Optional[Dict[str, Any]]]

class EditModelUnavailable(RuntimeError):
    """Missing runtime dependency or uninstalled weights (user-facing)."""


class EditToolError(RuntimeError):
    """Invalid input or processing failure (user-facing, path-free)."""


class EditCancelled(RuntimeError):
    """The job was cancelled between tiles/faces."""


def require_edit_weights(
    record_id: str,
    resolve_record: RecordResolver,
    models_dir: str,
    label: str,
) -> str:
    """Installed weight-file path for a record, or a loud, honest refusal."""
    record = resolve_record(record_id) or {}
    if record.get("status") != "ready":
        raise EditModelUnavailable(
            f"The {label} weights are not installed - "
            f"install '{record_id}' from the Foundry first."
        )
    # The download manager's own layout, so resolution and acquisition can
    # never disagree on the path.
    path = direct_path(models_dir, record_id, "edit-model", record.get("format"))
    if not os.path.isfile(path):
        raise EditModelUnavailable(
            f"The {label} weights look incomplete on disk - "
            f"reinstall '{record_id}' from the Foundry."
        )
    return path
