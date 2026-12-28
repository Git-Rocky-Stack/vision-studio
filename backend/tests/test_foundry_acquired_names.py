"""A model downloaded from Discover keeps its name and repository in the library."""

import pathlib
import sys

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.index_service import IndexService  # type: ignore[import-not-found]
from foundry.library_roots import RootsStore
from foundry.registry import ModelRegistry
from tests.foundry_fixtures import LORA_TENSORS, make_safetensors

CATALOG = BACKEND_ROOT / "foundry" / "verified-catalog.json"
RECORD = {
    "id": "search-hf--someone-monet", "name": "someone/monet", "repo_id": "someone/monet",
    "source": "huggingface", "artifact_type": "diffusers-pipeline", "license": "mit",
}


@pytest.fixture
def library(tmp_path):
    models = tmp_path / "models"

    def open_library():
        registry = ModelRegistry(models_dir=str(models), catalog_path=str(CATALOG))
        service = IndexService(
            registry=registry, roots_store=RootsStore(str(tmp_path / "roots.json")),
            models_dir=str(models), state_path=str(tmp_path / "state.json"))
        return registry, service

    return models, open_library


def loras(registry):
    return [record for record in registry.list_records() if record["artifact_type"] == "lora"
            and record["source"] == "linked"]


def lora_file(folder, name, seed=1):
    make_safetensors(str(folder / name), {**LORA_TENSORS, f"lora_unet_mid_block_{seed}.lora_up.weight": [seed, 4]})


def test_the_only_file_of_a_download_takes_its_name_and_repository(library):
    models, open_library = library
    folder = models / "diffusers" / RECORD["id"]
    lora_file(folder, "pytorch_lora_weights.safetensors")
    registry, service = open_library()
    service.note_acquired(RECORD, str(folder))
    service.scan()
    [record] = loras(registry)
    assert (record["name"], record["repo_id"], record["license"]) == ("someone/monet", "someone/monet", "mit")
    assert record["id"].startswith("local-")  # the delete route knows it as the app's own file

    registry, service = open_library()  # after a restart
    service.scan()
    assert loras(registry)[0]["name"] == "someone/monet"


def test_a_download_with_several_models_tells_them_apart(library):
    models, open_library = library
    folder = models / "diffusers" / RECORD["id"]
    lora_file(folder, "soft.safetensors", 1)
    lora_file(folder, "bold.safetensors", 2)
    registry, service = open_library()
    service.note_acquired(RECORD, str(folder))
    service.scan()
    records = loras(registry)
    assert sorted(record["name"] for record in records) == ["someone/monet: bold", "someone/monet: soft"]
    # A hosted run loads a repository's own weight file, which may be the other one.
    assert {record["repo_id"] for record in records} == {None}


def test_a_single_file_download_is_matched_by_its_path(library):
    models, open_library = library
    lora_file(models / "loras", "search-civitai--1-2.safetensors", 1)
    lora_file(models / "loras", "mine.safetensors", 2)
    registry, service = open_library()
    service.note_acquired({"id": "search-civitai--1-2", "name": "Monet Style", "repo_id": None},
                          str(models / "loras" / "search-civitai--1-2.safetensors"))
    service.scan()
    assert sorted(record["name"] for record in loras(registry)) == ["Monet Style", "mine"]


def test_a_removed_download_is_forgotten(library):
    models, open_library = library
    path = models / "loras" / "search-civitai--1-2.safetensors"
    lora_file(path.parent, path.name)
    _, service = open_library()
    service.note_acquired({"id": "search-civitai--1-2", "name": "Monet Style"}, str(path))
    service.scan()
    path.unlink()
    service.scan()
    lora_file(path.parent, path.name, 3)
    registry, service = open_library()
    service.scan()
    assert loras(registry)[0]["name"] == "search-civitai--1-2"
