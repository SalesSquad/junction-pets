"""Opt-in, fail-open Council Hub client. Stdlib only (urllib.request).

Disabled, unset, or unreachable hubs return {"ok": False, "skipped": True}.
Hub results never grant authority and never replace fail-closed Council guards.
"""
from __future__ import annotations

from json import dumps, loads
from os import environ
from threading import Thread
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

DEFAULT_COUNCIL_HUB_URL = "https://apps.taimiai.com"
NEMOTRON_HUB_NODES = ("ci01", "ci02", "ci03", "ci04", "ci05", "ci06")
_MCP_TIMEOUT_S = 8
_EVENTS_TIMEOUT_S = 2
_MAX_MCP_BYTES = 256 * 1024
_MAX_EVENT_BYTES = 64 * 1024
_TOKEN_MAX = 4096


def _skipped(reason: str) -> dict[str, Any]:
    return {"ok": False, "skipped": True, "reason": reason}


def _trim_url(value: str) -> str:
    return value.strip().rstrip("/")


def _allowed_hub_url(value: str) -> bool:
    try:
        parsed = urlparse(value)
    except Exception:
        return False
    if parsed.username or parsed.password or parsed.fragment or parsed.query:
        return False
    if parsed.scheme == "https":
        return bool(parsed.hostname)
    if parsed.scheme == "http":
        return parsed.hostname in ("127.0.0.1", "localhost")
    return False


def _valid_token(token: str) -> bool:
    return (
        isinstance(token, str)
        and 0 < len(token) <= _TOKEN_MAX
        and not any(ch.isspace() or ord(ch) < 32 for ch in token)
    )


def read_hub_config(env: dict[str, str] | None = None) -> dict[str, Any]:
    source = env if env is not None else environ
    enabled = source.get("JUNCTION_COUNCIL_HUB_ENABLED") == "1"
    url = _trim_url(source.get("COUNCIL_HUB_URL") or DEFAULT_COUNCIL_HUB_URL) or DEFAULT_COUNCIL_HUB_URL
    token = source.get("COUNCIL_HUB_TOKEN") or ""
    if not enabled:
        return {"ok": False, "skipped": True, "reason": "disabled", "url": url, "token": ""}
    if not _valid_token(token):
        return {"ok": False, "skipped": True, "reason": "unset", "url": url, "token": ""}
    if not _allowed_hub_url(url):
        return {"ok": False, "skipped": True, "reason": "invalid-url", "url": url, "token": ""}
    return {"ok": True, "skipped": False, "url": url, "token": token}


def hub_configured(env: dict[str, str] | None = None) -> bool:
    return read_hub_config(env).get("ok") is True


def _read_bounded(response, max_bytes: int) -> bytes:
    declared = response.headers.get("Content-Length") if response.headers else None
    if declared and (not declared.isdigit() or int(declared) > max_bytes):
        raise ValueError("response-too-large")
    data = response.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError("response-too-large")
    return data


