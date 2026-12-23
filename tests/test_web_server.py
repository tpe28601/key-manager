"""HTTP layer of the web mode: argument errors and keep-alive connections."""
from __future__ import annotations

import io
import json
import time

import pytest

from key_manager.web import server


@pytest.fixture()
def handler():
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

    TestHandler.port = 8730
    TestHandler.calls = calls
    return TestHandler


class MemorySocket:
    """Feeds bytes straight to the handler: security software may intercept loopback HTTP."""

    def __init__(self, data):
        self.rfile, self.sent = io.BytesIO(data), b""

    def makefile(self, mode, bufsize=-1):
        return self.rfile

    def sendall(self, data):
        self.sent += bytes(data)

    def settimeout(self, value):
        pass


def raw(handler, *requests):
    """Handle everything as one connection and return all the bytes that come back."""
    sock = MemorySocket(b"".join(requests))
    handler(sock, ("127.0.0.1", 0), None)
    return sock.sent


def head(handler, line, *headers):
    lines = [line, f"Host: 127.0.0.1:{handler.port}", *headers]
    return ("\r\n".join(lines) + "\r\n\r\n").encode("ascii")


def call(handler, name, args):
    body = json.dumps({"args": args}).encode("ascii")
    data = raw(handler, head(handler, f"POST /api/{name} HTTP/1.1", *POST, f"Content-Length: {len(body)}"), body)
    status, payload = data.split(b"\r\n\r\n", 1)
    return int(status.split()[1]), json.loads(payload)


POST = ("X-Toolbox-Request: 1", "Content-Type: application/json")


# ---- 20: only a wrong call is BAD_ARGS ----

@pytest.mark.parametrize("args", [[], ["a", "b", "c"]])
def test_wrong_number_of_arguments_is_bad_args(handler, args):
    status, body = call(handler, "echo", args)
    assert (status, body["error"]["code"]) == (400, "BAD_ARGS")
    assert handler.calls == []


def test_type_error_inside_a_method_is_internal(handler):
    status, body = call(handler, "broken", ["x"])
    assert (status, body["error"]["code"]) == (500, "INTERNAL")


def test_correct_calls_still_work(handler):
    assert call(handler, "echo", ["a", "b"]) == (200, {"ok": True, "value": "a", "extra": "b"})
    assert call(handler, "ping", []) == (200, {"ok": True})


# ---- 21: a body the server did not read must not become the next request ----

BODY = b'{"args": ["x"]}'


@pytest.mark.parametrize("length", [["Transfer-Encoding: chunked"], ["Transfer-Encoding: chunked", "Content-Length: 5"]])
def test_chunked_body_is_rejected_and_closes_the_connection(handler, length):
    chunked = b"%x\r\n%s\r\n0\r\n\r\n" % (len(BODY), BODY)
    data = raw(handler, head(handler, "POST /api/echo HTTP/1.1", *POST, *length), chunked,
               head(handler, "GET /api/health HTTP/1.1"))
    assert data.startswith(b"HTTP/1.1 411 ")
    assert data.count(b"HTTP/1.1 ") == 1
    assert b"connection: close" in data.lower()
    assert handler.calls == []


@pytest.mark.parametrize("line,extra,status", [
    ("POST /api/ping HTTP/1.1", POST, b"200"),
    ("GET /api/health HTTP/1.1", ("Content-Length: 15",), b"200"),
    ("GET /api/health HTTP/1.1", ("Transfer-Encoding: chunked",), b"200"),
])
def test_unread_body_closes_the_connection(handler, line, extra, status):
    data = raw(handler, head(handler, line, *extra), BODY, b"\r\n", head(handler, "GET /api/health HTTP/1.1"))
    assert data.startswith(b"HTTP/1.1 " + status)
    assert data.count(b"HTTP/1.1 ") == 1 and b"Error response" not in data
    assert b"connection: close" in data.lower()


@pytest.mark.parametrize("lengths", [["-1"], ["1_5"], ["+15"], ["abc"], ["15", "3"]])
def test_invalid_content_length_is_rejected(handler, lengths):
    data = raw(handler, head(handler, "POST /api/echo HTTP/1.1", *POST, *(f"Content-Length: {n}" for n in lengths)),
               BODY, head(handler, "GET /api/health HTTP/1.1"))
    assert data.startswith(b"HTTP/1.1 400 ")
    assert data.count(b"HTTP/1.1 ") == 1
    assert handler.calls == []


def test_cut_off_body_does_not_run_the_method(handler):
    data = raw(handler, head(handler, "POST /api/ping HTTP/1.1", *POST, "Content-Length: 50"), b"{}")
    assert data.startswith(b"HTTP/1.1 400 ")
    assert handler.calls == []


def test_complete_requests_share_one_connection(handler):
    one = head(handler, "POST /api/echo HTTP/1.1", *POST, f"Content-Length: {len(BODY)}") + BODY
    data = raw(handler, one, head(handler, "GET /api/health HTTP/1.1"), one)
    assert data.count(b"HTTP/1.1 200 ") == 3
    assert handler.calls == ["x", "x"]
