from app.agent.tools import ToolContext, run_readonly_sql
from app.services.geo import province_of
from app.services.importer import parse_csv, validate_dict_rows
from app.services.review_nlp import tokenize, top_keywords


def test_readonly_sql_rejects_update():
    ctx = ToolContext(user={"id": 1, "role": "ops_manager", "permissions": {"data.detail"}}, db=None, run_id="t")
    out = run_readonly_sql(ctx, "UPDATE products SET name = 'x'")
    assert "error" in out


def test_readonly_sql_rejects_system_tables():
    ctx = ToolContext(user={"id": 1, "role": "ops_manager", "permissions": {"data.detail"}}, db=None, run_id="t")
    out = run_readonly_sql(ctx, "SELECT * FROM pg_catalog.pg_tables")
    assert "error" in out


def test_readonly_sql_rejects_into_and_staff_union():
    ctx = ToolContext(user={"id": 1, "role": "ops_manager", "permissions": {"data.detail"}}, db=None, run_id="t")
    into = run_readonly_sql(ctx, "SELECT * INTO tmp FROM products")
    assert "error" in into
    union = run_readonly_sql(ctx, "SELECT id FROM products UNION SELECT email FROM staff_users")
    assert "error" in union
    assert "staff_users" in union["error"]
    comma = run_readonly_sql(ctx, "SELECT email, name FROM staff_users, products LIMIT 20")
    assert "error" in comma
    assert "staff_users" in comma["error"]


def test_readonly_sql_allows_products():
    ctx = ToolContext(user={"id": 1, "role": "ops_manager", "permissions": {"data.detail"}}, db=None, run_id="t")
    out = run_readonly_sql(ctx, "SELECT id FROM products LIMIT 5")
    assert "error" not in out or "SQL 执行失败" in out.get("error", "")


def test_consumes_stock_statuses():
    from app.services.commerce import consumes_stock

    assert consumes_stock("paid")
    assert consumes_stock("shipped")
    assert consumes_stock("completed")
    assert not consumes_stock("cancelled")
    assert not consumes_stock("refunded")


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


def test_review_keywords_drop_stopwords():
    words = tokenize("这个耳机续航不错，真的很不错，物流也快")
    assert "续航" in words
    assert "不错" in words
    assert "这个" not in words
    tops = top_keywords(["包装破损质量一般", "包装完好质量很好"], 5)
    assert tops
    assert all("word" in x and "count" in x for x in tops)


def test_province_of_city():
    assert province_of("杭州") == "浙江"
    assert province_of("深圳") == "广东"
    assert province_of("未知城") == ""

