"""Stdlib hub client tests: fail-open when disabled, unset, or unreachable."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from json import dumps, loads
from threading import Thread
import unittest

from council.hub_client import (
    DEFAULT_COUNCIL_HUB_URL,
    NEMOTRON_HUB_NODES,
    call_hub_tool,
    hub_configured,
    query_knowledge,
    read_hub_config,
    read_hub_events,
    route_nemotron,
    send_hub,
)

TOKEN = "hub-test-token-canary-never-log"


class _HubHandler(BaseHTTPRequestHandler):
    last = None

    def log_message(self, format, *args):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = loads(self.rfile.read(length).decode("utf-8"))
        _HubHandler.last = {
            "path": self.path,
            "auth": self.headers.get("Authorization"),
            "body": body,
        }
        structured = {"ok": True, "grantsAuthority": False, "echo": body.get("params")}
        if body.get("params", {}).get("name") == "hub_llm_route":
            structured = {
                "ok": True,
                "node": body["params"]["arguments"].get("preferred_node"),
                "model": "nemotron",
                "text": "fleet-ok",
                "usage": {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5},
                "grantsAuthority": False,
            }
        payload = dumps({
            "jsonrpc": "2.0",
            "id": body.get("id"),
            "result": {"isError": False, "structuredContent": structured},
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        payload = b'id: 7\nevent: handoff\ndata: {"seq":7,"kind":"handoff"}\n\n'
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


def _serve():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _HubHandler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    host, port = server.server_address
    return server, f"http://{host}:{port}"


class HubClientTests(unittest.TestCase):
    def test_disabled_or_unset_fails_open(self):
        self.assertEqual(DEFAULT_COUNCIL_HUB_URL, "https://apps.taimiai.com")
        self.assertEqual(NEMOTRON_HUB_NODES, ("ci01", "ci02", "ci03", "ci04", "ci05", "ci06"))
        self.assertFalse(hub_configured({}))
        self.assertEqual(read_hub_config({"JUNCTION_COUNCIL_HUB_ENABLED": "1"})["reason"], "unset")
        for env in ({}, {"JUNCTION_COUNCIL_HUB_ENABLED": "1"}, {"COUNCIL_HUB_TOKEN": TOKEN}):
            skipped = call_hub_tool("hub_snapshot", {}, env=env)
            self.assertFalse(skipped["ok"])
            self.assertTrue(skipped["skipped"])
            self.assertTrue(route_nemotron({"prompt": "hello"}, env=env)["skipped"])
            self.assertTrue(query_knowledge("rights", env=env)["skipped"])
            self.assertTrue(read_hub_events(env=env)["skipped"])

    def test_live_mock_hub_round_trip(self):
        server, url = _serve()
        env = {
            "JUNCTION_COUNCIL_HUB_ENABLED": "1",
            "COUNCIL_HUB_URL": url,
            "COUNCIL_HUB_TOKEN": TOKEN,
        }
        try:
            called = call_hub_tool("hub_snapshot", {}, env=env)
            self.assertTrue(called["ok"])
            self.assertEqual(_HubHandler.last["path"], "/mcp")
            self.assertEqual(_HubHandler.last["auth"], f"Bearer {TOKEN}")
            routed = route_nemotron({"prompt": "hello fleet"}, env=env)
            self.assertTrue(routed["ok"])
            self.assertEqual(routed["text"], "fleet-ok")
            self.assertIn(routed["node"], NEMOTRON_HUB_NODES)
            self.assertTrue(query_knowledge("denied boarding", {"limit": 2}, env=env)["ok"])
            self.assertTrue(send_hub("council notice", {"kind": "event"}, env=env)["ok"])
            events = read_hub_events(env=env)
            self.assertTrue(events["ok"])
            self.assertEqual(events["events"][0]["kind"], "handoff")
        finally:
            server.shutdown()
            server.server_close()

    def test_unreachable_hub_fails_open(self):
        env = {
            "JUNCTION_COUNCIL_HUB_ENABLED": "1",
            "COUNCIL_HUB_URL": "http://127.0.0.1:1",
            "COUNCIL_HUB_TOKEN": TOKEN,
        }
        result = call_hub_tool("hub_snapshot", {}, env=env, timeout_s=0.2)
        self.assertFalse(result["ok"])
        self.assertTrue(result["skipped"])


if __name__ == "__main__":
    unittest.main()
