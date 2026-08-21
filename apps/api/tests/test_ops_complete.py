from app.agent.tools import ToolContext, run_readonly_sql
from app.services.importer import parse_csv, validate_dict_rows


def test_readonly_sql_rejects_update():
    ctx = ToolContext(user={"id": 1, "role": "ops_manager", "permissions": {"data.detail"}}, db=None, run_id="t")
    out = run_readonly_sql(ctx, "UPDATE products SET name = 'x'")
    assert "error" in out


def test_readonly_sql_rejects_system_tables():
    ctx = ToolContext(user={"id": 1, "role": "ops_manager", "permissions": {"data.detail"}}, db=None, run_id="t")
    out = run_readonly_sql(ctx, "SELECT * FROM pg_catalog.pg_tables")
    assert "error" in out


def test_readonly_sql_rejects_summary_only():
    ctx = ToolContext(
        user={"id": 1, "role": "executive", "permissions": {"data.detail", "data.summary_only"}},
        db=None,
        run_id="t",
    )
    out = run_readonly_sql(ctx, "SELECT id FROM products")
    assert "管理层" in out["error"]


def test_parse_reviews_and_traffic():
    reviews = parse_csv("reviews", "product_id,rating,content\nP1,5,续航不错\n".encode())
    assert reviews["ok"] is True
    traffic = parse_csv("traffic", "stat_date,channel,visits\n2026-08-01,付费·数码,100\n".encode())
    assert traffic["ok"] is True
    crm = validate_dict_rows("crm", [{"name": "张三", "company": "渠道"}])
    assert crm["ok"] is True
