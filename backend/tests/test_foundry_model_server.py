"""Models download from the Vision Studio server first (manifest ``mirror``).

The original host (Hugging Face, GitHub) is the second choice, so a user needs no
account anywhere. Every file is checked against the manifest's sha256, an
interrupted file resumes where it stopped, and a file already on disk is kept.
Fully stubbed: no network.
"""

import asyncio
import hashlib
import os
import pathlib
import sys
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry import download_manager as dm_module  # noqa: E402
from foundry.download_manager import DownloadManager  # noqa: E402
from foundry.registry import ModelRegistry  # noqa: E402
from utils.model_manager import ModelManager  # noqa: E402

CATALOG_PATH = str(BACKEND_ROOT / "foundry" / "verified-catalog.json")
MODEL_ID = "sd-1-5"
BASE_URL = "https://models.vision-studio-x.com/models/sd-1-5"
CHUNK = dm_module._CIVITAI_CHUNK_BYTES
SMALL = b'{"_class_name": "StableDiffusionPipeline"}'
LARGE = bytes(range(256)) * (CHUNK * 3 // 256) + b"tail"


def _file(name, payload):
    return {"name": name, "sha256": hashlib.sha256(payload).hexdigest(), "bytes": len(payload)}


def _stanza(*files, base_url=BASE_URL):
    return {"base_url": base_url, "files": list(files)}


class Server:
    """requests.get double: serves ranges, and can fail or drop a connection."""

    def __init__(self, payloads, status=200, ranges=True, drop_after=(), first_statuses=()):
        self.payloads, self.status, self.ranges = payloads, status, ranges
        self.first_statuses = list(first_statuses)  # answers before the normal ones
        self.drops = list(drop_after)  # chunks served before each drop, in order
        self.requests = []
        self.on_chunk = None

    def __call__(self, url, stream, timeout, allow_redirects, headers=None):
        assert stream is True and allow_redirects is False
        assert "Authorization" not in (headers or {})
        start = int((headers or {}).get("Range", "bytes=0-")[6:-1])
        self.requests.append((url[len(BASE_URL) + 1:], start))
        return self._Response(self, self.payloads.get(url[len(BASE_URL) + 1:], b""), start)

    class _Response:
        def __init__(self, server, payload, start):
            partial = bool(start) and server.ranges
            status = server.first_statuses.pop(0) if server.first_statuses else server.status
            self.status_code = status if status != 200 else (206 if partial else 200)
            self.headers = {}
            self._server, self._body = server, payload[start:] if partial else payload

        def iter_content(self, chunk_size):
            drop = self._server.drops.pop(0) if self._server.drops else None
            for index, start in enumerate(range(0, len(self._body), chunk_size)):
                if index == drop:
                    raise ConnectionError("connection reset")
                if self._server.on_chunk:
                    self._server.on_chunk(index)
                yield self._body[start:start + chunk_size]

        def close(self):
            pass


def _manager(tmp_path, mirror):
    models_dir = str(tmp_path / "models")
    return DownloadManager(
        registry=ModelRegistry(models_dir=models_dir, catalog_path=CATALOG_PATH),
        model_manager=ModelManager(models_dir), models_dir=models_dir,
        mirror_lookup=lambda _id: mirror,
    )


def _run(manager, server, model_id=MODEL_ID, upstream=None, free=10 ** 13, resume=False):
    """One download to its end; ``upstream`` replaces the original host's fetch."""
    upstream = upstream or mock.AsyncMock(side_effect=AssertionError("the original host was contacted"))

    async def go():
        with mock.patch("requests.get", side_effect=server), \
                mock.patch.object(manager, "_download_upstream", upstream), \
                mock.patch.object(dm_module, "_RETRY_DELAYS", (0, 0, 0)), \
                mock.patch("shutil.disk_usage", return_value=mock.Mock(free=free)):
            (manager.resume if resume else manager.enqueue)(model_id)
            await asyncio.gather(*manager._tasks.values(), return_exceptions=True)

    asyncio.run(go())
    return manager._jobs[model_id]


def _checkpoint(tmp_path, name):
    return tmp_path / "models" / "checkpoints" / name


def test_every_file_comes_from_the_server_and_the_original_host_is_not_contacted(tmp_path):
    server = Server({"model_index.json": SMALL, "unet/weights.safetensors": LARGE})
    manager = _manager(tmp_path, _stanza(_file("model_index.json", SMALL), _file("unet/weights.safetensors", LARGE)))
    job = _run(manager, server)
    assert (job.status, job.error, job.progress) == ("ready", None, 1.0)
    assert job.total_bytes == len(SMALL) + len(LARGE)
    assert _checkpoint(tmp_path, "model_index.json").read_bytes() == SMALL
    assert _checkpoint(tmp_path, "unet/weights.safetensors").read_bytes() == LARGE
    assert not list((tmp_path / "models").rglob("*.incomplete"))


def test_a_single_file_from_a_direct_link_comes_from_the_server_too(tmp_path):
    server = Server({"edit-u2net.onnx": SMALL})
    job = _run(_manager(tmp_path, _stanza(_file("edit-u2net.onnx", SMALL))), server, model_id="edit-u2net")
    assert job.status == "ready"
    assert (tmp_path / "models" / "edit-model" / "edit-u2net" / "edit-u2net.onnx").read_bytes() == SMALL


def test_a_dropped_connection_continues_where_it_stopped(tmp_path):
    server = Server({"w.safetensors": LARGE}, drop_after=[2, 1])
    job = _run(_manager(tmp_path, _stanza(_file("w.safetensors", LARGE))), server)
    assert job.status == "ready"
    assert server.requests == [("w.safetensors", 0), ("w.safetensors", 2 * CHUNK), ("w.safetensors", 3 * CHUNK)]
    assert _checkpoint(tmp_path, "w.safetensors").read_bytes() == LARGE


@pytest.mark.parametrize("status", [429, 500, 503, 522])
def test_a_brief_server_error_is_tried_again(tmp_path, status):
    server = Server({"w.safetensors": LARGE}, first_statuses=[status, status])
    job = _run(_manager(tmp_path, _stanza(_file("w.safetensors", LARGE))), server)
    assert (job.status, job.error) == ("ready", None)
    assert len(server.requests) == 3


def test_a_file_larger_than_listed_is_refused_at_once(tmp_path):
    # It used to be fetched, deleted and fetched again for ever.
    server = Server({"w.safetensors": LARGE + b"more"})
    server.on_chunk = lambda _index: len(server.requests) < 4 or pytest.fail("fetched again and again")
    upstream = mock.AsyncMock(side_effect=RuntimeError("offline"))
    job = _run(_manager(tmp_path, _stanza(_file("w.safetensors", LARGE))), server, upstream=upstream)
    assert len(server.requests) == 1
    assert job.status == "error" and "larger than listed" in job.error
    assert not list((tmp_path / "models").rglob("*.incomplete"))


def test_a_cancel_while_waiting_to_try_again_stops_the_download(tmp_path):
    manager = _manager(tmp_path, _stanza(_file("w.safetensors", LARGE)))
    server = Server({"w.safetensors": LARGE}, status=503)
    waits = []

    def wait(_seconds):
        waits.append(1)
        manager.cancel(MODEL_ID)

    async def go():
        with mock.patch("requests.get", side_effect=server), mock.patch("time.sleep", wait), \
                mock.patch.object(dm_module, "_RETRY_DELAYS", (60, 60, 60)):
            manager.enqueue(MODEL_ID)
            await asyncio.gather(*manager._tasks.values(), return_exceptions=True)

    asyncio.run(go())
    assert manager._jobs[MODEL_ID].status == "cancelled"
    assert len(waits) == len(server.requests) == 1


def test_a_missing_file_is_not_asked_for_again(tmp_path):
    server = Server({}, status=404)
    _run(_manager(tmp_path, _stanza(_file("w.json", SMALL))), server, upstream=mock.AsyncMock(return_value=[]))
    assert len(server.requests) == 1


def test_resuming_needs_room_for_the_rest_of_the_file_only(tmp_path):
    partial = _checkpoint(tmp_path, "w.safetensors.incomplete")
    partial.parent.mkdir(parents=True)
    partial.write_bytes(LARGE[:2 * CHUNK])
    rest = len(LARGE) - 2 * CHUNK
    job = _run(_manager(tmp_path, _stanza(_file("w.safetensors", LARGE))), Server({"w.safetensors": LARGE}),
               free=dm_module._DISK_HEADROOM_BYTES + rest)
    assert (job.status, job.error) == ("ready", None)


def test_a_server_that_ignores_ranges_starts_the_file_again(tmp_path):
    server = Server({"w.safetensors": LARGE}, ranges=False, drop_after=[2])
    job = _run(_manager(tmp_path, _stanza(_file("w.safetensors", LARGE))), server)
    assert (job.status, job.progress) == ("ready", 1.0)
    assert _checkpoint(tmp_path, "w.safetensors").read_bytes() == LARGE


def test_a_paused_download_resumes_from_its_partial_file(tmp_path):
    server = Server({"w.safetensors": LARGE})
    manager = _manager(tmp_path, _stanza(_file("w.safetensors", LARGE)))
    server.on_chunk = lambda index: manager.pause(MODEL_ID) if index == 2 else None
    assert _run(manager, server).status == "paused"
    assert _checkpoint(tmp_path, "w.safetensors.incomplete").stat().st_size == 2 * CHUNK
    server.on_chunk = None
    assert _run(manager, server, resume=True).status == "ready"
    assert server.requests[-1] == ("w.safetensors", 2 * CHUNK)
    assert _checkpoint(tmp_path, "w.safetensors").read_bytes() == LARGE


def test_cancel_removes_the_partial_file(tmp_path):
    server = Server({"w.safetensors": LARGE})
    manager = _manager(tmp_path, _stanza(_file("w.safetensors", LARGE)))
    server.on_chunk = lambda index: manager.cancel(MODEL_ID) if index == 1 else None
    assert _run(manager, server).status == "cancelled"
    assert not list((tmp_path / "models").rglob("*.incomplete"))


def test_a_complete_file_on_disk_is_kept_and_a_wrong_one_is_replaced(tmp_path):
    for name, payload in (("good.safetensors", LARGE), ("bad.json", b"x" * len(SMALL))):
        path = _checkpoint(tmp_path, name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)
    server = Server({"good.safetensors": LARGE, "bad.json": SMALL})
    job = _run(_manager(tmp_path, _stanza(_file("good.safetensors", LARGE), _file("bad.json", SMALL))), server)
    assert (job.status, job.progress) == ("ready", 1.0)
    assert [name for name, _start in server.requests] == ["bad.json"]
    assert _checkpoint(tmp_path, "bad.json").read_bytes() == SMALL


@pytest.mark.parametrize("server", [
    Server({}, status=503), Server({"w.json": b"y" * len(SMALL)}), Server({"w.json": SMALL[:-3]}),
], ids=["unavailable", "wrong bytes", "short file"])
def test_the_original_host_is_used_when_the_server_cannot_deliver(tmp_path, server):
    upstream = mock.AsyncMock(return_value=[])
    job = _run(_manager(tmp_path, _stanza(_file("w.json", SMALL))), server, upstream=upstream)
    assert job.status == "ready"
    upstream.assert_awaited_once()
    assert not _checkpoint(tmp_path, "w.json").exists()


def test_when_both_fail_the_error_names_both(tmp_path):
    upstream = mock.AsyncMock(side_effect=ConnectionError("hub unreachable"))
    job = _run(_manager(tmp_path, _stanza(_file("w.json", SMALL))), Server({}, status=503), upstream=upstream)
    assert job.status == "error"
    assert "HTTP 503" in job.error and "hub unreachable" in job.error


def test_a_hosted_model_never_asks_for_a_hugging_face_sign_in(tmp_path):
    refused = Exception("HTTP 401")
    refused.response = mock.Mock(status_code=401)
    job = _run(_manager(tmp_path, _stanza(_file("w.json", SMALL))), Server({}, status=503),
               upstream=mock.AsyncMock(side_effect=refused))
    assert job.status == "error"
    assert job.gate_url is None
    assert "license" not in job.error.lower() and "HTTP 503" in job.error


def test_a_full_disk_is_reported_and_no_other_source_is_tried(tmp_path):
    server = Server({"w.json": SMALL})
    job = _run(_manager(tmp_path, _stanza(_file("w.json", SMALL))), server, free=1024)
    assert job.status == "error" and "disk" in job.error.lower()
    assert server.requests == []


@pytest.mark.parametrize("stanza", [
    _stanza({**_file("w.json", SMALL), "sha256": ""}),
    _stanza(_file("w.json", SMALL), base_url="http://models.vision-studio-x.com/models/sd-1-5"),
    *[_stanza(_file(name, SMALL)) for name in ("../w.json", "/w.json", "C:/w.json", "a\\w.json")],
])
def test_an_unverifiable_or_unsafe_entry_is_never_requested_from_the_server(tmp_path, stanza):
    server = Server({})
    _run(_manager(tmp_path, stanza), server, upstream=mock.AsyncMock(return_value=[]))
    assert server.requests == []


def test_a_model_the_server_does_not_have_goes_to_its_original_host(tmp_path):
    upstream = mock.AsyncMock(return_value=[])
    server = Server({})
    assert _run(_manager(tmp_path, None), server, upstream=upstream).status == "ready"
    upstream.assert_awaited_once()
    assert server.requests == []


def _old_hub_partial(tmp_path, name, subdir=""):
    """The partial file huggingface_hub leaves for ``name`` (4.0.1 and older)."""
    from huggingface_hub._local_folder import get_local_download_paths

    paths = get_local_download_paths(tmp_path / "models" / "checkpoints" / subdir, name)
    partial = paths.incomplete_path("etag")
    partial.parent.mkdir(parents=True, exist_ok=True)
    partial.write_bytes(b"half a model")
    return partial


@pytest.mark.parametrize("subdir", ["", "parts"])
def test_a_partial_file_from_an_older_version_is_removed(tmp_path, subdir):
    partial = _old_hub_partial(tmp_path, "unet/w.json", subdir)
    other = _old_hub_partial(tmp_path, "another-model.safetensors")
    name = f"{subdir}/unet/w.json".lstrip("/")
    assert _run(_manager(tmp_path, _stanza(_file(name, SMALL))), Server({name: SMALL})).status == "ready"
    assert not partial.exists()
    assert other.exists()


def test_a_switch_to_the_original_host_leaves_no_partial_file(tmp_path):
    job = _run(_manager(tmp_path, _stanza(_file("w.json", SMALL))), Server({"w.json": SMALL[:-3]}),
               upstream=mock.AsyncMock(return_value=[]))
    assert job.status == "ready"
    assert not list((tmp_path / "models").rglob("*.incomplete"))
