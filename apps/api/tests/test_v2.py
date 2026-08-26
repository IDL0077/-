import json

from app.agent.graph import ARG_MODELS
from app.agent.tools import TOOL_REGISTRY, ToolContext
from app.integrations.platforms import PLATFORMS, _public_row, catalog
from app.mcp.invoke import invoke_mcp_tool
from app.mcp.manifest import mcp_tools
from app.observability.langsmith import langsmith_status, run_url


def test_health_v2_surface():
    from app.main import health

    h = health()
    assert h["ok"] is True
    assert h["version"] == "0.2.0"
    assert set(h["platforms"]) == set(PLATFORMS)
    assert "/api/mcp/manifest" in h["mcp"]["manifest"]


def test_platforms_are_official_oauth_not_scrape():
    for p in PLATFORMS.values():
        blob = json.dumps(p, ensure_ascii=False).lower()
        assert "爬虫" not in blob
        assert p["authorize_url"].startswith("https://")
        assert p["docs_url"].startswith("https://")
        assert "抓取" not in p["hint"] or "不" in p["hint"]
    items = catalog()
    assert {i["id"] for i in items} == set(PLATFORMS)
    for item in items:
        assert "token_url" not in item
        assert item["token_url_set"] is True


def test_public_row_never_echoes_secret():
    row = {
        "shop_name": "演示店",
        "status": "connected",
        "app_key": "key-public",
        "credentials_json": {"app_secret": "SUPERSECRET", "access_token": "tok-1"},
        "last_sync_at": None,
        "last_error": "",
        "updated_at": None,
    }
    item = _public_row(row, "taobao")
    blob = json.dumps(item, ensure_ascii=False)
    assert "SUPERSECRET" not in blob
    assert "tok-1" not in blob
    assert item["secret_set"] is True
    assert item["token_set"] is True
    assert item["app_key"] == "key-public"
    assert "credentials_json" not in item


def test_mcp_tools_match_registry():
    names = [t["name"] for t in mcp_tools()]
    assert names == list(TOOL_REGISTRY)
    assert set(ARG_MODELS) == set(TOOL_REGISTRY)
    for t in mcp_tools():
        assert t["inputSchema"]["type"] == "object"
        assert t["required_permission"] == TOOL_REGISTRY[t["name"]]["perm"]


def test_mcp_unknown_and_denied_tools():
    ctx = ToolContext(
        db=None,  # type: ignore[arg-type]
        user={"id": 1, "permissions": set(), "role": "operator", "role_name": "运营"},
        run_id="t",
    )
    unknown = invoke_mcp_tool(ctx, "drop_database", {})
    assert "未知" in unknown["error"]
    denied = invoke_mcp_tool(ctx, "get_product", {"product_id": "P1"})
    assert "缺少权限" in denied["error"]


def test_langsmith_status_shape():
    st = langsmith_status()
    assert "configured" in st and "enabled" in st and "backend" in st
    if not st["configured"] or not st["enabled"]:
        assert run_url("run-1") is None
        assert st["backend"] == "local"


def test_sync_blocked_without_auth():
    from sqlalchemy.exc import OperationalError, ProgrammingError

    from app.db import SessionLocal
    from app.integrations.platforms import disconnect, sync_now
    from app.services.ops_tables import ensure_ops_tables

    db = SessionLocal()
    try:
        ensure_ops_tables(db)
        disconnect(db, "taobao")
        try:
            sync_now(db, "taobao", 1)
        except ValueError as exc:
            msg = str(exc)
            assert "授权" in msg
            assert "爬" in msg
        else:
            raise AssertionError("未授权同步应失败")
    except (OperationalError, ProgrammingError):
        return
    finally:
        db.close()
