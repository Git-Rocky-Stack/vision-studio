"""POST /api/generate/image/batch queues a whole batch in one request.

The single-image route is limited to 10 calls a minute, so a batch submitted
prompt by prompt failed on its 11th prompt and stranded the jobs already
queued. The batch route pre-flights every item first and queues all or none.

Integration tier (the _api.py suffix disables the local-auth middleware). The
background worker is stubbed out: these tests assert queueing, not generation.
"""
import pathlib
import sys

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import pytest

MASK = {"type": "rectangle", "points": [{"x": 0, "y": 0}],
        "bounds": {"x": 0, "y": 0, "width": 8, "height": 8}}


@pytest.fixture(autouse=True)
def _tmp_path_is_an_allowed_media_root(tmp_path, monkeypatch):
    monkeypatch.setenv("VISION_STUDIO_MEDIA_ROOTS", str(tmp_path))


class _Registry:
    def get_record(self, model_id):
        if model_id.startswith(("controlnet-", "annotator-", "ip-adapter-")):
            return {"id": model_id, "name": model_id, "status": "ready"}
        return {"id": model_id, "base_architecture": "sd15", "status": "ready"}


@pytest.fixture
def harness(monkeypatch):
    from fastapi.testclient import TestClient

    import main as main_module

    started = []

    async def _record(job_id, request):
        started.append((job_id, request.prompt))

    monkeypatch.setattr(main_module, "model_registry", _Registry())
    monkeypatch.setattr(main_module, "process_image_generation", _record)
    return TestClient(main_module.app), main_module, started


def test_queues_every_prompt_in_order_in_one_request(harness):
    client, main_module, started = harness
    prompts = [f"prompt {n}" for n in range(12)]

    response = client.post("/api/generate/image/batch", json={
        "requests": [{"prompt": prompt, "steps": 4} for prompt in prompts],
    })

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "pending"
    assert len(body["job_ids"]) == 12
    assert len(set(body["job_ids"])) == 12
    assert started == list(zip(body["job_ids"], prompts))
    for job_id in body["job_ids"]:
        job = main_module.job_manager.get_job(job_id)
        assert job is not None and job.type == "image"
        assert job.params["steps"] == 4


def test_a_refused_item_names_its_position_and_queues_nothing(harness, tmp_path):
    client, main_module, started = harness
    before = len(main_module.job_manager.list_jobs(limit=10_000))
    guided = {
        "prompt": "a castle",
        "model": "sd-1-5",
        "controlnet": [{
            "layer_id": "c1", "layer_name": "Edges",
            "source_path": str(tmp_path / "gone.png"),
            "preprocessor": "canny", "strength": 1.0,
            "start_step": 0.0, "end_step": 1.0, "mask": MASK,
        }],
    }

    response = client.post("/api/generate/image/batch", json={
        "requests": [{"prompt": "first"}, guided, {"prompt": "third"}],
    })

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["error_code"] == "guided-source-missing"
    assert detail["message"].startswith("Prompt 2: ")
    assert "gone.png" in detail["message"] and str(tmp_path) not in detail["message"]
    assert started == []
    assert len(main_module.job_manager.list_jobs(limit=10_000)) == before


@pytest.mark.parametrize("count", [0, 501])
def test_batch_size_is_bounded(harness, count):
    client, _main, started = harness
    response = client.post("/api/generate/image/batch", json={
        "requests": [{"prompt": "x"}] * count,
    })
    assert response.status_code == 422
    assert started == []
