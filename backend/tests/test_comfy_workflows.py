import pathlib
import sys
import unittest


BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.comfy_workflows import (  # type: ignore[import-not-found]
    COMFY_SAMPLERS,
    ComfyUnsupportedRequest,
    build_image_workflow,
    build_video_workflow,
    comfy_image_unsupported_reason,
    comfy_video_unsupported_reason,
    extract_history_image_outputs,
    extract_history_outputs,
)
from utils.direct_generator import SUPPORTED_SCHEDULERS  # type: ignore[import-not-found]


class ComfyWorkflowTests(unittest.TestCase):
    def test_build_image_workflow_selects_flux_nodes(self):
        workflow, seed = build_image_workflow(
            model="flux-dev",
            prompt="storm over the ocean",
            negative_prompt="",
            width=1024,
            height=768,
            steps=20,
            cfg_scale=1.0,
            scheduler="euler",
            seed=1234,
        )

        save_nodes = [node for node in workflow.values() if node["class_type"] == "SaveImage"]
        self.assertEqual(seed, 1234)
        self.assertEqual(len(save_nodes), 1)
        self.assertTrue(any(node["class_type"] == "CheckpointLoaderSimple" for node in workflow.values()))

    def test_extract_history_image_outputs_collects_filenames(self):
        history = {
            "prompt-1": {
                "outputs": {
                    "7": {
                        "images": [
                            {"filename": "image_001.png", "subfolder": "vision/job", "type": "output"},
                            {"filename": "image_002.png", "subfolder": "vision/job", "type": "output"},
                        ]
                    }
                }
            }
        }

        outputs = extract_history_image_outputs(history, "prompt-1")
        self.assertEqual(len(outputs), 2)
        self.assertEqual(outputs[0]["filename"], "image_001.png")
        self.assertEqual(outputs[1]["subfolder"], "vision/job")

    def test_extract_history_outputs_collects_video_kinds(self):
        history = {
            "p1": {"outputs": {"7": {
                "gifs": [{"filename": "clip.webp", "subfolder": "vid", "type": "output"}],
                "videos": [{"filename": "clip.mp4", "subfolder": "vid", "type": "output"}],
            }}}
        }
        outputs = extract_history_outputs(history, "p1", kinds=("images", "gifs", "videos"))
        names = sorted(item["filename"] for item in outputs)
        self.assertEqual(names, ["clip.mp4", "clip.webp"])

    def test_image_extractor_stays_image_only(self):
        history = {"p1": {"outputs": {"7": {"gifs": [{"filename": "x.webp"}]}}}}
        self.assertEqual(extract_history_image_outputs(history, "p1"), [])

    def test_build_video_workflow_has_save_and_sampler(self):
        workflow, seed = build_video_workflow(
            model="svd", prompt="waves", image_filename="frame.png",
            width=1024, height=576, fps=8, steps=20, seed=99,
        )
        self.assertEqual(seed, 99)
        class_types = {node["class_type"] for node in workflow.values()}
        self.assertIn("KSampler", class_types)
        self.assertTrue(any(ct.startswith("Save") for ct in class_types))

    def _image(self, **overrides):
        args = dict(model="flux-dev", prompt="p", negative_prompt="", width=512, height=512,
                    steps=10, cfg_scale=5.0, scheduler="euler", seed=1)
        args.update(overrides)
        return build_image_workflow(**args)[0]

    def test_every_accepted_scheduler_has_an_exact_comfy_sampler(self):
        self.assertEqual(set(COMFY_SAMPLERS), set(SUPPORTED_SCHEDULERS))
        sampler = self._image(model="sd-1-5", scheduler="DPM++ SDE Karras")["5"]["inputs"]
        self.assertEqual((sampler["sampler_name"], sampler["scheduler"]), ("dpmpp_sde", "karras"))
        sampler = self._image(model="sd-1-5", scheduler="UniPC")["5"]["inputs"]
        self.assertEqual(sampler["sampler_name"], "uni_pc")

    def test_a_model_with_no_comfy_checkpoint_is_refused_not_swapped_for_flux(self):
        with self.assertRaises(ComfyUnsupportedRequest):
            self._image(model="juggernaut-xl-custom")
        self.assertIn("juggernaut-xl-custom", comfy_image_unsupported_reason("juggernaut-xl-custom", "euler", False))
        self.assertEqual(self._image(model="sdxl-base")["1"]["inputs"]["ckpt_name"], "sdxl_base.safetensors")

    def test_flux_guidance_is_not_sent_as_cfg(self):
        # FLUX.1 [dev] takes its guidance as an input of its own. Sent as KSampler
        # cfg it runs a second, negative pass and burns the picture.
        workflow = self._image(model="flux-dev", cfg_scale=3.5)
        sampler = workflow["5"]["inputs"]
        self.assertEqual(sampler["cfg"], 1.0)
        guidance = workflow[sampler["positive"][0]]
        self.assertEqual(guidance["class_type"], "FluxGuidance")
        self.assertEqual(guidance["inputs"]["guidance"], 3.5)
        # [schnell] has no guidance input at all.
        workflow = self._image(model="flux-schnell", cfg_scale=3.5)
        self.assertEqual(workflow["5"]["inputs"]["cfg"], 1.0)
        self.assertNotIn("FluxGuidance", {node["class_type"] for node in workflow.values()})
        self.assertEqual(self._image(model="sd-1-5", cfg_scale=7.0)["5"]["inputs"]["cfg"], 7.0)

    def test_flow_matching_models_keep_their_own_sampler(self):
        # As on the built-in engine: Karras and SDE schedules break FLUX and SD 3.5.
        for model in ("flux-dev", "flux-schnell", "sd3.5-large", "sd3.5-medium"):
            sampler = self._image(model=model, scheduler="DPM++ SDE Karras")["5"]["inputs"]
            self.assertEqual((sampler["sampler_name"], sampler["scheduler"]), ("euler", "simple"))

    def test_only_the_named_models_are_handed_over(self):
        # A name that merely contains one is another model: it must not run as the base.
        for model in ("sdxl-refiner", "search-hf--me-dreamy-sdxl", "my-flux-dev-merge", "flux-fill"):
            self.assertIsNotNone(comfy_image_unsupported_reason(model, "euler", False), model)
        self.assertIsNotNone(comfy_video_unsupported_reason("my-svd-tune", False))

    def test_loras_keep_a_request_off_comfyui(self):
        self.assertIsNotNone(comfy_image_unsupported_reason("flux-dev", "euler", True))
        self.assertIsNone(comfy_image_unsupported_reason("flux-dev", "euler", False))
        self.assertIsNotNone(comfy_video_unsupported_reason("svd", True))

    def test_clip_skip_keeps_an_sd15_request_off_comfyui(self):
        # The fixed workflow has no CLIP layer node, so it would ignore it.
        self.assertIsNotNone(comfy_image_unsupported_reason("sd-1-5", "euler", False, clip_skip=2))
        self.assertIsNone(comfy_image_unsupported_reason("sd-1-5", "euler", False, clip_skip=1))
        self.assertIsNone(comfy_image_unsupported_reason("sdxl-base", "euler", False, clip_skip=2))

    def test_the_video_workflow_runs_svd_only(self):
        self.assertIsNone(comfy_video_unsupported_reason("svd-xt", False))
        self.assertIsNotNone(comfy_video_unsupported_reason("ltx-video", False))
        with self.assertRaises(ComfyUnsupportedRequest):
            build_video_workflow(model="ltx-video", prompt="", image_filename="f.png",
                                 width=512, height=512, fps=8, steps=10, seed=1)


if __name__ == "__main__":
    unittest.main()
