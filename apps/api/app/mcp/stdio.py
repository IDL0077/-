"""JSON-RPC MCP stdio server. Forwards tools/call to the local API with MCP_TOKEN."""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

PROTOCOL = "2024-11-05"


def _api() -> str:
    return os.environ.get("MCP_API_URL") or os.environ.get("MCP_PUBLIC_URL") or "http://localhost:8000"


def _token() -> str:
    return os.environ.get("MCP_TOKEN") or ""


def _post(path: str, body: dict):
    req = urllib.request.Request(
        _api().rstrip("/") + path,
        data=json.dumps(body).encode(),
        method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {_token()}"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read().decode())


def _get(path: str):
    req = urllib.request.Request(
        _api().rstrip("/") + path,
        headers={"Authorization": f"Bearer {_token()}"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode())


def _reply(msg_id, result=None, error=None):
    payload: dict = {"jsonrpc": "2.0", "id": msg_id}
    if error is not None:
        payload["error"] = error
    else:
        payload["result"] = result
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main() -> None:
    if not _token():
        sys.stderr.write("MCP_TOKEN 未设置。请使用店舵登录后的 JWT。\n")
        sys.stderr.flush()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        method = msg.get("method")
        msg_id = msg.get("id")
        if method == "initialize":
            _reply(
                msg_id,
                {
                    "protocolVersion": PROTOCOL,
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "dian-duo-copilot", "version": "0.2.0"},
                },
            )
        elif method == "notifications/initialized":
            continue
        elif method == "tools/list":
            try:
                data = _get("/api/mcp/manifest")
                tools = [
                    {"name": t["name"], "description": t["description"], "inputSchema": t["inputSchema"]}
                    for t in data.get("tools") or []
                ]
                _reply(msg_id, {"tools": tools})
            except urllib.error.HTTPError as exc:
                _reply(msg_id, error={"code": -32000, "message": f"API {exc.code}"})
            except Exception as exc:  # noqa: BLE001
                _reply(msg_id, error={"code": -32000, "message": str(exc)})
        elif method == "tools/call":
            params = msg.get("params") or {}
            try:
                data = _post("/api/mcp/call", {"name": params.get("name"), "arguments": params.get("arguments") or {}})
                text = json.dumps(data.get("result", data), ensure_ascii=False, default=str)
                _reply(msg_id, {"content": [{"type": "text", "text": text}]})
            except urllib.error.HTTPError as exc:
                body = exc.read().decode()
                _reply(msg_id, error={"code": -32000, "message": body or str(exc)})
            except Exception as exc:  # noqa: BLE001
                _reply(msg_id, error={"code": -32000, "message": str(exc)})
        elif method == "ping":
            _reply(msg_id, {})
        elif msg_id is not None:
            _reply(msg_id, error={"code": -32601, "message": f"Unknown method {method}"})


if __name__ == "__main__":
    main()
