"""The workflows the app builds, checked against a real ComfyUI server's nodes.

fixtures/comfyui_nodes.json holds what ComfyUI 0.50.0 answered for
GET /object_info. ComfyUI refuses a whole workflow (HTTP 400) when one node
misses a required input, and the job then runs on the built-in engine, so a
builder that forgets an input looks like a ComfyUI that is never used.
"""

import json
import pathlib
import sys
import unittest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.comfy_workflows import (  # type: ignore[import-not-found]
    COMFY_CHECKPOINTS,
    COMFY_SAMPLERS,
    build_image_workflow,
    build_video_workflow,
)

NODES = json.loads(
    (BACKEND_ROOT / "tests" / "fixtures" / "comfyui_nodes.json").read_text(encoding="utf-8"))["nodes"]

_LITERALS = {"INT": (int,), "FLOAT": (int, float), "STRING": (str,), "BOOLEAN": (bool,), "COMBO": (str,)}


def problems(workflow):
    """Every reason ComfyUI would refuse ``workflow``."""
    found = []
    for node_id, node in workflow.items():
        kind = node["class_type"]
        spec = NODES.get(kind)
        if spec is None:
            found.append(f"{node_id}: no node {kind}")
            continue
        for name, wanted in spec["required"].items():
            where = f"{kind}.{name}"
            if name not in node["inputs"]:
                found.append(f"{where}: missing")
                continue
            value = node["inputs"][name]
            if isinstance(value, list):
                source, slot = value
                made = NODES[workflow[source]["class_type"]]["output"][slot]
                if made != wanted["type"]:
                    found.append(f"{where}: gets {made}, needs {wanted['type']}")
            elif wanted["type"] not in _LITERALS:
                found.append(f"{where}: needs a link")
            elif not isinstance(value, _LITERALS[wanted["type"]]) or (
                    wanted["type"] != "BOOLEAN" and isinstance(value, bool)):
                found.append(f"{where}: {value!r} is not {wanted['type']}")
            elif wanted.get("options") and value not in wanted["options"]:
                found.append(f"{where}: {value!r} is not an option")
    return found


def image(**overrides):
    args = dict(model="sd-1-5", prompt="p", negative_prompt="n", width=512, height=512,
                steps=10, cfg_scale=5.0, scheduler="euler", seed=1)
    args.update(overrides)
    return build_image_workflow(**args)[0]


class ComfyNodeContractTests(unittest.TestCase):
    def test_every_image_model_and_scheduler_is_a_workflow_comfyui_accepts(self):
        for model in COMFY_CHECKPOINTS:
            for scheduler in COMFY_SAMPLERS:
                with self.subTest(model=model, scheduler=scheduler):
                    self.assertEqual(problems(image(model=model, scheduler=scheduler)), [])

    def test_the_video_workflow_is_one_comfyui_accepts(self):
        workflow, _ = build_video_workflow(
            model="svd", prompt="", image_filename="frame.png",
            width=1024, height=576, fps=8, steps=20, seed=1)
        self.assertEqual(problems(workflow), [])

    def test_the_check_itself_notices_a_missing_input(self):
        workflow = image()
        del workflow["5"]["inputs"]["steps"]
        self.assertEqual(problems(workflow), ["KSampler.steps: missing"])


if __name__ == "__main__":
    unittest.main()
