"""foundry.layout: the one models-tree layout acquisition and resolution share."""
import os
import pathlib
import sys
import unittest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.layout import direct_filename, direct_path, target_dir  # type: ignore[import-not-found]

M = os.path.join("root", "models")


class TargetDirTests(unittest.TestCase):
    def test_single_files_share_a_folder_per_type(self):
        self.assertEqual(target_dir(M, "a", "checkpoint"), os.path.join(M, "checkpoints"))
        self.assertEqual(target_dir(M, "a", "lora"), os.path.join(M, "loras"))
        self.assertEqual(target_dir(M, "a", "vae"), os.path.join(M, "vaes"))
        self.assertEqual(target_dir(M, "a", "embedding"), os.path.join(M, "embeddings"))
        self.assertEqual(target_dir(M, "a", "annotator"), os.path.join(M, "annotators"))

    def test_pipelines_live_under_diffusers_by_id(self):
        for kind in ("diffusers-pipeline", "motion-adapter"):
            self.assertEqual(target_dir(M, "p", kind), os.path.join(M, "diffusers", "p"))

    def test_multi_file_and_edit_types_get_a_folder_per_id(self):
        for kind in ("controlnet", "ip-adapter", "edit-model", "text-embedder"):
            self.assertEqual(target_dir(M, "x", kind), os.path.join(M, kind, "x"))

    def test_unknown_or_missing_type_falls_back_to_checkpoints(self):
        self.assertEqual(target_dir(M, "a", None), os.path.join(M, "checkpoints"))
        self.assertEqual(target_dir(M, "a", "mystery"), os.path.join(M, "checkpoints"))


class DirectFileTests(unittest.TestCase):
    def test_extension_tracks_the_format(self):
        self.assertEqual(direct_filename("edit-gfpgan-v14", "pickle"), "edit-gfpgan-v14.ckpt")
        self.assertEqual(direct_filename("edit-u2net", "ONNX"), "edit-u2net.onnx")
        self.assertEqual(direct_filename("x", None), "x.safetensors")

    def test_direct_path_joins_the_folder_and_the_name(self):
        self.assertEqual(
            direct_path(M, "edit-u2net", "edit-model", "onnx"),
            os.path.join(M, "edit-model", "edit-u2net", "edit-u2net.onnx"),
        )
        self.assertEqual(
            direct_path(M, "civitai-42", "checkpoint", None),
            os.path.join(M, "checkpoints", "civitai-42.safetensors"),
        )


if __name__ == "__main__":
    unittest.main()
