import asyncio
import pathlib
import sys
import unittest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.comfy_client import (  # type: ignore[import-not-found]
    ComfyPromptFailed,
    ComfyUIClient,
    checkpoint_names_from_object_info,
)


class CheckpointNamesTests(unittest.TestCase):
    """GET /object_info/CheckpointLoaderSimple: input.required.ckpt_name[0]."""

    def test_reads_the_classic_combo_list(self):
        info = {
            "CheckpointLoaderSimple": {
                "input": {"required": {"ckpt_name": [["flux1-dev.safetensors", "sdxl/base.safetensors"]]}},
            }
        }
        self.assertEqual(
            checkpoint_names_from_object_info(info),
            ["flux1-dev.safetensors", "sdxl/base.safetensors"],
        )

    def test_reads_the_newer_combo_options_shape(self):
        info = {
            "CheckpointLoaderSimple": {
                "input": {"required": {"ckpt_name": ["COMBO", {"options": ["a.safetensors", "b.ckpt"]}]}},
            }
        }
        self.assertEqual(checkpoint_names_from_object_info(info), ["a.safetensors", "b.ckpt"])

    def test_an_unexpected_shape_lists_nothing(self):
        for info in ({}, {"CheckpointLoaderSimple": {}}, {"CheckpointLoaderSimple": {"input": {"required": {}}}},
                     {"CheckpointLoaderSimple": {"input": {"required": {"ckpt_name": "x"}}}}):
            self.assertEqual(checkpoint_names_from_object_info(info), [])

    def test_keeps_only_text_names(self):
        info = {"CheckpointLoaderSimple": {"input": {"required": {"ckpt_name": [["ok.safetensors", 3, None]]}}}}
        self.assertEqual(checkpoint_names_from_object_info(info), ["ok.safetensors"])

    def test_asks_object_info_for_the_checkpoint_loader(self):
        client = ComfyUIClient("127.0.0.1:8188")
        requested = []

        class FakeResponse:
            status = 200

            async def json(self):
                return {"CheckpointLoaderSimple": {"input": {"required": {"ckpt_name": [["m.safetensors"]]}}}}

            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

        class FakeSession:
            def get(self, url, **kwargs):
                requested.append(url)
                return FakeResponse()

        client._session = FakeSession()  # type: ignore[assignment]
        self.assertEqual(asyncio.run(client.get_checkpoint_names()), ["m.safetensors"])
        self.assertEqual(requested, ["http://127.0.0.1:8188/object_info/CheckpointLoaderSimple"])


class ComfyClientPollTests(unittest.TestCase):
    def test_wait_collects_video_kinds(self):
        client = ComfyUIClient()

        async def fake_history(prompt_id=None):
            return {"p1": {"outputs": {"7": {"gifs": [{"filename": "clip.webp"}]}}}}

        client.get_history = fake_history  # type: ignore[assignment]

        outputs = asyncio.run(
            client.wait_for_prompt_completion("p1", poll_interval=0.0, kinds=("images", "gifs", "videos"))
        )
        self.assertEqual(outputs[0]["filename"], "clip.webp")

    def _wait_with_history(self, entry):
        client = ComfyUIClient()
        calls = []

        async def fake_history(prompt_id=None):
            calls.append(prompt_id)
            return {"p1": entry}

        client.get_history = fake_history  # type: ignore[assignment]
        return client, calls

    def test_a_node_error_fails_the_job_at_once_with_the_cause(self):
        client, calls = self._wait_with_history({
            "outputs": {},
            "status": {
                "status_str": "error",
                "completed": False,
                "messages": [
                    ["execution_start", {"prompt_id": "p1"}],
                    ["execution_error", {
                        "node_type": "KSampler",
                        "exception_message": "CUDA out of memory",
                    }],
                ],
            },
        })

        with self.assertRaises(ComfyPromptFailed) as raised:
            asyncio.run(client.wait_for_prompt_completion("p1", poll_interval=0.0, timeout_seconds=60))

        self.assertEqual(str(raised.exception), "ComfyUI failed in KSampler: CUDA out of memory")
        self.assertEqual(len(calls), 1)

    def test_a_completed_run_with_no_output_fails_instead_of_waiting(self):
        client, calls = self._wait_with_history({
            "outputs": {"9": {"text": ["done"]}},
            "status": {"status_str": "success", "completed": True, "messages": []},
        })

        with self.assertRaises(ComfyPromptFailed):
            asyncio.run(client.wait_for_prompt_completion("p1", poll_interval=0.0, timeout_seconds=60))
        self.assertEqual(len(calls), 1)

    def test_a_prompt_still_running_keeps_polling(self):
        client = ComfyUIClient()
        replies = [
            {},
            {"p1": {"outputs": {"3": {"images": [{"filename": "out.png"}]}},
                    "status": {"status_str": "success", "completed": True}}},
        ]

        async def fake_history(prompt_id=None):
            return replies.pop(0)

        client.get_history = fake_history  # type: ignore[assignment]

        outputs = asyncio.run(client.wait_for_prompt_completion("p1", poll_interval=0.0))
        self.assertEqual(outputs[0]["filename"], "out.png")


if __name__ == "__main__":
    unittest.main()
