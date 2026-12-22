"""#34 installer PR2: provisioning API endpoints.

Mirrors test_foundry_download_api.py - TestClient(main.app) + mock.patch on the
orchestrator. Stub-CI-safe: no torch, no network (the orchestrator methods are
patched, so no registry/download/manifest traversal runs here).
"""

import pathlib
import sys
import unittest
from unittest import mock

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # type: ignore[import-not-found]
import main  # type: ignore[import-not-found]

client = TestClient(main.app)

_SNAPSHOT = {
    "schema_version": 1,
    "overall_progress": 0.5,
    "total_bytes": 100,
    "present_bytes": 50,
    "remaining_bytes": 50,
    "speed": 0.0,
    "eta": None,
    "total_count": 2,
    "ready_count": 1,
    "active_count": 1,
    "error_count": 0,
    "complete": False,
    "attribution": "Powered by Stability AI",
    "models": [{
        "id": "sd-1-5", "name": "Stable Diffusion 1.5", "license": "creativeml-openrail-m",
        "attribution": None, "approx_bytes": 50, "format": None, "gated": False,
        "status": "ready", "progress": 1.0, "error": None, "gate_url": None,
    }],
}


class ProvisionApiTests(unittest.TestCase):
    def test_status_returns_schema(self):
        with mock.patch.object(main.provision_orchestrator, "status", return_value=_SNAPSHOT):
            response = client.get("/api/models/provision/status")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["schema_version"], 1)
        self.assertEqual(body["total_count"], 2)
        self.assertEqual(body["attribution"], "Powered by Stability AI")
        self.assertEqual(body["models"][0]["id"], "sd-1-5")

    def test_status_route_not_captured_as_model_id(self):
        # Route-ordering guard: /provision/status must resolve to the provision
        # route, never /{model_id}/status with model_id='provision'.
        with mock.patch.object(main.provision_orchestrator, "status", return_value=_SNAPSHOT):
            response = client.get("/api/models/provision/status")
        self.assertEqual(response.status_code, 200)
        self.assertIn("overall_progress", response.json())

    def test_start_returns_202_and_forwards_hf_token(self):
        with mock.patch.object(main.provision_orchestrator, "start", return_value=_SNAPSHOT) as start:
            response = client.post(
                "/api/models/provision/start", headers={"X-HF-Token": "hf_SECRET"})
        self.assertEqual(response.status_code, 202)
        _args, kwargs = start.call_args
        self.assertEqual(kwargs.get("hf_token"), "hf_SECRET")
        self.assertNotIn("hf_SECRET", response.text)  # token never echoed

    def test_start_without_a_body_provisions_everything(self):
        with mock.patch.object(main.provision_orchestrator, "start", return_value=_SNAPSHOT) as start:
            response = client.post("/api/models/provision/start")
        self.assertEqual(response.status_code, 202)
        _args, kwargs = start.call_args
        self.assertFalse(kwargs.get("model_ids"))

    def test_start_forwards_a_model_id_subset(self):
        with mock.patch.object(main.provision_orchestrator, "start", return_value=_SNAPSHOT) as start:
            response = client.post(
                "/api/models/provision/start", json={"model_ids": ["sd-1-5", "sdxl-base"]})
        self.assertEqual(response.status_code, 202)
        _args, kwargs = start.call_args
        self.assertEqual(kwargs.get("model_ids"), ["sd-1-5", "sdxl-base"])

    def test_start_with_an_unknown_model_id_is_400(self):
        from foundry.provision_orchestrator import UnknownProvisionModelsError

        with mock.patch.object(
            main.provision_orchestrator, "start",
            side_effect=UnknownProvisionModelsError(["not-a-model"]),
        ):
            response = client.post(
                "/api/models/provision/start", json={"model_ids": ["not-a-model"]})
        self.assertEqual(response.status_code, 400)
        self.assertIn("not-a-model", response.text)

    def test_status_carries_tier_and_size_bytes_per_model(self):
        response = client.get("/api/models/provision/status")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn("core", body["tiers"])
        self.assertIn("extended", body["tiers"])
        for row in body["models"]:
            self.assertIn(row["tier"], {"core", "extended"})
            self.assertIsInstance(row["size_bytes"], int)

    def test_status_marks_the_entries_the_model_library_never_lists(self):
        # The AI Director embedder downloads with the set but is not a library
        # model; the renderer needs the flag to count models as the Library
        # shows them.
        response = client.get("/api/models/provision/status")
        self.assertEqual(response.status_code, 200)
        flags = {row["id"]: row.get("manifest_only") for row in response.json()["models"]}
        self.assertIs(flags["embedder-all-minilm-l6-v2"], True)
        self.assertIs(flags["sd-1-5"], False)

    def test_status_marks_the_non_commercial_openpose_annotator_with_its_license(self):
        # The full install includes the OpenPose annotator; the install screens
        # must say it is non-commercial and link the CMU license.
        response = client.get("/api/models/provision/status")
        self.assertEqual(response.status_code, 200)
        rows = {row["id"]: row for row in response.json()["models"]}
        openpose = rows["annotator-openpose"]
        self.assertIs(openpose["non_commercial"], True)
        self.assertEqual(openpose["tier"], "extended")
        self.assertEqual(
            openpose["license_url"],
            "https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE",
        )
        self.assertIs(rows["sd-1-5"]["non_commercial"], False)

    def test_pause_dispatches_to_orchestrator(self):
        with mock.patch.object(main.provision_orchestrator, "pause", return_value=_SNAPSHOT) as pause:
            response = client.post("/api/models/provision/pause")
        self.assertEqual(response.status_code, 200)
        pause.assert_called_once()

    def test_cancel_dispatches_to_orchestrator(self):
        with mock.patch.object(main.provision_orchestrator, "cancel", return_value=_SNAPSHOT) as cancel:
            response = client.post("/api/models/provision/cancel")
        self.assertEqual(response.status_code, 200)
        cancel.assert_called_once()

    def test_resume_calls_resume_with_hf_token(self):
        with mock.patch.object(main.provision_orchestrator, "resume", return_value=_SNAPSHOT) as resume:
            response = client.post(
                "/api/models/provision/resume", headers={"X-HF-Token": "hf_TT"})
        self.assertEqual(response.status_code, 200)
        _args, kwargs = resume.call_args
        self.assertEqual(kwargs.get("hf_token"), "hf_TT")

    def test_reverify_calls_reverify_with_hf_token(self):
        with mock.patch.object(main.provision_orchestrator, "reverify", return_value=_SNAPSHOT) as reverify:
            response = client.post(
                "/api/models/provision/reverify", headers={"X-HF-Token": "hf_TT"})
        self.assertEqual(response.status_code, 200)
        _args, kwargs = reverify.call_args
        self.assertEqual(kwargs.get("hf_token"), "hf_TT")

    def test_resume_and_reverify_never_start_the_whole_set(self):
        with mock.patch.object(main.provision_orchestrator, "start") as start, \
                mock.patch.object(main.provision_orchestrator, "resume", return_value=_SNAPSHOT), \
                mock.patch.object(main.provision_orchestrator, "reverify", return_value=_SNAPSHOT):
            client.post("/api/models/provision/resume")
            client.post("/api/models/provision/reverify")
        start.assert_not_called()

    def test_unknown_action_returns_404(self):
        response = client.post("/api/models/provision/frobnicate")
        self.assertEqual(response.status_code, 404)


