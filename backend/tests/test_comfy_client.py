import asyncio
import pathlib
import sys
import unittest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.comfy_client import ComfyPromptFailed, ComfyUIClient  # type: ignore[import-not-found]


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
