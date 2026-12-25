"""Refusals the desktop app can explain to the user.

A refusal is a 4xx (or a deliberate 5xx) whose ``detail`` is
``{"error_code": <code>, "message": <text>}``. The desktop shell never shows
backend text: it shows its own copy for a code listed here
(electron/services/refusalCopy.ts, kept in step by a test on each side) and a
generic failure for anything else. ``message`` is for logs and API clients.

To make a new refusal readable in the app, add its code here and its copy in
refusalCopy.ts, then raise ``refusal(...)`` or an exception carrying
``error_code`` that the route passes to ``refusal_from``.
"""
from __future__ import annotations

from fastapi import HTTPException

REFUSAL_CODES: frozenset[str] = frozenset({
    # Rate limiting (middleware/rate_limit.py puts this one at the top of the body).
    "RATE_LIMITED",
    # Model downloads and trust.
    "pickle-consent-required",
    "remote-code-unsupported",
    "repo-signals-unverifiable",
    "unknown-provision-models",
    # Model removal.
    "model-is-library-reference",
    "model-not-installed",
    "model-files-in-use",
    # Pickle to safetensors conversion.
    "no-pickle-source",
    "already-converted",
    "checkpoint-not-convertible",
    "conversion-unavailable",
    # Library folders.
    "library-root-on-network-share",
    "library-root-not-found",
    # Media the backend reads.
    "media-on-network-share",
    "media-outside-allowed-folders",
    "media-path-invalid",
    "source-not-found",
    "start-frame-invalid",
    "start-frame-too-large",
    # Timeline export destination.
    "export-path-on-network-share",
    "export-folder-missing",
    "export-path-invalid",
    # Guided generation pre-flight.
    "guided-source-missing",
    "guided-model-not-installed",
    "guided-setup-unsupported",
    "guided-stack-too-large",
    "flux-fill-not-installed",
    "background-weights-not-installed",
    # Edit tools.
    "upscale-too-large",
    # ComfyUI graphs.
    "comfy-not-connected",
    "comfy-graph-unsupported",
})


def refusal(status_code: int, error_code: str, message: str) -> HTTPException:
    """The HTTPException for a refusal the app words itself."""
    return HTTPException(
        status_code=status_code,
        detail={"error_code": error_code, "message": message},
    )


def refusal_from(exc: Exception, status_code: int) -> HTTPException:
    """A refusal from an exception that carries ``error_code``.

    An exception without one keeps today's plain-text detail, which the app
    shows as a generic failure.
    """
    error_code = getattr(exc, "error_code", None)
    if isinstance(error_code, str):
        return refusal(status_code, error_code, str(exc))
    return HTTPException(status_code=status_code, detail=str(exc))
