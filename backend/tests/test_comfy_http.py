"""ComfyUIClient against a real HTTP and WebSocket server that speaks ComfyUI's API."""

import asyncio
import json
import pathlib
import sys

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

web = pytest.importorskip("aiohttp.web")
from aiohttp.test_utils import TestServer  # noqa: E402

from utils.comfy_client import ComfyUIClient, ComfyPromptRefused  # noqa: E402
from utils.direct_generator import GenerationCancelled  # noqa: E402

GRAPH = {"1": {"class_type": "SaveImage", "inputs": {}}}


class FakeComfy:
    """The endpoints the client uses, with the answers ComfyUI gives."""

    def __init__(self):
        self.calls, self.running, self.finished = [], [], False
        self.refuse = None
        self.sockets = []
        self.app = web.Application()
        self.app.add_routes([
            web.get("/system_stats", lambda _r: web.json_response({"system": {}})),
            web.get("/ws", self.socket),
            web.post("/prompt", self.prompt),
            web.get("/history/{id}", self.history),
            web.get("/queue", self.queue),
            web.post("/queue", self.record),
            web.post("/interrupt", self.record),
            web.post("/upload/image", self.upload),
            web.get("/view", self.view),
        ])

    async def socket(self, request):
        socket = web.WebSocketResponse()
        await socket.prepare(request)
        self.sockets.append((request.query["clientId"], socket))
        async for _message in socket:
            pass
        return socket

    async def prompt(self, request):
        self.calls.append(("/prompt", await request.json()))
        if self.refuse:
            return web.json_response(self.refuse, status=400)
        self.running = ["p1"]
        return web.json_response({"prompt_id": "p1", "number": 1, "node_errors": {}})

    async def history(self, request):
        if not self.finished:
            return web.json_response({})
        return web.json_response({request.match_info["id"]: {
            "status": {"status_str": "success", "completed": True, "messages": []},
            "outputs": {"9": {"images": [{"filename": "a b.png", "subfolder": "job", "type": "output"}]}},
        }})

    async def queue(self, _request):
        return web.json_response({"queue_running": [[1, name, {}] for name in self.running], "queue_pending": []})

    async def record(self, request):
        self.calls.append((request.path, await request.json()))
        return web.Response()

    async def upload(self, request):
        form = await request.post()
        self.calls.append(("/upload/image", {
            "name": form["image"].filename, "bytes": form["image"].file.read(), "overwrite": form["overwrite"]}))
        return web.json_response({"name": form["image"].filename, "subfolder": "", "type": "input"})

    async def view(self, request):
        self.calls.append(("/view", dict(request.query)))
        return web.Response(body=b"picture")


def _run(scenario):
    async def body():
        comfy = FakeComfy()
        server = TestServer(comfy.app)
        await server.start_server()
        client = ComfyUIClient(f"http://127.0.0.1:{server.port}")
        try:
            await client.connect()
            await asyncio.wait_for(scenario(comfy, client), timeout=20)
        finally:
            await client.disconnect()
            await server.close()
    asyncio.run(body())


def test_a_prompt_runs_reports_progress_and_its_picture_is_fetched():
    async def scenario(comfy, client):
        prompt_id = await client.queue_prompt(GRAPH)
        assert comfy.calls == [("/prompt", {"prompt": GRAPH, "client_id": client.client_id})]
        # Progress is sent to the socket that carries the prompt's client id.
        (client_id, socket), = comfy.sockets
        assert client_id == client.client_id
        progress = []

        def report(value):
            progress.append(value)
            if len(progress) == 2:
                comfy.finished = True

        await socket.send_str(json.dumps(
            {"type": "progress", "data": {"value": 5, "max": 10, "prompt_id": prompt_id}}))
        while client.prompt_progress(prompt_id) == client.prompt_progress("other"):
            await asyncio.sleep(0.01)
        waiting = asyncio.create_task(client.wait_for_prompt_completion(
            prompt_id, poll_interval=0.01, progress_callback=report))
        while not progress:
            await asyncio.sleep(0.01)
        await socket.send_str(json.dumps(
            {"type": "progress", "data": {"value": 10, "max": 10, "prompt_id": prompt_id}}))
        output, = await waiting
        assert progress == sorted(progress) and len(progress) == 3 and progress[-1] == 95.0
        assert await client.get_image(output["filename"], output["subfolder"], output["type"]) == b"picture"
        assert comfy.calls[-1] == ("/view", {"filename": "a b.png", "subfolder": "job", "type": "output"})
    _run(scenario)


@pytest.mark.parametrize("running, interrupts", [(["p1"], [("/interrupt", {"prompt_id": "p1"})]), (["other"], [])])
def test_cancel_leaves_the_queue_and_stops_only_its_own_prompt(running, interrupts):
    async def scenario(comfy, client):
        await client.queue_prompt(GRAPH)
        comfy.running = running
        with pytest.raises(GenerationCancelled):
            await client.wait_for_prompt_completion("p1", poll_interval=0.01, should_cancel=lambda: True)
        assert comfy.calls[1:] == [("/queue", {"delete": ["p1"]}), *interrupts]
    _run(scenario)


def test_a_refused_prompt_says_why():
    async def scenario(comfy, client):
        comfy.refuse = {"error": {"type": "prompt_outputs_failed_validation", "message": "Prompt outputs failed validation"},
                        "node_errors": {"1": {"class_type": "SaveImage", "errors": [
                            {"type": "required_input_missing", "message": "Required input is missing", "details": "images"}]}}}
        with pytest.raises(ComfyPromptRefused, match="Required input is missing"):
            await client.queue_prompt(GRAPH)
    _run(scenario)


def test_a_start_frame_is_uploaded_as_an_input_image(tmp_path):
    frame = tmp_path / "frame.png"
    frame.write_bytes(b"pixels")

    async def scenario(comfy, client):
        assert await client.upload_image(str(frame)) == "frame.png"
        assert comfy.calls == [("/upload/image", {"name": "frame.png", "bytes": b"pixels", "overwrite": "true"})]
    _run(scenario)
