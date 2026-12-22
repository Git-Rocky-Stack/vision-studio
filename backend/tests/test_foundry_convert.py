"""pickle -> safetensors conversion. torch.load(weights_only=True) is the
security boundary: tensor deserialization only, never arbitrary unpickling."""

import sys
import unittest
from unittest.mock import MagicMock, patch

import pathlib

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.convert import ConvertUnavailableError, convert_pickle_to_safetensors


class ConvertTests(unittest.TestCase):
    def test_torch_missing_raises_typed_unavailable(self):
        with patch.dict(sys.modules, {"torch": None, "safetensors.torch": None}):
            with self.assertRaises(ConvertUnavailableError):
                convert_pickle_to_safetensors("in.ckpt", "out.safetensors")

    def test_weights_only_true_is_mandatory(self):
        torch = MagicMock()
        torch.load.return_value = {"w": MagicMock(shape=(1,))}
        st = MagicMock()
        with patch.dict(sys.modules, {"torch": torch, "safetensors": MagicMock(torch=st), "safetensors.torch": st}):
            with patch("foundry.convert.os.replace"):
                convert_pickle_to_safetensors("in.ckpt", "out.safetensors")
        self.assertTrue(torch.load.call_args.kwargs.get("weights_only"))

    def test_state_dict_container_unwrapped(self):
        inner = {"w": MagicMock(shape=(1,))}
        torch = MagicMock()
        torch.load.return_value = {"state_dict": inner, "epoch": 3}
        st = MagicMock()
        with patch.dict(sys.modules, {"torch": torch, "safetensors": MagicMock(torch=st), "safetensors.torch": st}):
            with patch("foundry.convert.os.replace"):
                convert_pickle_to_safetensors("in.ckpt", "out.safetensors")
        saved = st.save_file.call_args.args[0]
        self.assertIn("w", saved)
        self.assertNotIn("epoch", saved)

    def test_no_tensors_error_names_basename_not_full_path(self):
        # Codex M4 review L-1: the route echoes this message to the renderer;
        # absolute local paths stay in logs, never in API error details.
        # Path built with os.path.join: basename() splits on the HOST
        # separator, and CI runs this on both Linux and Windows.
        import os

        src = os.path.join("secret-dir", "deep", "model.ckpt")
        torch = MagicMock()
        torch.load.return_value = {"epoch": 3}
        st = MagicMock()
        with patch.dict(sys.modules, {"torch": torch, "safetensors": MagicMock(torch=st), "safetensors.torch": st}):
            with self.assertRaises(ValueError) as ctx:
                convert_pickle_to_safetensors(src, "out.safetensors")
        self.assertIn("model.ckpt", str(ctx.exception))
        self.assertNotIn("secret-dir", str(ctx.exception))

    def test_save_goes_through_temp_then_replace(self):
        torch = MagicMock()
        torch.load.return_value = {"w": MagicMock(shape=(1,))}
        st = MagicMock()
        with patch.dict(sys.modules, {"torch": torch, "safetensors": MagicMock(torch=st), "safetensors.torch": st}):
            with patch("foundry.convert.os.replace") as replace:
                convert_pickle_to_safetensors("in.ckpt", "out.safetensors")
        tmp_path = st.save_file.call_args.args[1]
        self.assertTrue(tmp_path.endswith(".converting"))
        replace.assert_called_once_with(tmp_path, "out.safetensors")

    def _convert_with_load(self, load_effect=None, load_value=None):
        import os

        src = os.path.join("secret-dir", "model.ckpt")
        torch = MagicMock()
        if load_effect is not None:
            torch.load.side_effect = load_effect
        else:
            torch.load.return_value = load_value
        st = MagicMock()
        with patch.dict(sys.modules, {"torch": torch, "safetensors": MagicMock(torch=st), "safetensors.torch": st}):
            with self.assertRaises(ValueError) as ctx:
                convert_pickle_to_safetensors(src, "out.safetensors")
        st.save_file.assert_not_called()
        self.assertNotIn("secret-dir", str(ctx.exception))
        return str(ctx.exception)

    def test_an_unloadable_file_is_a_value_error_naming_only_the_file(self):
        import pickle

        for error in (
            pickle.UnpicklingError("Weights only load failed: GLOBAL os.system"),
            RuntimeError("PytorchStreamReader failed reading zip archive"),
            EOFError("Ran out of input"),
        ):
            with self.subTest(error=type(error).__name__):
                message = self._convert_with_load(load_effect=error)
                self.assertIn("model.ckpt", message)
                self.assertIn(type(error).__name__, message)

    def test_a_checkpoint_that_is_not_a_mapping_has_no_tensors(self):
        self.assertIn("no tensors", self._convert_with_load(load_value=[1, 2, 3]))


if __name__ == "__main__":
    unittest.main()
