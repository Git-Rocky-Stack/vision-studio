"""GHSA-rr9w-vmjp-9cg9 stays out of reach while Pillow has no fix.

The advisory is in Pillow's ``ImageMath`` (integer division and modulo by
``INT32_MIN / -1`` raise a hardware exception). Every Pillow release up to
13.0.0 carries it and none fixes it, so the PR gate's pip-audit ignores it on
one condition, recorded in docs/dependency-security.md: the backend never
calls ``ImageMath``. This test is what keeps that condition true.
"""
from __future__ import annotations

import re
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
SKIP_DIRS = {"tests", "venv", ".venv", "__pycache__", "build", "dist"}
IMAGEMATH = re.compile(r"\bImageMath\b")


def _backend_sources():
    for path in BACKEND.rglob("*.py"):
        if SKIP_DIRS.intersection(path.relative_to(BACKEND).parts):
            continue
        yield path


def test_scan_finds_backend_sources():
    names = {p.relative_to(BACKEND).as_posix() for p in _backend_sources()}
    assert "main.py" in names
    assert "edit_tools/service.py" in names


def test_backend_never_uses_imagemath():
    offenders = [
        p.relative_to(BACKEND).as_posix()
        for p in _backend_sources()
        if IMAGEMATH.search(p.read_text(encoding="utf-8", errors="replace"))
    ]
    assert offenders == [], (
        "ImageMath is reachable while GHSA-rr9w-vmjp-9cg9 has no fix: "
        f"{offenders}. Remove the call, or drop the pip-audit ignore once Pillow ships a fix."
    )
