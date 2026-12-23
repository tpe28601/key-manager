"""HTTP layer of the web mode: argument errors."""
from __future__ import annotations

import http.client
import json
import threading
import time

import pytest

from key_manager.web import server


@pytest.fixture()
def port():
    calls = []

    def echo(value, extra=""):
        calls.append(value)
        return {"ok": True, "value": value, "extra": extra}

    def broken(value=""):
        return len(5)

    def ping():
        calls.append("ping")
        return {"ok": True}

    class TestHandler(server.Handler):
        api_map = {"echo": echo, "broken": broken, "ping": ping}
        started_at = time.time()

    httpd = server.LocalServer(("127.0.0.1", 0), TestHandler)
    httpd.daemon_threads = True
    TestHandler.port = httpd.server_address[1]
    TestHandler.calls = calls
    thread = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
    thread.start()
    yield TestHandler
    httpd.shutdown()
    httpd.server_close()


def call(handler, name, args):
    conn = http.client.HTTPConnection("127.0.0.1", handler.port, timeout=5)
    try:
        conn.request("POST", f"/api/{name}", json.dumps({"args": args}),
                     {"Content-Type": "application/json", "X-Toolbox-Request": "1"})
        response = conn.getresponse()
        return response.status, json.loads(response.read())
    finally:
        conn.close()


# ---- 20: only a wrong call is BAD_ARGS ----

@pytest.mark.parametrize("args", [[], ["a", "b", "c"]])
def test_wrong_number_of_arguments_is_bad_args(port, args):
    status, body = call(port, "echo", args)
    assert (status, body["error"]["code"]) == (400, "BAD_ARGS")
    assert port.calls == []


def test_type_error_inside_a_method_is_internal(port):
    status, body = call(port, "broken", ["x"])
    assert (status, body["error"]["code"]) == (500, "INTERNAL")


def test_correct_calls_still_work(port):
    assert call(port, "echo", ["a", "b"]) == (200, {"ok": True, "value": "a", "extra": "b"})
    assert call(port, "ping", []) == (200, {"ok": True})
