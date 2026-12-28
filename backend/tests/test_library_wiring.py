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
    assert main.download_manager.on_installed == main._model_installed
    with mock.patch.object(main.index_service, "scan", side_effect=OSError("disk")) as scan:
        main._model_installed("sd-1-5")  # a failed scan never fails a finished download
    scan.assert_called_once()


def test_a_download_from_discover_is_remembered_by_name():
    from foundry.model_record import ModelRecord

    def found(record_id, **fields):
        return ModelRecord(id=record_id, name=f"name of {record_id}", capability="image",
                           base_architecture="sdxl", **fields)

    main.model_registry.register_transient([
        found("search-hf--a", artifact_type="diffusers-pipeline", source="huggingface"),
        found("search-civitai--1-2", artifact_type="lora", source="civitai", format="safetensors",
              download_url="https://civitai.com/api/download/models/2"),
    ])
    try:
        with mock.patch.object(main.index_service, "scan"), \
                mock.patch.object(main.index_service, "note_acquired") as note:
            for model_id in ("search-hf--a", "search-civitai--1-2", "sd-1-5"):
                main._model_installed(model_id)
    finally:
        main.model_registry.register_transient([])
    assert [(call.args[0]["name"], pathlib.Path(call.args[1]).relative_to(main.MODELS_DIR).as_posix())
            for call in note.call_args_list] == [
        ("name of search-hf--a", "diffusers/search-hf--a"),
        ("name of search-civitai--1-2", "loras/search-civitai--1-2.safetensors"),
    ]


def test_a_new_search_keeps_what_is_downloading():
    from fastapi.testclient import TestClient
    from foundry.download_manager import DownloadJob
    from foundry.model_record import ModelRecord

    queued = ModelRecord(id="search-hf--queued", name="queued", artifact_type="diffusers-pipeline",
                         capability="image", base_architecture="sdxl", source="huggingface")
    client = TestClient(main.app, headers={main.BACKEND_AUTH_HEADER: main.BACKEND_AUTH_TOKEN})
    main.model_registry.register_transient([queued])
    try:
        with mock.patch.dict(main.download_manager._jobs,
                             {queued.id: DownloadJob(model_id=queued.id, status="queued")}), \
                mock.patch.object(main.hub_search, "search_hf", return_value=[]):
            assert client.get("/api/models/search?q=other").status_code == 200
            assert main.model_registry.get_record(queued.id) is not None
    finally:
        main.model_registry.register_transient([])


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
