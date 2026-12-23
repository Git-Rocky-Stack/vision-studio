import pathlib
import sys
import tempfile
import unittest

from PIL import Image


BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.image_ops import apply_crop_and_transform  # type: ignore[import-not-found]


class ImageOpsTests(unittest.TestCase):
    def test_apply_crop_and_transform_writes_expected_dimensions(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            source_path = pathlib.Path(temp_dir) / "source.png"
            output_path = pathlib.Path(temp_dir) / "cropped.png"
            Image.new("RGB", (120, 90), color="red").save(source_path)

            result = apply_crop_and_transform(
                str(source_path),
                str(output_path),
                crop_box={"left": 10, "top": 5, "width": 40, "height": 30},
                rotation=90,
                flip_horizontal=False,
                flip_vertical=False,
            )

            with Image.open(result["output_path"]) as saved:
                self.assertEqual(saved.size, (30, 40))

    def _rotate(self, temp_dir, rotation):
        """A black square with a white right half, rotated by the crop route's helper."""
        source_path = pathlib.Path(temp_dir) / "source.png"
        source = Image.new("RGB", (100, 100), color="black")
        source.paste("white", (50, 0, 100, 100))
        source.save(source_path)
        result = apply_crop_and_transform(
            str(source_path), str(pathlib.Path(temp_dir) / "out.png"), rotation=rotation
        )
        with Image.open(result["output_path"]) as saved:
            return saved.convert("RGBA")

    def test_a_half_degree_rotation_is_applied_not_truncated(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            half = self._rotate(temp_dir, 12.5)
            whole = self._rotate(temp_dir, 12)
            self.assertNotEqual(half.tobytes(), whole.tobytes())
            # The frame grows to hold the turned image; new corners are transparent.
            self.assertGreater(half.width, 100)
            self.assertEqual(half.getpixel((0, 0))[3], 0)

    def test_a_small_rotation_keeps_edges_smooth(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            rotated = self._rotate(temp_dir, 3.5)
            middle = [rotated.getpixel((x, rotated.height // 2))[0] for x in range(30, 75)]
            blended = [value for value in middle if 0 < value < 255]
            self.assertTrue(blended, "the black to white edge is a hard stair step")

    def test_a_quarter_turn_stays_pixel_exact(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            turned = self._rotate(temp_dir, 90)
            self.assertEqual(turned.size, (100, 100))
            self.assertEqual({pixel for _, pixel in turned.getcolors()},
                             {(0, 0, 0, 255), (255, 255, 255, 255)})


if __name__ == "__main__":
    unittest.main()
