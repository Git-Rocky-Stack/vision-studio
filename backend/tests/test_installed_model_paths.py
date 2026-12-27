"""An installed model is complete, has a local path, and loads without the internet.

Field failure (4.0.1): SDXL finished downloading and read Ready, but its record
had no location, so the first render pulled the whole repository from Hugging
Face again. A pipeline folder also read Ready as soon as it held one file.
"""

import asyncio
import os
import pathlib
import sys
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.index_service import IndexService  # noqa: E402
from foundry.library_roots import RootsStore  # noqa: E402
from foundry.provisioning import install_layouts, load_provision_manifest  # noqa: E402
from foundry.registry import ModelRegistry  # noqa: E402
from utils.model_manager import ModelManager  # noqa: E402

CATALOG_PATH = str(BACKEND_ROOT / "foundry" / "verified-catalog.json")
MANIFEST = load_provision_manifest()


def _write(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as handle:
        handle.write(b"x")


def _library(tmp_path):
    models_dir = str(tmp_path / "models")
    layouts = install_layouts(MANIFEST, models_dir)
    manager = ModelManager(models_dir)
    manager.layouts = layouts
    asyncio.run(manager.scan_models())
    registry = ModelRegistry(
        models_dir=models_dir, catalog_path=CATALOG_PATH,
        status_provider=manager.get_record_status,
        location_provider=manager.installed_paths,
    )
    return models_dir, layouts, manager, registry


def _install(layouts, model_id, skip=()):
    folder, names = layouts[model_id]
    for name in names:
        if name not in skip:
            _write(os.path.join(folder, *name.split("/")))
    return folder, names


def test_a_downloaded_checkpoint_has_its_local_path_without_a_scan(tmp_path):
    models_dir, layouts, _manager, registry = _library(tmp_path)
    assert registry.get_record("sdxl-base")["locations"] == []
    _install(layouts, "sdxl-base")
    record = registry.get_record("sdxl-base")
    assert record["status"] == "ready"
    assert record["locations"] == [
        os.path.join(models_dir, "checkpoints", "sd_xl_base_1.0.safetensors")]


def test_a_pipeline_folder_is_ready_only_when_every_file_is_there(tmp_path):
    models_dir, layouts, _manager, registry = _library(tmp_path)
    last = layouts["svd"][1][-1]
    folder, _names = _install(layouts, "svd", skip=(last,))
    assert registry.get_record("svd")["status"] == "not_found"
    _write(os.path.join(folder, *last.split("/")))
    record = registry.get_record("svd")
    assert record["status"] == "ready"
    assert record["locations"] == [os.path.join(models_dir, "diffusers", "svd")]


def test_flux_schnell_needs_its_text_encoders_and_vae(tmp_path):
    models_dir, layouts, _manager, registry = _library(tmp_path)
    checkpoints = os.path.join(models_dir, "checkpoints")
    _write(os.path.join(checkpoints, "flux1-schnell.safetensors"))
    assert registry.get_record("flux-schnell")["status"] == "not_found"
    _install(layouts, "flux-schnell")
    record = registry.get_record("flux-schnell")
    assert record["status"] == "ready"
    assert record["locations"] == [
        os.path.join(checkpoints, "flux1-schnell.safetensors"),
        os.path.join(checkpoints, "flux-schnell"),
    ]


@pytest.mark.parametrize("model_id", [
    e["id"] for e in MANIFEST["auto_set"] if not e.get("manifest_only")])
def test_every_catalog_model_in_the_set_reads_ready_once_installed(tmp_path, model_id):
    _models_dir, layouts, _manager, registry = _library(tmp_path)
    assert registry.get_record(model_id)["status"] != "ready"
    _install(layouts, model_id)
    record = registry.get_record(model_id)
    assert record["status"] == "ready"
    assert record["locations"] and all(os.path.exists(p) for p in record["locations"])


@pytest.mark.parametrize("model_id", ["annotator-openpose", "flux-schnell", "svd"])
def test_deleting_a_model_removes_all_of_it_and_nothing_else(tmp_path, model_id):
    models_dir, layouts, manager, registry = _library(tmp_path)
    _install(layouts, "sdxl-base")
    folder, names = _install(layouts, model_id)
    assert registry.get_record(model_id)["status"] == "ready"
    assert asyncio.run(manager.delete_model(model_id)) is True
    assert not any(os.path.exists(os.path.join(folder, *n.split("/"))) for n in names)
    assert registry.get_record(model_id)["status"] == "not_found"
    assert registry.get_record("sdxl-base")["status"] == "ready"


def test_a_scan_does_not_list_an_installed_model_a_second_time(tmp_path):
    models_dir, layouts, _manager, registry = _library(tmp_path)
    for model_id in ("svd", "flux-schnell", "controlnet-canny-sd15", "animatediff", "sd-vae-ft-mse"):
        _install(layouts, model_id)
    before = {r["id"] for r in registry.list_records()}
    service = IndexService(
        registry=registry, roots_store=RootsStore(str(tmp_path / "roots.json")),
        models_dir=models_dir, state_path=str(tmp_path / "state.json"),
    )
    service.app_paths = {
        path: model_id for model_id in layouts
        for path in ModelManager.install_paths(model_id, layouts[model_id])}
    from foundry.hf_cache import HfCacheScan
    with mock.patch("foundry.index_service.scan_hf_cache", return_value=HfCacheScan()):
        service.scan()
    assert {r["id"] for r in registry.list_records()} == before
    assert registry.get_record("flux-schnell")["locations"][0].endswith("flux1-schnell.safetensors")