def call_hub_tool(name: str, args: dict | None = None, *, env=None, timeout_s: float = _MCP_TIMEOUT_S) -> dict[str, Any]:
    config = read_hub_config(env)
    if not config.get("ok"):
        return _skipped(str(config.get("reason") or "disabled"))
    if not isinstance(name, str) or not name.startswith("hub_") or len(name) > 68:
        return {"ok": False, "skipped": False, "reason": "invalid-tool"}
    payload = dumps({
        "jsonrpc": "2.0",
        "id": "council-hub-client",
        "method": "tools/call",
        "params": {"name": name, "arguments": args if isinstance(args, dict) else {}},
    }).encode("utf-8")
    request = Request(
        f"{config['url']}/mcp",
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {config['token']}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urlopen(request, timeout=timeout_s) as response:
            if getattr(response, "status", 200) != 200:
                return _skipped("unreachable")
            raw = _read_bounded(response, _MAX_MCP_BYTES)
    except HTTPError as exc:
        return _skipped("unauthorized" if exc.code == 401 else "unreachable")
    except (URLError, TimeoutError, ValueError, OSError):
        return _skipped("unreachable")
    try:
        rpc = loads(raw.decode("utf-8"))
    except Exception:
        return _skipped("invalid-json")
    if not isinstance(rpc, dict):
        return _skipped("invalid-rpc")
    if rpc.get("error"):
        return {"ok": False, "skipped": False, "reason": "rpc-error", "error": rpc.get("error")}
    result = rpc.get("result")
    if not isinstance(result, dict):
        return _skipped("invalid-rpc")
    structured = result.get("structuredContent") if isinstance(result.get("structuredContent"), dict) else result
    if result.get("isError") is True:
        return {"ok": False, "skipped": False, "reason": "tool-error", "result": structured}
    return {"ok": True, "skipped": False, "result": structured, "raw": result}


def route_nemotron(payload: Any, *, env=None, timeout_s: float = _MCP_TIMEOUT_S) -> dict[str, Any]:
    prompt = ""
    system = None
    model = None
    max_tokens = None
    temperature = None
    preferred = None
    if isinstance(payload, str):
        prompt = payload
    elif isinstance(payload, dict):
        if isinstance(payload.get("prompt"), str):
            prompt = payload["prompt"]
        elif isinstance(payload.get("messages"), list):
            parts = []
            for message in payload["messages"]:
                if not isinstance(message, dict):
                    continue
                role = message.get("role") if isinstance(message.get("role"), str) else "user"
                content = message.get("content")
                if isinstance(content, str):
                    parts.append(f"{role}: {content}")
                    if role == "system" and system is None:
                        system = content
            prompt = "\n\n".join(parts)
        if isinstance(payload.get("system"), str):
            system = payload["system"]
        if isinstance(payload.get("model"), str):
            model = payload["model"]
        if isinstance(payload.get("max_tokens"), int):
            max_tokens = payload["max_tokens"]
        if isinstance(payload.get("temperature"), (int, float)):
            temperature = payload["temperature"]
        preferred = payload.get("preferred_node", payload.get("preferredNode"))
    prompt = prompt[:32768]
    if not prompt.strip():
        return {"ok": False, "skipped": False, "reason": "invalid-prompt"}
    args: dict[str, Any] = {"prompt": prompt}
    if isinstance(system, str) and system:
        args["system"] = system[:8000]
    if isinstance(model, str) and model:
        args["model"] = model[:120]
    if isinstance(max_tokens, int):
        args["max_tokens"] = max_tokens
    if isinstance(temperature, (int, float)):
        args["temperature"] = temperature
    if isinstance(preferred, (str, int)):
        args["preferred_node"] = preferred
    else:
        args["preferred_node"] = NEMOTRON_HUB_NODES[len(prompt) % len(NEMOTRON_HUB_NODES)]
    called = call_hub_tool("hub_llm_route", args, env=env, timeout_s=timeout_s)
    if not called.get("ok"):
        return called
    result = called.get("result") if isinstance(called.get("result"), dict) else {}
    text = result.get("text") if isinstance(result.get("text"), str) else ""
    return {
        "ok": result.get("ok") is True or bool(text),
        "skipped": False,
        "node": result.get("node") if isinstance(result.get("node"), str) else None,
        "model": result.get("model") if isinstance(result.get("model"), str) else None,
        "text": text,
        "usage": result.get("usage") if isinstance(result.get("usage"), dict) else None,
        "grantsAuthority": False,
        "result": result,
    }


def query_knowledge(query: str, opts: dict | None = None, *, env=None) -> dict[str, Any]:
    if not isinstance(query, str) or not query.strip():
        return {"ok": False, "skipped": False, "reason": "invalid-query"}
    options = opts if isinstance(opts, dict) else {}
    args: dict[str, Any] = {"query": query[:300]}
    if isinstance(options.get("domain"), str) and options["domain"]:
        args["domain"] = options["domain"]
    if isinstance(options.get("limit"), int):
        args["limit"] = options["limit"]
    return call_hub_tool("hub_knowledge_query", args, env=env)


def read_hub_events(*, env=None, since_seq: int | None = None, timeout_s: float = _EVENTS_TIMEOUT_S) -> dict[str, Any]:
    config = read_hub_config(env)
    if not config.get("ok"):
        return _skipped(str(config.get("reason") or "disabled"))
    suffix = ""
    if isinstance(since_seq, int) and since_seq >= 0:
        suffix = f"?since_seq={since_seq}"
    request = Request(
        f"{config['url']}/events{suffix}",
        method="GET",
        headers={
            "Authorization": f"Bearer {config['token']}",
            "Accept": "text/event-stream",
        },
    )
    try:
        with urlopen(request, timeout=timeout_s) as response:
            if getattr(response, "status", 200) != 200:
                return _skipped("unreachable")
            raw = _read_bounded(response, _MAX_EVENT_BYTES).decode("utf-8", "replace")
    except HTTPError as exc:
        return _skipped("unauthorized" if exc.code == 401 else "unreachable")
    except (URLError, TimeoutError, ValueError, OSError):
        return _skipped("unreachable")
    events = []
    for block in raw.split("\n\n"):
        if len(events) >= 50:
            break
        data_lines = []
        event_id = None
        kind = "message"
        for line in block.split("\n"):
            if line.startswith("id:"):
                event_id = line[3:].strip()
            elif line.startswith("event:"):
                kind = line[6:].strip() or "message"
            elif line.startswith("data:"):
                data_lines.append(line[5:].lstrip())
        if not data_lines:
            continue
        text = "\n".join(data_lines)
        try:
            data = loads(text)
        except Exception:
            data = text
        events.append({"id": event_id, "kind": kind, "data": data})
    return {"ok": True, "skipped": False, "events": events}


def send_hub(payload: str, extra: dict | None = None, *, env=None) -> dict[str, Any]:
    if not isinstance(payload, str) or not payload.strip():
        return {"ok": False, "skipped": False, "reason": "invalid-payload"}
    args: dict[str, Any] = {"payload": payload[:4000]}
    extra = extra if isinstance(extra, dict) else {}
    for key in ("recipient", "kind", "correlation_id", "idempotency_key"):
        if isinstance(extra.get(key), str):
            args[key] = extra[key][:80] if key == "idempotency_key" else extra[key]
    return call_hub_tool("hub_send", args, env=env)


def notify_hub(payload: str, extra: dict | None = None, *, env=None) -> dict[str, Any]:
    """Fail-open hub_send on a daemon thread. Never raises and never blocks Council."""
    try:
        if not hub_configured(env):
            return _skipped("disabled" if (env or environ).get("JUNCTION_COUNCIL_HUB_ENABLED") != "1" else "unset")
        Thread(target=lambda: send_hub(payload, extra, env=env), daemon=True).start()
        return {"ok": True, "skipped": False, "queued": True}
    except Exception:
        return _skipped("unreachable")
