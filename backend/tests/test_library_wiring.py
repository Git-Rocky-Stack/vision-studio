"""main.py binds the install layout, and keeps the library index current."""

import asyncio
import pathlib
import sys
from unittest import mock

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import main  # noqa: E402


def test_the_registry_knows_where_the_app_installs_models():
    assert "sdxl-base" in main.model_manager.layouts
    assert main.model_registry._location_provider == main.model_manager.installed_paths
    assert "svd" in main.index_service.app_paths.values()


def test_the_library_is_indexed_at_startup():
    from fastapi.testclient import TestClient
    with mock.patch.object(main.index_service, "scan") as scan:
        with TestClient(main.app):
            for _ in range(100):
                if scan.called:
                    break
                asyncio.run(asyncio.sleep(0.02))
    scan.assert_called_once()


def test_a_finished_download_is_indexed_before_it_reads_ready():
    assert main.download_manager.on_installed == main._index_library
    with mock.patch.object(main.index_service, "scan", side_effect=OSError("disk")):
        main._index_library()  # a failed scan never fails a finished download


def test_the_budget_check_counts_the_memory_a_new_load_frees():
    """The resident model is unloaded first, so its memory is not used up:
    without the credit every render after the first warned about the budget."""
    from fastapi.testclient import TestClient
    from foundry.hardware import HardwareProfile

    def profile(free_gb):
        return HardwareProfile(
            gpu_available=True, gpu_name="GPU", vram_total_bytes=8 * 2**30, vram_free_bytes=free_gb * 2**30,
            compute_major=12, compute_minor=0, torch_available=True, system_ram_total_bytes=64 * 2**30,
            system_ram_available_bytes=48 * 2**30)

    client = TestClient(main.app, headers={main.BACKEND_AUTH_HEADER: main.BACKEND_AUTH_TOKEN})

    def fit(free_gb, held_gb):
        with mock.patch.object(main, "probe_hardware", return_value=profile(free_gb)), \
                mock.patch.object(main, "process_reserved_vram_bytes", return_value=held_gb * 2**30):
            return client.post("/api/models/sd-1-5/resolve-runtime").json()["fit"]

    assert fit(7, 0) == "fits"
    assert fit(1, 0) != "fits"
    assert fit(1, 6) == "fits"
