"""The refusal contract: an allow-listed code the desktop app words itself.

A refusal's ``message`` is for logs and API clients. The app shows its own
copy for a registered ``error_code`` (electron/services/refusalCopy.ts) and a
generic failure for anything else, so an unregistered code is a refusal the
user never sees explained.
"""
import pathlib
import re
import sys

from fastapi import HTTPException

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.refusals import REFUSAL_CODES, refusal, refusal_from  # noqa: E402

# Codes used in bodies the app never shows (internal 500s of the retrieval
# API, which no IPC channel calls).
NOT_SHOWN = {"RETRIEVAL_INGEST_ERROR", "RETRIEVAL_QUERY_ERROR"}

CODE_PATTERNS = (
    re.compile(r'error_code(?:\s*:\s*str)?\s*=\s*"([^"]+)"'),
    re.compile(r'"error_code"\s*:\s*"([^"]+)"'),
    re.compile(r'refusal\(\s*\d+\s*,\s*"([^"]+)"'),
)


def _backend_sources():
    for path in BACKEND_ROOT.rglob("*.py"):
        parts = set(path.relative_to(BACKEND_ROOT).parts)
        if parts & {"tests", "venv", ".venv", "__pycache__"}:
            continue
        yield path


def test_refusal_carries_code_and_message():
    exc = refusal(409, "model-is-library-reference", "Remove its library root instead.")

    assert isinstance(exc, HTTPException)
    assert exc.status_code == 409
    assert exc.detail == {
        "error_code": "model-is-library-reference",
        "message": "Remove its library root instead.",
    }


def test_refusal_from_reads_the_exception_code():
    class Coded(ValueError):
        error_code = "media-outside-allowed-folders"

    exc = refusal_from(Coded("outside the folders"), 400)

    assert exc.status_code == 400
    assert exc.detail == {
        "error_code": "media-outside-allowed-folders",
        "message": "outside the folders",
    }


def test_refusal_from_keeps_plain_text_for_an_uncoded_exception():
    exc = refusal_from(ValueError("unknown layout hint"), 400)

    assert exc.detail == "unknown layout hint"


def test_every_code_the_backend_sends_is_registered():
    used = {}
    for path in _backend_sources():
        text = path.read_text(encoding="utf-8")
        for pattern in CODE_PATTERNS:
            for code in pattern.findall(text):
                used.setdefault(code, path.relative_to(BACKEND_ROOT).as_posix())

    unregistered = {
        code: where for code, where in used.items()
        if code not in REFUSAL_CODES and code not in NOT_SHOWN
    }
    assert unregistered == {}


def test_every_registered_code_is_sent_somewhere():
    used = set()
    for path in _backend_sources():
        text = path.read_text(encoding="utf-8")
        for pattern in CODE_PATTERNS:
            used.update(pattern.findall(text))

    assert REFUSAL_CODES - used == set()
