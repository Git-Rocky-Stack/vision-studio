"""Loaders read local files only: a render never downloads anything."""

import json
import os
import pathlib
import sys
from unittest import mock

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.pipeline_configs import flux_config_dir, single_file_config_dir  # noqa: E402
from foundry.runtime_resolver import PIPELINE_BY_FAMILY, _missing_components  # noqa: E402

CLIP_FILES = ("merges.txt", "vocab.json", "tokenizer_config.json")


@pytest.mark.parametrize("catalog_id,folders", [
    ("sd-1-5", {"text_encoder", "tokenizer", "unet", "vae", "scheduler"}),
    ("sdxl-base", {"text_encoder", "text_encoder_2", "tokenizer", "tokenizer_2", "unet", "vae", "scheduler"}),
])
def test_the_app_carries_the_config_of_every_checkpoint_family_it_opens(catalog_id, folders):
    config = single_file_config_dir(catalog_id, lambda _id: [])
    assert os.path.isfile(os.path.join(config, "model_index.json"))
    for folder in folders:
        assert os.listdir(os.path.join(config, folder)), folder
    for name in CLIP_FILES:
        assert os.path.isfile(os.path.join(config, "tokenizer", name))


def test_other_families_take_their_config_from_the_installed_model(tmp_path):
    folder = tmp_path / "sd3.5-medium"
    folder.mkdir()
    assert single_file_config_dir("sd3.5-medium", lambda _id: [str(folder)]) is None
    (folder / "model_index.json").write_text("{}")
    assert single_file_config_dir("sd3.5-medium", lambda _id: [str(folder)]) == str(folder)
    assert single_file_config_dir("sd3.5-medium", lambda _id: []) is None


@pytest.mark.parametrize("header,name,in_channels,guidance", [
    ({"img_in.weight": {"shape": [3072, 64]}}, "flux-schnell", 64, False),
    ({"img_in.weight": {"shape": [3072, 64]}, "guidance_in.in_layer.weight": {"shape": [1]}}, "flux-dev", 64, True),
    ({"model.diffusion_model.img_in.weight": {"shape": [3072, 384]},
      "model.diffusion_model.guidance_in.in_layer.weight": {"shape": [1]}}, "flux-fill", 384, True),
])
def test_a_flux_checkpoint_gets_the_config_that_matches_its_own_tensors(header, name, in_channels, guidance):
    config = flux_config_dir(header)
    assert os.path.basename(config) == name
    with open(os.path.join(config, "transformer", "config.json"), encoding="utf-8") as handle:
        values = json.load(handle)
    assert (values["in_channels"], values["guidance_embeds"]) == (in_channels, guidance)
    assert os.path.isfile(os.path.join(config, "scheduler", "scheduler_config.json"))


def test_the_transformer_in_the_checkpoint_is_not_a_missing_component(tmp_path):
    parts = tmp_path / "flux-schnell"
    (parts / "vae").mkdir(parents=True)
    (parts / "vae" / "model.safetensors").write_bytes(b"x")
    (parts / "model_index.json").write_text(json.dumps({
        "_class_name": "FluxPipeline", "transformer": ["diffusers", "FluxTransformer2DModel"],
        "vae": ["diffusers", "AutoencoderKL"], "text_encoder": ["transformers", "CLIPTextModel"]}))
    checkpoint = tmp_path / "flux1-schnell.safetensors"
    checkpoint.write_bytes(b"x")
    assert _missing_components({"locations": [str(checkpoint), str(parts)]}) == ["text_encoder"]
    assert _missing_components({"locations": [str(parts)]}) == ["transformer", "text_encoder"]


torch = pytest.importorskip("torch")
diffusers = pytest.importorskip("diffusers")

from utils import direct_generator as dg  # noqa: E402
from utils import direct_video_generator as dvg  # noqa: E402


def _plan(**kw):
    base = dict(
        refusal=None, pipeline_class="StableDiffusionXLPipeline", precision="fp32", offload=False,
        vae_tiling=False, single_file=False, checkpoint_path=None, load_source=None,
        config_dir=None, parts_dir=None)
    return mock.MagicMock(**{**base, **kw})


def _image_generator(tmp_path):
    generator = dg.DirectGenerator(str(tmp_path / "models"), str(tmp_path / "out"))
    generator.device = "cpu"
    return generator


def test_an_installed_pipeline_loads_from_disk_only(tmp_path):
    with mock.patch.object(diffusers.StableDiffusionXLPipeline, "from_pretrained") as load:
        _image_generator(tmp_path)._load_from_plan("m", _plan(load_source="C:/models/x"), False)
    assert load.call_args.args == ("C:/models/x",)
    assert load.call_args.kwargs["local_files_only"] is True


