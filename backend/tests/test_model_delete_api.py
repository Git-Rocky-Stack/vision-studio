"""DELETE /api/models/{id}: evict cached pipelines, delete off the event loop,
then re-index the Foundry so the registry stops reporting the files.

Integration tier (the _api.py suffix disables the local-auth middleware).
"""
import pathlib
import sys
from unittest import mock

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))


class _Generator:
    def __init__(self, calls, name, fail=False):
        self.calls, self.name, self.fail = calls, name, fail

    def unload_model(self, model_id):
        self.calls.append((self.name, model_id))
        if self.fail:
            raise RuntimeError("wedged")


def _client(monkeypatch, deleted=True, scan=None, image_fail=False, record=None, models_dir=None):
    from fastapi.testclient import TestClient

    import main as main_module

    calls = []

    async def fake_delete(model_id):
        calls.append(("delete", model_id))
        return deleted

    monkeypatch.setattr(main_module, "direct_generator", _Generator(calls, "image", image_fail))
    monkeypatch.setattr(main_module, "direct_video_generator", _Generator(calls, "video"))
    monkeypatch.setattr(main_module.model_manager, "delete_model", fake_delete)
    monkeypatch.setattr(main_module.model_registry, "get_record", lambda _id: record)
    if models_dir is not None:
        monkeypatch.setattr(main_module, "MODELS_DIR", str(models_dir))
    monkeypatch.setattr(main_module.index_service, "scan",
                        scan or (lambda: calls.append(("scan",))))
    return TestClient(main_module.app), calls


def test_delete_evicts_both_generators_then_deletes_then_rescans(monkeypatch):
    client, calls = _client(monkeypatch)

    response = client.delete("/api/models/sdxl")

    assert response.status_code == 200
    assert calls == [("image", "sdxl"), ("video", "sdxl"), ("delete", "sdxl"), ("scan",)]


def test_failed_eviction_still_deletes(monkeypatch):
    client, calls = _client(monkeypatch, image_fail=True)

    assert client.delete("/api/models/sdxl").status_code == 200
    assert ("delete", "sdxl") in calls


def test_failed_rescan_is_not_a_failed_delete(monkeypatch):
    def boom():
        raise OSError("index locked")

    client, calls = _client(monkeypatch, scan=boom)

    assert client.delete("/api/models/sdxl").status_code == 200


def test_missing_model_is_404_and_skips_rescan(monkeypatch):
    client, calls = _client(monkeypatch, deleted=False)

    response = client.delete("/api/models/ghost")

    assert response.status_code == 404
    assert response.json()["detail"]["error_code"] == "model-not-installed"
    assert ("scan",) not in calls


def test_model_manager_removes_files_in_a_worker_thread(tmp_path):
    import asyncio

    from utils.model_manager import ModelManager

    target = tmp_path / "weights"
    target.mkdir()
    (target / "model.safetensors").write_bytes(b"x")
    manager = ModelManager(str(tmp_path / "models"))
    info = mock.MagicMock(local_path=str(target))
    manager.available_models = {"m": info}

    with mock.patch("utils.model_manager.asyncio.to_thread",
                    wraps=asyncio.to_thread) as to_thread:
        assert asyncio.run(manager.delete_model("m")) is True

    to_thread.assert_called_once()
    assert not target.exists()
    assert info.local_path is None


def _app_record(*locations):
    return {"id": "local-abc", "source": "linked", "library_root_id": "__app__",
            "locations": [str(location) for location in locations]}


def test_an_app_managed_file_is_removed_from_the_models_dir(monkeypatch, tmp_path):
    weights = tmp_path / "checkpoints" / "found.safetensors"
    weights.parent.mkdir()
    weights.write_bytes(b"x")
    client, calls = _client(monkeypatch, record=_app_record(weights), models_dir=tmp_path)

    response = client.delete("/api/models/local-abc")

    assert response.status_code == 200
    assert not weights.exists()
    assert weights.parent.exists()
    assert ("delete", "local-abc") not in calls
    assert calls[-1] == ("scan",)


def test_a_user_library_record_is_still_refused(monkeypatch, tmp_path):
    weights = tmp_path / "found.safetensors"
    weights.write_bytes(b"x")
    record = dict(_app_record(weights), library_root_id="root-1")
    client, calls = _client(monkeypatch, record=record, models_dir=tmp_path)

    response = client.delete("/api/models/local-abc")

    assert response.status_code == 409
    assert response.json()["detail"]["error_code"] == "model-is-library-reference"
    assert weights.exists()
    assert calls == []


def test_an_app_record_whose_files_are_gone_is_404(monkeypatch, tmp_path):
    client, calls = _client(monkeypatch, record=_app_record(tmp_path / "gone.safetensors"),
                            models_dir=tmp_path)

    response = client.delete("/api/models/local-abc")

    assert response.status_code == 404
    assert response.json()["detail"]["error_code"] == "model-not-installed"
    assert calls == []


def test_a_held_file_is_a_500_after_the_rest_are_removed_and_reindexed(monkeypatch, tmp_path):
    from utils.model_manager import ModelManager

    held = tmp_path / "held.safetensors"
    free = tmp_path / "free.safetensors"
    held.write_bytes(b"x")
    free.write_bytes(b"x")
    real_remove = ModelManager.remove_local_files

    def remove(location):
        if location.endswith("held.safetensors"):
            raise PermissionError("in use")
        real_remove(location)

    monkeypatch.setattr(ModelManager, "remove_local_files", staticmethod(remove))
    client, calls = _client(monkeypatch, record=_app_record(held, free), models_dir=tmp_path)

    response = client.delete("/api/models/local-abc")

    assert response.status_code == 500
    assert response.json()["detail"]["error_code"] == "model-files-in-use"
    assert held.exists()
    assert not free.exists()
    assert calls[-1] == ("scan",)


def test_app_owned_locations_keeps_only_model_files_inside_the_models_dir(tmp_path):
    from foundry.index_service import app_owned_locations

    models = tmp_path / "models"
    (models / "checkpoints").mkdir(parents=True)
    (models / ".foundry").mkdir()
    weights = models / "checkpoints" / "a.safetensors"
    weights.write_bytes(b"x")
    pipeline = models / "pipe"
    pipeline.mkdir()
    (pipeline / "model_index.json").write_text("{}")
    state = models / ".foundry" / "index_state.json"
    state.write_text("{}")
    outside = tmp_path / "outside.safetensors"
    outside.write_bytes(b"x")

    owned = app_owned_locations(
        [str(weights), str(pipeline), str(models / "checkpoints"), str(models),
         str(state), str(outside), str(models / "missing.safetensors"),
         str(models / "checkpoints" / ".." / ".." / "outside.safetensors")],
        str(models),
    )

    assert owned == [str(weights.resolve()), str(pipeline.resolve())]