class _ScopeJob:
    def __init__(self, model_id, status):
        self.model_id, self.status = model_id, status
        self.progress, self.speed, self.error, self.gate_url = 0.0, 0.0, None, None


class _ScopeRegistry:
    def __init__(self, records):
        self._records = records

    def get_record(self, model_id):
        return self._records.get(model_id)


class _ScopeManager:
    def __init__(self, jobs):
        self._jobs = list(jobs)
        self.calls = []

    def list_jobs(self):
        return list(self._jobs)

    def enqueue(self, model_id, token=None):
        self.calls.append(("enqueue", model_id))

    def resume(self, model_id, token=None):
        self.calls.append(("resume", model_id))


class _ScopeConsent:
    def grant(self, model_id, kind, action="grant"):
        pass


class ProvisionControlScopeTests(unittest.TestCase):
    """Resume, Retry and Verify and repair act only on what the user chose.

    The user installed 'chosen' (now paused) and 'failed' (now errored) and
    left 'left-out' out; 'installed' is on disk. Neither control may start a
    download of 'left-out' (review: a Verify and repair after Skip for now
    queued the whole ~230 GB set)."""

    def _orchestrator(self):
        from foundry.provision_orchestrator import ProvisionOrchestrator

        ids = ("chosen", "failed", "left-out", "installed")
        entries = [{"id": mid, "name": mid, "approx_bytes": 1} for mid in ids]
        records = {mid: {"id": mid, "status": "not_found"} for mid in ids}
        records["installed"]["status"] = "ready"
        manager = _ScopeManager([_ScopeJob("chosen", "paused"), _ScopeJob("failed", "error")])
        orchestrator = ProvisionOrchestrator(
            manifest={"schema": 1, "auto_set": entries}, registry=_ScopeRegistry(records),
            download_manager=manager, consent_store=_ScopeConsent(), models_dir="/nonexistent",
        )
        return orchestrator, manager

    def test_resume_never_downloads_a_model_the_user_left_out(self):
        orchestrator, manager = self._orchestrator()
        with mock.patch.object(main, "provision_orchestrator", orchestrator):
            response = client.post("/api/models/provision/resume")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(sorted(manager.calls), [("resume", "chosen"), ("resume", "failed")])

    def test_reverify_never_downloads_a_model_that_is_not_installed(self):
        orchestrator, manager = self._orchestrator()
        with mock.patch.object(main, "provision_orchestrator", orchestrator):
            response = client.post("/api/models/provision/reverify")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["reverify"]["state"], "running")
        self.assertEqual(manager.calls, [])


if __name__ == "__main__":
    unittest.main()