def test_a_checkpoint_loads_with_a_local_config_only(tmp_path):
    plan = _plan(single_file=True, checkpoint_path="C:/m/x.safetensors", config_dir="C:/cfg")
    with mock.patch.object(diffusers.StableDiffusionXLPipeline, "from_single_file") as load:
        _image_generator(tmp_path)._load_from_plan("m", plan, False)
    assert load.call_args.kwargs["config"] == "C:/cfg"
    assert load.call_args.kwargs["local_files_only"] is True


@pytest.mark.parametrize("plan", [
    _plan(load_source=None),
    _plan(single_file=True, checkpoint_path="C:/m/x.safetensors", config_dir=None),
])
def test_nothing_local_is_refused_and_never_fetched(tmp_path, plan):
    with mock.patch.object(diffusers.StableDiffusionXLPipeline, "from_pretrained") as a, \
            mock.patch.object(diffusers.StableDiffusionXLPipeline, "from_single_file") as b:
        with pytest.raises(dg.ModelLoadRefusedError, match="Foundry"):
            _image_generator(tmp_path)._load_from_plan("m", plan, False)
    a.assert_not_called()
    b.assert_not_called()


def test_flux_joins_its_checkpoint_with_the_shared_parts(tmp_path):
    plan = _plan(pipeline_class="FluxPipeline", single_file=True, checkpoint_path="C:/m/flux.safetensors",
                 config_dir="C:/cfg/flux-dev", parts_dir="C:/m/flux-schnell")
    with mock.patch.object(diffusers.FluxTransformer2DModel, "from_single_file") as transformer, \
            mock.patch.object(diffusers.FlowMatchEulerDiscreteScheduler, "from_pretrained") as scheduler, \
            mock.patch.object(diffusers.FluxPipeline, "from_pretrained") as load:
        _image_generator(tmp_path)._load_from_plan("flux-dev", plan, False)
    assert transformer.call_args.args == ("C:/m/flux.safetensors",)
    assert transformer.call_args.kwargs["config"] == "C:/cfg/flux-dev"
    assert transformer.call_args.kwargs["local_files_only"] is True
    assert load.call_args.args == ("C:/m/flux-schnell",)
    assert load.call_args.kwargs["transformer"] is transformer.return_value
    assert load.call_args.kwargs["scheduler"] is scheduler.return_value
    assert load.call_args.kwargs["local_files_only"] is True


def test_flux_without_the_shared_parts_says_what_to_install(tmp_path):
    plan = _plan(pipeline_class="FluxPipeline", single_file=True, checkpoint_path="C:/m/flux.safetensors",
                 config_dir="C:/cfg/flux-dev", parts_dir=None)
    with pytest.raises(dg.ModelLoadRefusedError, match=r"FLUX\.1 \[schnell\]"):
        _image_generator(tmp_path)._load_from_plan("flux-dev", plan, False)


def test_a_plan_never_carries_a_repository_name(tmp_path):
    import main
    record = {"id": "sdxl-base", "base_architecture": "sdxl", "capability": "image",
              "artifact_type": "checkpoint", "locations": [], "size": "6.9 GB", "format": "safetensors",
              "repo_id": "stabilityai/stable-diffusion-xl-base-1.0", "trust_remote_code": False}
    registry = mock.MagicMock()
    registry.get_record.return_value = record
    with mock.patch.object(main, "model_registry", registry):
        assert dg.resolve_plan("sdxl-base").load_source is None


@pytest.mark.parametrize("pipeline_class", ["StableVideoDiffusionPipeline", "LTXPipeline", "AnimateDiffPipeline"])
def test_video_models_load_from_disk_only(tmp_path, pipeline_class):
    generator = dvg.DirectVideoGenerator(str(tmp_path / "models"), str(tmp_path / "out"))
    generator.device = "cpu"
    plan = _plan(pipeline_class=pipeline_class)
    with mock.patch.object(getattr(diffusers, pipeline_class), "from_pretrained") as load:
        with pytest.raises(dg.ModelLoadRefusedError, match="Foundry"):
            generator._load_from_plan("m", plan, False)
        load.assert_not_called()
        for name in ("m", "animatediff/base", "animatediff/adapter"):
            (tmp_path / "models" / "diffusers" / name).mkdir(parents=True)
        with mock.patch.object(dvg, "MotionAdapter") as adapter:
            generator._load_from_plan("m", plan, False)
    assert load.call_args.kwargs["local_files_only"] is True
    if pipeline_class == "AnimateDiffPipeline":
        assert adapter.from_pretrained.call_args.kwargs["local_files_only"] is True
