"""B6: the loopback backend answers only loopback Host headers (DNS rebinding)."""

import pathlib
import sys

from fastapi.testclient import TestClient

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import main  # noqa: E402


def test_the_default_allow_list_is_the_loopback_names():
    assert main.allowed_backend_hosts({}) == ["127.0.0.1", "localhost"]
    assert main.allowed_backend_hosts({"VISION_STUDIO_BACKEND_HOST": "127.0.0.1"}) == ["127.0.0.1", "localhost"]


def test_a_deliberate_lan_bind_accepts_any_host():
    assert main.allowed_backend_hosts({"VISION_STUDIO_BACKEND_HOST": "0.0.0.0"}) == ["*"]


def test_extra_hosts_come_from_the_environment():
    hosts = main.allowed_backend_hosts({"VISION_STUDIO_ALLOWED_HOSTS": "testserver, studio.test"})
    assert hosts == ["127.0.0.1", "localhost", "testserver", "studio.test"]


def test_a_rebound_domain_is_refused_and_loopback_names_are_served():
    client = TestClient(main.app)
    refused = client.get("/outputs/anything.png", headers={"Host": "attacker.example:8000"})
    assert refused.status_code == 400

    for host in ("127.0.0.1:8000", "localhost:8000"):
        response = client.get("/outputs/missing.png", headers={"Host": host})
        assert response.status_code == 404, host
