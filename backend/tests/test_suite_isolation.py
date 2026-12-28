"""The suite must never run against a developer's own models or outputs.

Tests call the real delete routes. With MODELS_DIR left at its default, a run
deleted a downloaded ControlNet from backend/models. conftest.py points the
app at a scratch folder; this fails if that is ever lost.
"""
import pathlib
import sys
import tempfile

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import main  # noqa: E402


@pytest.mark.parametrize("name", ["MODELS_DIR", "OUTPUT_DIR"])
def test_the_app_under_test_uses_a_scratch_folder(name):
    folder = pathlib.Path(getattr(main, name)).resolve()
    assert folder.is_relative_to(pathlib.Path(tempfile.gettempdir()).resolve())
    assert not folder.is_relative_to(BACKEND_ROOT)


def test_job_history_goes_to_a_scratch_database():
    database = pathlib.Path(main.DATABASE_PATH).resolve()
    assert database.is_relative_to(pathlib.Path(tempfile.gettempdir()).resolve())
    assert not database.is_relative_to(BACKEND_ROOT)


def test_the_model_manager_and_index_use_that_folder():
    scratch = pathlib.Path(main.MODELS_DIR).resolve()
    assert pathlib.Path(main.model_manager.models_dir).resolve() == scratch
    assert pathlib.Path(main._FOUNDRY_STATE_DIR).resolve().is_relative_to(scratch)
