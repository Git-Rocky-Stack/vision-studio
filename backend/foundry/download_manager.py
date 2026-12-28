"""DownloadManager - the bounded-concurrency acquisition queue.

Layers on top of huggingface_hub (which already does per-file .incomplete
resume, a per-file disk check, a size-consistency check, and an atomic move).
This manager owns: the aggregate disk preflight, a semaphore-bounded queue of
asyncio.Tasks keyed by model id, pause/resume/cancel lifecycle + intent, the
fast/precise (Xet) toggle, per-call token injection (never stored/logged), and
the live status the registry composes through its status_provider.

Models the Vision Studio server hosts (manifest ``mirror``) come from there
first, so no account is needed anywhere; their original host is the fallback.
Every file is sha256-checked and an interrupted one resumes.

Records carrying a download_url (CivitAI search results, the #34 github
release weights) take the direct-URL branch instead: first-hop
host-allowlisted https GET, streamed to <target>.incomplete, sha256-verified
against the record hash, then atomically moved into place (complete-or-absent,
spec 3.5). The token is only ever a Bearer header while the hop host is
civitai.com; github assets need no token.

Manifest-pinned records (the comprehensive auto-set, ``register_manifest_pins``)
take the pinned branch: exactly the files the manifest names, fetched at the
pinned commit sha (never a moving branch), each verified against its pinned
sha256 (LFS weights + readable configs) or git blob id (non-LFS files of gated
repos) before the job can read ``ready``. A mismatch deletes the file and fails
the job - integrity is never inferred from presence.

Every huggingface_hub metadata call runs in a worker thread with the caller's
token (never on the event loop, never stored, never logged).

Telemetry (progress/speed/eta) lives on DownloadJob and is streamed via
GET /models/downloads; it is deliberately NOT written onto ModelRecord.
"""

import asyncio
import errno
import hashlib
import logging
import os
import shutil
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Literal, Optional, Set, Tuple
from urllib.parse import quote, urljoin, urlparse

import huggingface_hub

from foundry.download_errors import (
    DiskSpaceError,
    DownloadCancelledError,
    DownloadError,
    DownloadFailedError,
    GatedModelError,
    IntegrityError,
    RemoteCodeUnsupportedError,
    map_hf_exception,
)
from foundry.download_telemetry import ProgressSink, make_tqdm_class
from foundry.layout import direct_filename, target_dir

logger = logging.getLogger(__name__)

JobStatus = Literal[
    "queued", "downloading", "paused", "verifying", "ready", "error", "cancelled"
]

# Extra free bytes required beyond the summed file sizes, so the volume is not
# driven to exactly zero (index/temp churn). 256 MiB is a safe resting margin.
_DISK_HEADROOM_BYTES = 256 * 1024 * 1024

# Active lifecycle states an enqueue is idempotent against.
_ACTIVE_STATES = {"queued", "downloading", "paused", "verifying"}

# CivitAI direct-URL streaming: 1 MiB chunks; (connect, read) timeout matching
# the latency variance measured in Spike C.
_CIVITAI_CHUNK_BYTES = 1024 * 1024
_CIVITAI_TIMEOUT = (5, 60)
# Waits between attempts when the model server keeps failing: long enough to
# outlast a router restart, since giving up means another source from zero.
_RETRY_DELAYS = (1, 5, 15, 30)
_CIVITAI_MAX_REDIRECTS = 5

# Pickle-bearing suffixes: acquired only with explicit per-model consent
# (spec 5.3 / Codex M4 review H-2). The safe diffusers load path
# (safetensors-first) needs none of them.
_PICKLE_SUFFIXES = (".ckpt", ".pt", ".pth", ".bin", ".pkl")


# First-hop host allowlist per record source (#34 generalized the civitai
# branch to any direct-URL record). Delivery CDNs behind redirects are
# deliberately NOT allowlisted (infrastructure-volatile) - integrity comes
# from the mandatory sha256 over the final bytes.
_DIRECT_URL_HOSTS = {"civitai": "civitai.com", "github": "github.com"}


def validate_direct_url(url: str, source: str) -> None:
    """Supply-chain guard for direct-URL records.

    ``urlparse(...).hostname`` strips any userinfo, so spoofs of the form
    ``https://github.com@evil.example.com/x`` resolve to the REAL host and
    are refused, as are subdomains and plain http.
    """
    allowed = _DIRECT_URL_HOSTS.get(source or "")
    if allowed is None:
        raise ValueError(f"records from source '{source}' have no direct-download path")
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != allowed:
        raise ValueError(f"refusing direct download url outside https://{allowed}: {url[:80]}")


_HASH_CHUNK_BYTES = 1024 * 1024


