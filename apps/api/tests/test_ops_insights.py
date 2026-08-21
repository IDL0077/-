from app.services.ops_insights import render_weekly_markdown


def test_weekly_markdown_includes_kpis_and_actions():
    md = render_weekly_markdown(
        {
            "business_date": "2026-08-21",
            "narrative": "测试周报摘要。",
            "kpis": {
                "gmv_today": 12000,
                "gmv_delta_pct": -0.18,
                "gmv_mtd": 300000,
                "profit_mtd": 80000,
                "ad_roas": 3.2,
                "ad_cost_today": 1500,
                "refund_rate": 0.03,
            },
            "categories": [{"category": "数码", "gmv": 5000}],
            "actions": [{"priority": "high", "title": "补货耳机", "action": "先补货再投放"}],
            "inventory": [{"name": "耳机", "id": "P-BAT-01", "days": 2, "stock": 8}],
            "campaigns": [{"id": "CAMP-ROAS-LOW", "name": "冲量", "roas": 1.4}],
        }
    )
    assert "# 经营周报（截至 2026-08-21）" in md
    assert "补货耳机" in md
    assert "P-BAT-01" in md
    assert "CAMP-ROAS-LOW" in md
    assert "数码" in md


def test_traffic_and_competitors_against_db():
    from sqlalchemy import text

    from app.db import SessionLocal
    from app.services.ops_insights import competitor_board, traffic_board, weekly_strategy

    db = SessionLocal()
    try:
        if not db.execute(text("SELECT 1 FROM campaign_daily_stats LIMIT 1")).first():
            return
        traffic = traffic_board(db)
        assert traffic["trend"]
        assert traffic["channels"]
        assert any(c["channel"] == "自然转化" for c in traffic["channels"])
        comps = competitor_board(db)
        assert comps["summary"]["offers"] >= 1
        strat = weekly_strategy(db, summary_only=True)
        assert strat["actions"]
        assert all(a.get("related_product_id") is None for a in strat["actions"])
    finally:
        db.close()
