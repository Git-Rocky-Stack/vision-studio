"""#34 PR2: ControlNet pre-flight 422s through the real endpoint.

Integration tier (the _api.py suffix disables the local-auth middleware via
the conftest fixture). The background worker is stubbed out - these tests
assert the pre-flight boundary, not generation.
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
    # B6: guided source images must resolve inside the allowed media roots.
    # These tests write their sources under tmp_path, so allow it the way the
    # desktop shell allows extra roots.
    monkeypatch.setenv("VISION_STUDIO_MEDIA_ROOTS", str(tmp_path))


class _FakeRegistry:
    """get_record stand-in: family for the gen model, status for CN records."""

    def __init__(self, family="sd15", statuses=None):
        self.family = family
        self.statuses = statuses or {}

    def get_record(self, model_id):
        if model_id.startswith(("controlnet-", "annotator-", "ip-adapter-")):
            return {"id": model_id, "name": model_id,
                    "status": self.statuses.get(model_id, "ready")}
        return {"id": model_id, "base_architecture": self.family, "status": "ready"}


def _client(monkeypatch, registry):
    from fastapi.testclient import TestClient

    import main as main_module

    monkeypatch.setattr(main_module, "model_registry", registry)

    async def _noop(job_id, request):
        return None

    monkeypatch.setattr(main_module, "process_image_generation", _noop)
    return TestClient(main_module.app)


def _cn_request(tmp_path, preprocessor="canny"):
    from PIL import Image

    source = tmp_path / "pose.png"
    Image.new("RGB", (8, 8)).save(source)
    return {
        "prompt": "a castle",
        "model": "sd-1-5",
        "controlnet": [{
            "layer_id": "c1", "layer_name": "Edges", "source_path": str(source),
            "preprocessor": preprocessor, "strength": 1.0,
            "start_step": 0.0, "end_step": 1.0, "mask": MASK,
        }],
    }


def test_controlnet_on_unknown_family_preflights_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="svd"))
    response = client.post("/api/generate/image", json=_cn_request(tmp_path))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-setup-unsupported"
    assert "not supported" in response.json()["detail"]["message"]


def test_controlnet_uninstalled_record_preflights_422(monkeypatch, tmp_path):
    registry = _FakeRegistry(statuses={"controlnet-canny-sd15": "not_found"})
    client = _client(monkeypatch, registry)
    response = client.post("/api/generate/image", json=_cn_request(tmp_path))
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["error_code"] == "guided-model-not-installed"
    assert "controlnet-canny-sd15" in detail["message"] and "Foundry" in detail["message"]


def test_controlnet_missing_source_is_basename_only_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry())
    body = _cn_request(tmp_path)
    body["controlnet"][0]["source_path"] = str(tmp_path / "gone.png")
    response = client.post("/api/generate/image", json=body)
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["error_code"] == "guided-source-missing"
    assert "gone.png" in detail["message"]
    assert str(tmp_path) not in detail["message"]  # never leak filesystem paths


def _inpaint_request(tmp_path, model="sd-1-5", image_name="base.png"):
    from PIL import Image

    base = tmp_path / "base.png"
    Image.new("RGB", (8, 8)).save(base)
    return {"prompt": "a castle", "model": model,
            "inpaint": {"layer_id": "l", "image_path": str(tmp_path / image_name), "mask": MASK}}


def test_inpaint_source_missing_preflights_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry())
    response = client.post("/api/generate/image",
                           json=_inpaint_request(tmp_path, image_name="gone.png"))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-source-missing"


def test_flux_inpaint_without_the_fill_model_preflights_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="flux"))
    response = client.post("/api/generate/image", json=_inpaint_request(tmp_path, model="flux-dev"))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "flux-fill-not-installed"


def test_background_replace_without_u2net_preflights_422(monkeypatch, tmp_path):
    from PIL import Image

    base = tmp_path / "base.png"
    Image.new("RGB", (8, 8)).save(base)
    client = _client(monkeypatch, _FakeRegistry())
    response = client.post("/api/generate/image", json={
        "prompt": "a beach", "model": "sd-1-5", "background_replace": {"image_path": str(base)}})
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "background-weights-not-installed"


def test_controlnet_installed_stack_enqueues(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry())
    response = client.post("/api/generate/image", json=_cn_request(tmp_path))
    assert response.status_code == 200
    assert response.json()["status"] == "pending"


# -- #34 PR3: checkpoint/kind declines + the fit gate ---------------------------

def test_controlnet_on_flux_schnell_preflights_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="flux"))
    body = _cn_request(tmp_path)
    body["model"] = "flux-schnell"
    response = client.post("/api/generate/image", json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-setup-unsupported"
    assert "FLUX.1 [dev]" in response.json()["detail"]["message"]


def test_controlnet_on_flux_dev_enqueues_via_union(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="flux"))
    body = _cn_request(tmp_path)
    body["model"] = "flux-dev"
    response = client.post("/api/generate/image", json=body)
    assert response.status_code == 200
    assert response.json()["status"] == "pending"


def test_controlnet_composition_decline_preflights_422(monkeypatch, tmp_path):
    from PIL import Image

    client = _client(monkeypatch, _FakeRegistry(family="sd35"))
    body = _cn_request(tmp_path)
    body["model"] = "sd3.5-large"
    base = tmp_path / "base.png"
    Image.new("RGB", (8, 8)).save(base)
    body["reference_images"] = [{
        "layer_id": "r1", "layer_name": "Ref", "source_path": str(base),
        "mask": MASK, "strength": 1.0,
    }]
    response = client.post("/api/generate/image", json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-setup-unsupported"
    assert "SD 3.5" in response.json()["detail"]["message"]


def test_over_budget_controlnet_stack_preflights_422(monkeypatch, tmp_path):
    import main as main_module

    client = _client(monkeypatch, _FakeRegistry())
    monkeypatch.setattr(
        main_module, "guided_fit_refusal",
        lambda base_plan, family, profile, **kwargs: "does not fit (estimated basis)")
    response = client.post("/api/generate/image", json=_cn_request(tmp_path))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-stack-too-large"
    assert "does not fit" in response.json()["detail"]["message"]


def test_fit_gate_credits_memory_this_process_already_holds(monkeypatch, tmp_path):
    import main as main_module

    client = _client(monkeypatch, _FakeRegistry())
    seen = {}

    def gate(base_plan, family, profile, **kwargs):
        seen.update(kwargs)
        return None

    monkeypatch.setattr(main_module, "guided_fit_refusal", gate)
    monkeypatch.setattr(main_module, "process_reserved_vram_bytes", lambda: 123_456)
    response = client.post("/api/generate/image", json=_cn_request(tmp_path))
    assert response.status_code == 200
    assert seen.get("reclaimable_bytes") == 123_456


def test_fitting_controlnet_stack_still_enqueues(monkeypatch, tmp_path):
    import main as main_module

    client = _client(monkeypatch, _FakeRegistry())
    monkeypatch.setattr(
        main_module, "guided_fit_refusal",
        lambda base_plan, family, profile, **kwargs: None)
    response = client.post("/api/generate/image", json=_cn_request(tmp_path))
    assert response.status_code == 200


# -- #34 PR4: multi-reference pre-flight ----------------------------------------

def _ref_request(tmp_path, count=2, model="sd-1-5"):
    from PIL import Image

    refs = []
    for index in range(count):
        source = tmp_path / f"ref-{index}.png"
        Image.new("RGB", (8, 8)).save(source)
        refs.append({
            "layer_id": f"r{index}", "layer_name": f"Ref {index}",
            "source_path": str(source), "mask": MASK, "strength": 1.0,
        })
    return {"prompt": "a castle", "model": model, "reference_images": refs}


def test_multi_reference_on_sd35_declines_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="sd35"))
    response = client.post("/api/generate/image",
                           json=_ref_request(tmp_path, model="sd3.5-large"))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-setup-unsupported"
    assert "single image" in response.json()["detail"]["message"]


def test_multi_reference_on_flux_schnell_declines_422(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="flux"))
    response = client.post("/api/generate/image",
                           json=_ref_request(tmp_path, model="flux-schnell"))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-setup-unsupported"
    assert "distilled" in response.json()["detail"]["message"]


def test_multi_reference_missing_adapter_names_the_record(monkeypatch, tmp_path):
    registry = _FakeRegistry(family="sd15",
                             statuses={"ip-adapter-sd15": "not_found"})
    client = _client(monkeypatch, registry)
    response = client.post("/api/generate/image", json=_ref_request(tmp_path))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-model-not-installed"
    assert "ip-adapter-sd15" in response.json()["detail"]["message"]


def test_multi_reference_ready_enqueues(monkeypatch, tmp_path):
    client = _client(monkeypatch, _FakeRegistry(family="sd15"))
    response = client.post("/api/generate/image", json=_ref_request(tmp_path))
    assert response.status_code == 200
    assert response.json()["status"] == "pending"


def test_multi_reference_missing_source_file_422(monkeypatch, tmp_path):
    body = _ref_request(tmp_path)
    body["reference_images"][1]["source_path"] = str(tmp_path / "gone.png")
    client = _client(monkeypatch, _FakeRegistry(family="sd15"))
    response = client.post("/api/generate/image", json=body)
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["error_code"] == "guided-source-missing"
    assert "gone.png" in detail["message"]
    assert str(tmp_path) not in detail["message"]


def test_multi_reference_fit_refusal_422(monkeypatch, tmp_path):
    import main as main_module

    client = _client(monkeypatch, _FakeRegistry(family="sd15"))
    monkeypatch.setattr(main_module, "guided_fit_refusal",
                        lambda base_plan, family, profile, **kwargs:
                            "too big (measured basis)")
    response = client.post("/api/generate/image", json=_ref_request(tmp_path))
    assert response.status_code == 422
    assert response.json()["detail"]["error_code"] == "guided-stack-too-large"
    assert "too big" in response.json()["detail"]["message"]