def file_digest(path: str, algorithm: str) -> Optional[str]:
    """Streamed digest of a file, or None when it is absent.

    ``algorithm`` is ``"sha256"`` (plain content hash - the LFS oid) or
    ``"git_oid"`` (the git blob id: sha1 over ``b"blob <size>\\0" + content``,
    which is what the Hub publishes for non-LFS files).
    """
    if not os.path.isfile(path):
        return None
    if algorithm == "git_oid":
        # git's content addressing, not a security-sensitive password hash.
        hasher = hashlib.sha1()  # noqa: S324
        hasher.update(f"blob {os.path.getsize(path)}\0".encode("ascii"))
    elif algorithm == "sha256":
        hasher = hashlib.sha256()
    else:
        raise ValueError(f"unknown digest algorithm {algorithm!r}")
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(_HASH_CHUNK_BYTES), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def pinned_file_matches(path: str, pinned: Dict) -> bool:
    """True when the on-disk file matches its pinned size and hash.

    Prefers the sha256 anchor; falls back to the git blob id only for files
    whose sha256 could not be published (non-LFS files of gated repos). A pin
    carrying neither is unverifiable and never matches (fail closed).
    """
    if not os.path.isfile(path):
        return False
    size = pinned.get("size")
    if isinstance(size, int) and os.path.getsize(path) != size:
        return False
    if pinned.get("sha256"):
        return file_digest(path, "sha256") == pinned["sha256"].lower()
    if pinned.get("git_oid"):
        return file_digest(path, "git_oid") == pinned["git_oid"].lower()
    return False


def pinned_relative_paths(snapshots: List[Dict]) -> List[str]:
    """Every pinned file's path relative to the record's target dir."""
    paths: List[str] = []
    for snapshot in snapshots:
        subdir = (snapshot.get("subdir") or "").strip("/")
        for pinned in snapshot.get("files") or []:
            paths.append(f"{subdir}/{pinned['path']}" if subdir else pinned["path"])
    return paths


_HUB_ETAG_PROBE = "vs-etag-probe"


def _hub_partials(local_dir: str, filename: str) -> List[str]:
    """huggingface_hub's own partials of ``filename`` downloaded into ``local_dir``.

    With ``local_dir`` the library keeps a partial under
    ``.cache/huggingface/download/`` as ``<name>.<etag>.incomplete``, where the
    name part depends on the library version. The name is read from the
    library's own path helper (with a probe etag), so an upgrade that renames
    partials cannot strand them on disk.
    """
    if not os.path.isdir(os.path.join(local_dir, ".cache", "huggingface", "download")):
        return []  # nothing started here, and the helper would create folders
    try:
        from huggingface_hub._local_folder import get_local_download_paths
    except ImportError:
        logger.warning("huggingface_hub moved its local-dir paths; partials stay on disk")
        return []
    probe = get_local_download_paths(Path(local_dir), filename).incomplete_path(_HUB_ETAG_PROBE)
    prefix = probe.name[: -len(f"{_HUB_ETAG_PROBE}.incomplete")]
    folder = probe.parent
    if not folder.is_dir():
        return []
    return [
        str(folder / name)
        for name in os.listdir(folder)
        if name.startswith(prefix) and name.endswith(".incomplete")
    ]


def _direct_filename(model_id: str, record: dict) -> str:
    """On-disk name of a direct-URL record's file (see foundry.layout)."""
    return direct_filename(model_id, record.get("format"))


@dataclass
class DownloadJob:
    model_id: str
    status: JobStatus
    progress: float = 0.0
    speed: float = 0.0
    eta: Optional[float] = None
    total_bytes: int = 0
    error: Optional[str] = None
    gate_url: Optional[str] = None
    # NB: there is intentionally NO token field. The token is a local param
    # threaded through _run_job -> _download_file only.


class DownloadManager:
    def __init__(
        self,
        registry,
        model_manager,
        models_dir: str,
        concurrency: int = 2,
        mode: str = "fast",
        consent_lookup: Optional[Callable[[str], Dict[str, bool]]] = None,
        mirror_lookup: Optional[Callable[[str], Optional[Dict]]] = None,
    ):
        self._registry = registry
        self._model_manager = model_manager
        self._models_dir = models_dir
        # Per-model consent oracle (ConsentStore.get). None or any failure
        # reads as "no consent" - the filter in _resolve_files fails closed.
        self._consent_lookup = consent_lookup
        # model_id -> manifest mirror stanza ({base_url, files}): the Vision
        # Studio server's copy, or None for a model it may not host.
        self._mirror_lookup = mirror_lookup
        # Runs in a worker thread, with the model id, once a download is on disk
        # and before its job reads ready (main.py indexes the library here).
        self.on_installed: Optional[Callable[[str], None]] = None
        # Manifest integrity pins: model_id -> [snapshot{repo_id, revision,
        # subdir, files[{path, size, sha256|git_oid}]}], bound by the
        # provisioning orchestrator (register_manifest_pins).
        self._pins: Dict[str, List[Dict]] = {}
        # Manifest-only records (e.g. the retrieval embedder) that are not
        # catalog/registry models but provision through this same queue.
        self._extra_records: Dict[str, Dict] = {}
        self._concurrency = max(1, min(int(concurrency), 6))
        self.mode = mode if mode in {"fast", "precise"} else "fast"

        self._jobs: Dict[str, DownloadJob] = {}
        self._tasks: Dict[str, asyncio.Task] = {}
        self._sinks: Dict[str, ProgressSink] = {}
        self._cancel_events: Dict[str, threading.Event] = {}
        self._intent: Dict[str, str] = {}  # model_id -> none | pause | cancel
        # The partials each job may leave, noted as it starts each file so a
        # cancel removes exactly its own (checkpoints/ and the other single-
        # file folders are shared by every download). (local_dir, repo path)
        # for a hub download, (None, path) for a streamed one. Kept across a
        # pause or an error (both resume); dropped on cancel or ready.
        self._partials: Dict[str, Set[Tuple[Optional[str], str]]] = {}
        # Ids whose task holds a download slot. A queued job is not in here,
        # so pause and cancel can withdraw it before it fetches anything.
        self._running: Set[str] = set()
        self._semaphore = asyncio.Semaphore(self._concurrency)
        # Reference-counted guard for the precise-mode Xet global so concurrent
        # downloads can't clobber each other's restore (see _xet_toggle).
        self._xet_lock = threading.Lock()
        self._xet_depth = 0
        self._xet_saved = False

    # -- public API --------------------------------------------------------
    def register_manifest_pins(
        self,
        pins: Dict[str, List[Dict]],
        extra_records: Optional[Dict[str, Dict]] = None,
    ) -> None:
        """Bind the provisioning manifest's per-file integrity pins.

        A pinned id downloads exactly its pinned files at the pinned commit
        and verifies every file's hash; ``extra_records`` lets manifest-only
        artifacts (not registry models) ride the same queue.
        """
        self._pins = {model_id: list(snaps) for model_id, snaps in pins.items() if snaps}
        self._extra_records = dict(extra_records or {})

    def pinned_snapshots(self, model_id: str) -> Optional[List[Dict]]:
        """The manifest pin for ``model_id``, or None when unpinned."""
        return self._pins.get(model_id)

    def get_record(self, model_id: str) -> Optional[Dict]:
        """Registry record, else a manifest-only record, else None."""
        record = self._registry.get_record(model_id) if self._registry is not None else None
        if record is None:
            record = self._extra_records.get(model_id)
        return record

    def target_dir_for(self, model_id: str) -> Optional[str]:
        """On-disk destination for ``model_id`` (None for an unknown id)."""
        record = self.get_record(model_id)
        return self._target_dir(record) if record is not None else None

    def install_path(self, record: dict) -> str:
        """What a record's download leaves on disk: its folder, or its one file."""
        folder = self._target_dir(record)
        return os.path.join(folder, _direct_filename(record["id"], record)) if record.get("download_url") else folder

    def job_ids(self) -> Set[str]:
        return set(self._jobs)

    def enqueue(self, model_id: str, token: Optional[str] = None) -> DownloadJob:
        """Queue a download. Idempotent for an already-active id.

        ``token`` is a LOCAL parameter passed straight into _run_job; it is
        never stored on the manager or the job, and never logged.

        Raises RemoteCodeUnsupportedError - before anything is queued - for a
        record that needs repo-authored code to load: no loader runs repo
        code (runtime_resolver refuses them all), so the bytes could never
        become a usable model and consent cannot change that.
        """
        record = self.get_record(model_id)
        if record is not None and record.get("trust_remote_code"):
            raise RemoteCodeUnsupportedError(model_id)
        existing = self._jobs.get(model_id)
        if existing is not None and existing.status in _ACTIVE_STATES:
            return existing

        job = DownloadJob(model_id=model_id, status="queued")
        self._jobs[model_id] = job
        self._intent[model_id] = "none"
        self._cancel_events[model_id] = threading.Event()
        self._tasks[model_id] = asyncio.create_task(self._run_job(model_id, token))
        return job

    def list_jobs(self) -> List[DownloadJob]:
        for model_id in list(self._sinks):
            self._refresh_progress(model_id)
        return list(self._jobs.values())

    def _refresh_progress(self, model_id: str) -> None:
        """Copy a running job's live byte count onto the job. The workers do it
        only between files, and most models are one file."""
        job, sink = self._jobs.get(model_id), self._sinks.get(model_id)
        if job is None or sink is None or job.status != "downloading":
            return
        job.progress = sink.progress
        job.speed = sink.speed
        job.eta = sink.eta

    def pause(self, model_id: str) -> Optional[DownloadJob]:
        """Cooperatively pause: signal cancel, keep partials for resume.

        A job still waiting for a slot is withdrawn and paused at once.
        """
        job = self._jobs.get(model_id)
        if job is None or job.status not in {"queued", "downloading"}:
            return job
        if job.status == "queued" and self._withdraw_queued(model_id):
            job.status = "paused"
            return job
        self._intent[model_id] = "pause"
        event = self._cancel_events.get(model_id)
        if event is not None:
            event.set()  # sink.add raises DownloadCancelledError at next chunk
        return job

    def resume(self, model_id: str, token: Optional[str] = None) -> DownloadJob:
        """Re-enqueue a paused/errored job.

        hf auto-resumes from .incomplete (hub_download); civitai restarts
        from byte 0 (the stream truncates with "wb" - no Range support yet).
        """
        existing = self._jobs.get(model_id)
        if existing is not None and existing.status in {"paused", "error", "cancelled"}:
            # Clear the terminal/paused job so enqueue starts a fresh task.
            self._jobs.pop(model_id, None)
        return self.enqueue(model_id, token=token)

    def cancel(self, model_id: str) -> Optional[DownloadJob]:
        """Stop the job; partials are cleaned in _handle_cancellation.

        A job still waiting for a slot is withdrawn and cancelled at once,
        with any partials an earlier, paused run of it left.
        """
        job = self._jobs.get(model_id)
        if job is None:
            return None
        if job.status not in {"queued", "downloading", "paused"}:
            return job
        if job.status == "queued" and self._withdraw_queued(model_id):
            self._delete_partials(model_id)
            job.status = "cancelled"
            return job
        self._intent[model_id] = "cancel"
        event = self._cancel_events.get(model_id)
        if event is not None:
            event.set()
        if job.status == "paused":
            # No running task to trip the cancel event - clean up directly.
            self._delete_partials(model_id)
            job.status = "cancelled"
        return job

    def get_record_status(self, model_id: str) -> Optional[str]:
        """Live lifecycle status for the registry status_provider, or None.

        Returns the active job's status (queued/downloading/paused/verifying)
        so GET /api/models reflects in-flight lifecycle. Terminal states
        (ready/error/cancelled) return None so the registry falls back to its
        own on-disk / model_manager detection (a cancelled job must not pin the
        record to 'cancelled' forever).
        """
        job = self._jobs.get(model_id)
        if job is None:
            return None
        if job.status in _ACTIVE_STATES:
            return job.status
        return None

    # -- worker (filled in by later tasks) ---------------------------------
    async def _run_job(self, model_id: str, token: Optional[str]) -> None:
        async with self._semaphore:
            self._running.add(model_id)
            try:
                await self._execute(model_id, token)
            finally:
                self._running.discard(model_id)

    def _withdraw_queued(self, model_id: str) -> bool:
        """Drop a job's task while it still waits for a download slot.

        Nothing was fetched yet, so the task can simply be cancelled. Returns
        False once the task holds a slot: its work runs in a worker thread
        that a task cancel cannot stop, so it stops at its next chunk instead.
        """
        task = self._tasks.get(model_id)
        if task is None or task.done() or model_id in self._running:
            return False
        task.cancel()
        self._cleanup_task(model_id)
        return True

    async def _execute(self, model_id: str, token: Optional[str]) -> None:
        job = self._jobs[model_id]
        record = self.get_record(model_id)
        if record is None:
            job.status = "error"
            job.error = "unknown model id"
            self._cleanup_task(model_id)
            return

        repo_id = record.get("repo_id")
        cancel_event = self._cancel_events[model_id]

        try:
            filenames = await self._acquire(model_id, record, token, cancel_event)

            job.status = "verifying"
            # Each path already checked its files and moved them into place;
            # the model-level verify is the presence of every one of them.
            self._verify(filenames, self._target_dir(record))
            self._delete_partials(model_id)  # left by the source that did not deliver
            await self._installed(model_id)

            job.progress = 1.0
            job.speed = 0.0
            job.eta = 0.0
            job.status = "ready"
        except DownloadCancelledError:
            self._handle_cancellation(model_id)
        except DiskSpaceError as exc:
            job.status = "error"
            job.error = str(exc)
        except GatedModelError as exc:
            job.status = "error"
            job.error = str(exc)
            job.gate_url = exc.gate_url
        except DownloadError as exc:
            job.status = "error"
            job.error = str(exc)
        except Exception as exc:  # any raw hf error -> typed -> surfaced
            mapped = map_hf_exception(exc, repo_id=repo_id or model_id)
            job.status = "error"
            job.error = str(mapped)
            if isinstance(mapped, GatedModelError):
                job.gate_url = mapped.gate_url
        finally:
            self._cleanup_task(model_id)

    async def _installed(self, model_id: str) -> None:
        if self.on_installed is not None:
            await asyncio.to_thread(self.on_installed, model_id)

    async def _download_hf(self, model_id: str, record: dict, token: Optional[str],
                           cancel_event: threading.Event) -> List[str]:
        """The primary HuggingFace fetch: resolve -> preflight -> per-file
        download. Returns the filenames for the repo-level verify."""
        snapshots = self._pins.get(model_id)
        if snapshots:
            return await self._download_pinned(model_id, record, token, cancel_event, snapshots)

        job = self._jobs[model_id]
        repo_id = record.get("repo_id")
        revision = record.get("revision", "main")

        # Hub metadata calls are blocking HTTP: never on the event loop, and
        # authenticated with the caller's token (gated repos 401 without it).
        filenames, total_bytes, target_dir = await asyncio.to_thread(
            self._resolve_files, model_id, record, token
        )
        job.total_bytes = total_bytes

        self._preflight_disk(total_bytes, target_dir)

        job.status = "downloading"
        sink = ProgressSink(total_bytes, cancel_event=cancel_event)
        self._sinks[model_id] = sink

        for filename in filenames:
            self._note_partial(model_id, filename, local_dir=target_dir)
            await asyncio.to_thread(
                self._download_file, repo_id, filename, target_dir, token, sink, revision
            )
            job.progress = sink.progress
            job.speed = sink.speed
            job.eta = sink.eta
        return filenames

    async def _download_pinned(
        self, model_id: str, record: dict, token: Optional[str],
        cancel_event: threading.Event, snapshots: List[Dict],
    ) -> List[str]:
        """Manifest-pinned fetch: exactly the pinned files, at the pinned
        commit, each hash-verified before the job may read ready.

        No Hub metadata call is needed - sizes come from the pin - so the
        disk preflight is exact. A file that fails its hash is deleted and
        the job fails with IntegrityError.
        """
        job = self._jobs[model_id]
        target_dir = self._target_dir(record)
        total_bytes = sum(
            int(pinned.get("size") or 0)
            for snapshot in snapshots
            for pinned in snapshot.get("files") or []
        )
        job.total_bytes = total_bytes
        self._preflight_disk(total_bytes, target_dir)

        job.status = "downloading"
        sink = ProgressSink(total_bytes, cancel_event=cancel_event)
        self._sinks[model_id] = sink

        for snapshot in snapshots:
            subdir = (snapshot.get("subdir") or "").strip("/")
            dest_dir = os.path.join(target_dir, *subdir.split("/")) if subdir else target_dir
            for pinned in snapshot.get("files") or []:
                self._note_partial(model_id, pinned["path"], local_dir=dest_dir)
                await asyncio.to_thread(
                    self._download_file, snapshot["repo_id"], pinned["path"], dest_dir,
                    token, sink, snapshot["revision"],
                )
                await asyncio.to_thread(
                    self._verify_pinned_file, os.path.join(dest_dir, pinned["path"]), pinned
                )
                job.progress = sink.progress
                job.speed = sink.speed
                job.eta = sink.eta
        return pinned_relative_paths(snapshots)

    @staticmethod
    def _verify_pinned_file(path: str, pinned: Dict) -> None:
        """Hash-check one downloaded file against its pin; delete on mismatch."""
        if pinned_file_matches(path, pinned):
            return
        try:
            os.remove(path)
        except OSError:
            pass
        logger.warning("pinned integrity check failed for %s", pinned.get("path"))
        raise IntegrityError(pinned.get("path") or path)

    async def _acquire(
        self, model_id: str, record: dict, token: Optional[str],
        cancel_event: threading.Event,
    ) -> List[str]:
        """Fetch a model: from the Vision Studio server when it is hosted there,
        so nobody needs an account, else from its original host.

        A hosted model falls back to the original host when the server cannot
        deliver it. A pause, a cancel and a full disk end the job either way.
        """
        mirror = self._mirror_lookup(model_id) if self._mirror_lookup else None
        if not mirror:
            return await self._download_upstream(model_id, record, token, cancel_event)
        try:
            return await asyncio.to_thread(self._download_hosted, model_id, record, mirror)
        except (DownloadCancelledError, DiskSpaceError):
            raise
        except Exception as exc:
            hosted = exc.reason if isinstance(exc, DownloadFailedError) else str(exc)
            logger.warning("%s: %s; trying the original host", model_id, hosted)
        try:
            return await self._download_upstream(model_id, record, token, cancel_event)
        except (DownloadCancelledError, DiskSpaceError):
            raise
        except Exception as exc:
            mapped = exc if isinstance(exc, DownloadError) else map_hf_exception(
                exc, repo_id=record.get("repo_id") or model_id)
            if isinstance(mapped, GatedModelError):
                # The original host wants a sign-in; the user does not need one.
                raise DownloadFailedError(f"{hosted}. Try again later.") from exc
            raise DownloadFailedError(f"{hosted}. The original host failed too: {mapped}") from exc

    async def _download_upstream(
        self, model_id: str, record: dict, token: Optional[str],
        cancel_event: threading.Event,
    ) -> List[str]:
        """Fetch from the record's original host. Returns the file names."""
        if record.get("download_url") or record.get("source") in _DIRECT_URL_HOSTS:
            # Direct link (civitai + github records). Source-routed even without
            # a download_url so a malformed record refuses HERE instead of
            # leaking into the HF path.
            await asyncio.to_thread(self._download_direct, model_id, record, token)
            return [_direct_filename(model_id, record)]
        return await self._download_hf(model_id, record, token, cancel_event)

    def _download_hosted(self, model_id: str, record: dict, mirror: Dict) -> List[str]:
        """Blocking download from the Vision Studio server (in a worker thread).

        The whole file list is checked before the first request: https, safe
        relative names, a sha256 for every file. A file that is already on disk
        with the right hash is kept. No auth header is ever sent.
        """
        base_url = (mirror.get("base_url") or "").rstrip("/")
        parsed = urlparse(base_url)
        if parsed.scheme != "https" or not parsed.hostname:
            raise DownloadFailedError(f"refusing non-https model server {base_url[:80]!r}")
        files = mirror.get("files") or []
        if not files:
            raise DownloadFailedError(f"the model server lists no files for {model_id}")
        for file in files:
            name = file.get("name") or ""
            if (not name or "\\" in name or ":" in name or name.startswith("/")
                    or ".." in name.split("/")):
                raise DownloadFailedError(f"unsafe file name {name!r}")
            if not file.get("sha256"):
                raise DownloadFailedError(f"{name!r} has no sha256 - refusing unverifiable download")

        job = self._jobs[model_id]
        target_dir = self._target_dir(record)
        missing = []
        for file in files:
            target = os.path.join(target_dir, *file["name"].split("/"))
            if os.path.isfile(target) and os.path.getsize(target) == file["bytes"]:
                continue
            partial = target + ".incomplete"
            have = os.path.getsize(partial) if os.path.isfile(partial) else 0
            missing.append(max(file["bytes"] - have, 0))
        self._preflight_disk(sum(missing), target_dir)
        job.total_bytes = sum(file["bytes"] for file in files)
        sink = ProgressSink(job.total_bytes, cancel_event=self._cancel_events[model_id])
        self._sinks[model_id] = sink
        job.status = "downloading"
        for file in files:
            target = os.path.join(target_dir, *file["name"].split("/"))
            sink.raise_if_cancelled()
            if pinned_file_matches(target, {"size": file["bytes"], "sha256": file["sha256"]}):
                sink.start_file(expected_size=file["bytes"])
                sink.finish_file()
                continue
            os.makedirs(os.path.dirname(target), exist_ok=True)
            self._note_partial(model_id, target + ".incomplete")
            # Versions up to 4.0.1 fetched from the Hub: its partials end with this job.
            parts = file["name"].split("/")
            for depth in range(len(parts)):
                self._note_partial(
                    model_id, "/".join(parts[depth:]), os.path.join(target_dir, *parts[:depth]))
            self._fetch_hosted_file(f"{base_url}/{quote(file['name'])}", target, file, sink)
        return [file["name"] for file in files]

    def _fetch_hosted_file(self, url: str, target: str, file: Dict, sink: ProgressSink) -> None:
        """One file into ``<target>.incomplete``, checked, then moved into place.

        A partial file continues where it stopped, after a pause, a restart of
        the app or a dropped connection. A connection that keeps failing without
        delivering anything gives up after ``_RETRY_DELAYS``.
        """
        import requests  # lazy: keep module import light

        name, size, incomplete = file["name"], file["bytes"], target + ".incomplete"
        failures = 0
        while True:
            offset = os.path.getsize(incomplete) if os.path.isfile(incomplete) else 0
            if offset > size:
                os.remove(incomplete)
                offset = 0
            if offset == size and offset:
                break
            before = offset
            try:
                response = requests.get(
                    url, stream=True, timeout=_CIVITAI_TIMEOUT, allow_redirects=False,
                    headers={"Range": f"bytes={offset}-"} if offset else None,
                )
                try:
                    status = response.status_code
                    if status == 429 or status >= 500:
                        raise ConnectionError(f"HTTP {status} for {name}")  # passes: try again
                    if status not in (200, 206):
                        raise DownloadFailedError(f"the model server responded HTTP {status} for {name}")
                    if status == 200:
                        offset = before = 0  # the whole file: a range was not honored
                    sink.start_file(expected_size=size, initial=offset)
                    with open(incomplete, "ab" if offset else "wb") as handle:
                        for chunk in response.iter_content(chunk_size=_CIVITAI_CHUNK_BYTES):
                            sink.add(len(chunk))  # raises DownloadCancelledError on signal
                            offset += len(chunk)
                            if offset > size:
                                break
                            handle.write(chunk)
                finally:
                    response.close()
                if offset > size:  # not the file in the list, however often it is fetched
                    os.remove(incomplete)
                    raise DownloadFailedError(f"{name} is larger than listed")
                if offset < size:
                    raise ConnectionError(f"{name} ended early ({offset} of {size} bytes)")
            except (DownloadCancelledError, DownloadFailedError):
                raise
            except OSError as exc:  # requests' errors and ConnectionError are OSErrors
                if exc.errno == errno.ENOSPC:
                    raise DownloadFailedError("the disk is full") from exc
                failures = 0 if offset > before else failures + 1
                if failures >= len(_RETRY_DELAYS):
                    raise DownloadFailedError(f"the model server stopped responding: {exc}") from exc
                logger.info("%s interrupted at %d bytes: %s", name, offset, exc)
                self._wait_or_cancel(sink, _RETRY_DELAYS[failures])
        sink.finish_file()
        if file_digest(incomplete, "sha256") != file["sha256"]:
            os.remove(incomplete)
            raise DownloadFailedError(f"{name} did not match its checksum")
        os.replace(incomplete, target)  # atomic: complete-or-absent

    @staticmethod
    def _wait_or_cancel(sink: ProgressSink, seconds: float) -> None:
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            sink.raise_if_cancelled()
            time.sleep(0.1)

    # -- resolution / preflight / per-file download ------------------------
    def _resolve_files(self, model_id: str, record: dict, token: Optional[str] = None):
        """Return (filenames, total_bytes, target_dir) for the model.

        Blocking Hub HTTP - callers run it in a worker thread. ``token`` is
        forwarded to every Hub call so gated repos resolve.

        Single-file artifacts resolve to the one filename from the manager's
        _SINGLE_FILE_FILENAMES map; diffusers repos resolve to the repo file
        list. Records may carry an explicit ``files`` allowlist (curated in
        the catalog) which wins over both maps. Sizes come from
        huggingface_hub.get_paths_info (no download).

        Repo file lists are FILTERED (Codex M4 review H-2): repo-authored
        ``.py`` is never fetched (no loader executes repo code - M5 revisits
        with loader-side consent), and pickle-bearing suffixes are fetched
        only with explicit per-model pickle consent. The classifier judges
        the safetensors component tree; this filter keeps acquisition aligned
        with that judgment instead of pulling every sidecar in the repo.
        """
        from utils.model_manager import single_file_names

        repo_id = record.get("repo_id")
        revision = record.get("revision", "main")
        target_dir = self._target_dir(record)

        single = single_file_names(model_id)
        explicit = record.get("files") or []
        if explicit:
            # Catalog-curated allowlist (#34 PR3): fetch exactly these paths.
            # Same trust anchor as _SINGLE_FILE_FILENAMES - the .py/pickle
            # filters below guard DISCOVERED repo lists, not curated ones.
            paths = list(explicit)
        elif single is not None:
            paths = list(single)
        else:
            # get_paths_info REQUIRES concrete paths (an empty list is an
            # HTTP 400) - enumeration goes through the repo file list.
            paths = list(
                huggingface_hub.list_repo_files(repo_id, revision=revision, token=token)
            )
            paths = [p for p in paths if not p.lower().endswith(".py")]
            if not self._pickle_allowed(model_id):
                paths = [p for p in paths if not p.lower().endswith(_PICKLE_SUFFIXES)]

        infos = huggingface_hub.get_paths_info(
            repo_id, paths, revision=revision, token=token
        )
        total = 0
        for info in infos:
            size = getattr(info, "size", None)
            if size is None and isinstance(info, dict):
                size = info.get("size", 0)
            total += int(size or 0)

        return paths, total, target_dir

    def _pickle_allowed(self, model_id: str) -> bool:
        """Explicit per-model pickle consent, failing closed on any error."""
        if self._consent_lookup is None:
            return False
        try:
            return bool(self._consent_lookup(model_id).get("pickle"))
        except Exception:
            return False

    def _target_dir(self, record: dict) -> str:
        """Destination directory, from the shared models-tree layout."""
        return target_dir(self._models_dir, record["id"], record.get("artifact_type"))

    def _preflight_disk(self, total_bytes: int, target_dir: str) -> None:
        """Refuse the whole pull up front if free space < total + headroom."""
        probe = target_dir
        while probe and not os.path.isdir(probe):
            probe = os.path.dirname(probe)
        if not probe:
            probe = self._models_dir
        os.makedirs(target_dir, exist_ok=True)
        free = shutil.disk_usage(probe).free
        required = total_bytes + _DISK_HEADROOM_BYTES
        if free < required:
            raise DiskSpaceError(required=required, available=free)

    def _download_file(self, repo_id, filename, target_dir, token, sink, revision):
        """Blocking per-file download. Token passed PER CALL only."""
        os.makedirs(target_dir, exist_ok=True)
        with self._xet_toggle():
            huggingface_hub.hf_hub_download(
                repo_id=repo_id,
                filename=filename,
                local_dir=target_dir,
                token=token,
                tqdm_class=make_tqdm_class(sink),
                revision=revision,
            )

    def _download_direct(self, model_id: str, record: dict, token: Optional[str]) -> None:
        """Blocking direct-URL download (runs in a worker thread).

        Stream -> ``<target>.incomplete`` -> sha256 verify -> atomic
        ``os.replace``: the final file is complete-or-absent (spec 3.5). The
        URL is never trusted (https + per-source first-hop host allowlist;
        redirects walked manually per _direct_get) and the token is used
        ONLY as a Bearer header while the hop host is civitai.com - never
        stored, never logged, never on the job or in error text; github
        release assets need no token. A hash mismatch deletes the partial so
        corrupt or tampered bytes can never present as ready.
        """
        url = record.get("download_url")
        if not url:
            raise DownloadFailedError("record has no download_url")
        # Supply-chain guard first: a hostile URL is refused before the
        # record earns any further consideration.
        try:
            validate_direct_url(url, record.get("source") or "")
        except ValueError as exc:
            raise DownloadFailedError(str(exc)) from exc
        # Fail closed: delivery is a CDN redirect, so the record's sha256 is
        # the ONLY integrity anchor. No hash -> no unverifiable download
        # (positive-signal discipline, same posture as the classifier).
        if not (record.get("sha256") or "").strip():
            raise DownloadFailedError(
                "no sha256 on direct-URL record - refusing unverifiable download"
            )

        import requests  # lazy: keep module import light (mirrors civitai_search)

        job = self._jobs[model_id]
        cancel_event = self._cancel_events[model_id]
        target_dir = self._target_dir(record)
        target = os.path.join(target_dir, _direct_filename(model_id, record))
        incomplete = target + ".incomplete"
        self._note_partial(model_id, incomplete)

        response = self._direct_get(requests, url, token)
        hasher = hashlib.sha256()
        try:
            status = getattr(response, "status_code", 200)
            if isinstance(status, int) and status >= 400:
                # Typed HERE (not via map_hf_exception) so a direct-host
                # 401/403 never surfaces a huggingface.co gate URL.
                raise DownloadFailedError(
                    f"{record.get('source') or 'direct'} responded HTTP {status}"
                )

            total = int(response.headers.get("Content-Length") or 0)
            self._preflight_disk(total, target_dir)
            job.total_bytes = total
            job.status = "downloading"  # post-preflight, mirroring the HF path

            sink = ProgressSink(total, cancel_event=cancel_event)
            self._sinks[model_id] = sink
            sink.start_file(expected_size=total)
            with open(incomplete, "wb") as handle:
                for chunk in response.iter_content(chunk_size=_CIVITAI_CHUNK_BYTES):
                    if not chunk:
                        continue
                    sink.add(len(chunk))  # raises DownloadCancelledError on signal
                    handle.write(chunk)
                    hasher.update(chunk)
                    job.progress = sink.progress
                    job.speed = sink.speed
                    job.eta = sink.eta
            sink.finish_file()
        finally:
            close = getattr(response, "close", None)
            if callable(close):
                close()

        expected = (record.get("sha256") or "").strip().lower()
        if hasher.hexdigest() != expected:
            try:
                os.remove(incomplete)
            except OSError:
                pass
            raise DownloadFailedError("sha256 mismatch - corrupt or tampered download")

        os.replace(incomplete, target)  # atomic: complete-or-absent

    def _direct_get(self, requests_module, url: str, token: Optional[str]):
        """Manual redirect walk for direct-URL delivery chains (review M-1).

        requests' automatic redirect following is disabled so the policy is
        explicit and testable: every hop must be https; the Bearer token is
        attached ONLY while the hop host is civitai.com (delivery CDNs must
        never see it; github assets need no token); the chain is capped. CDN
        hostnames are deliberately NOT allowlisted by name - they are
        infrastructure-volatile - because integrity comes from the mandatory
        sha256 over the final bytes and confidentiality from confining the
        secret to the first-party host.
        """
        current = url
        for _ in range(_CIVITAI_MAX_REDIRECTS):
            parsed = urlparse(current)
            if parsed.scheme != "https":
                raise DownloadFailedError(
                    "refusing non-https hop in direct-download redirect chain"
                )
            headers = (
                {"Authorization": f"Bearer {token}"}
                if token and parsed.hostname == "civitai.com"
                else {}
            )
            response = requests_module.get(
                current,
                stream=True,
                timeout=_CIVITAI_TIMEOUT,
                headers=headers,
                allow_redirects=False,
            )
            status = getattr(response, "status_code", 200)
            if isinstance(status, int) and status in (301, 302, 303, 307, 308):
                location = (getattr(response, "headers", {}) or {}).get("Location")
                close = getattr(response, "close", None)
                if callable(close):
                    close()
                if not location:
                    raise DownloadFailedError("direct download redirect without a Location header")
                current = urljoin(current, location)
                continue
            return response
        raise DownloadFailedError(
            f"direct download redirect chain exceeded {_CIVITAI_MAX_REDIRECTS} hops"
        )

    def _verify(self, filenames, target_dir) -> None:
        for filename in filenames:
            dest = os.path.join(target_dir, filename)
            if not os.path.exists(dest):
                raise DownloadError(f"verify failed: missing {filename}")

    @contextmanager
    def _xet_toggle(self):
        """Force the plain-HTTP byte-exact path in precise mode; restore after.

        file_download.py reads constants.HF_HUB_DISABLE_XET at call time, so
        mutating the module attribute around the call switches Xet off for that
        download. HF_HUB_DISABLE_XET is a process-global and _download_file runs
        in a worker thread, so concurrent precise downloads are reference-counted
        under a lock: the FIRST entrant saves the true original and disables Xet,
        and only the LAST to leave restores it. The prior value is always
        restored, even on exception. Default ``fast`` mode is a no-op.
        """
        if self.mode != "precise":
            yield
            return
        with self._xet_lock:
            if self._xet_depth == 0:
                self._xet_saved = huggingface_hub.constants.HF_HUB_DISABLE_XET
                huggingface_hub.constants.HF_HUB_DISABLE_XET = True
            self._xet_depth += 1
        try:
            yield
        finally:
            with self._xet_lock:
                self._xet_depth -= 1
                if self._xet_depth == 0:
                    huggingface_hub.constants.HF_HUB_DISABLE_XET = self._xet_saved

    # -- lifecycle handlers (cancel/pause fleshed out in Tasks 6-8) --------
    def _handle_cancellation(self, model_id: str) -> None:
        job = self._jobs[model_id]
        self._refresh_progress(model_id)
        job.speed = 0.0
        job.eta = None
        if self._intent.get(model_id) == "pause":
            job.status = "paused"  # KEEP .incomplete partials for resume
        else:
            self._delete_partials(model_id)
            job.status = "cancelled"

    def _note_partial(self, model_id: str, location: str, local_dir: Optional[str] = None) -> None:
        """Remember a file this job is about to write (see ``_partials``).

        Called from worker threads too: setdefault and set.add are atomic.
        """
        self._partials.setdefault(model_id, set()).add((local_dir, location))

    def _delete_partials(self, model_id: str) -> None:
        """Remove this job's partials and never another job's."""
        for local_dir, location in self._partials.pop(model_id, set()):
            paths = [location] if local_dir is None else _hub_partials(local_dir, location)
            for path in paths:
                try:
                    os.remove(path)
                except OSError:
                    pass

    def _cleanup_task(self, model_id: str) -> None:
        self._tasks.pop(model_id, None)
        self._cancel_events.pop(model_id, None)
        self._sinks.pop(model_id, None)
        self._intent.pop(model_id, None)

