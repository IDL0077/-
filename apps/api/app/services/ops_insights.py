"""Traffic / competitor / weekly strategy helpers for the former stub pages."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.metrics import (
    business_date,
    campaign_board,
    category_gmv,
    daily_ad_trend,
    daily_trend,
    insights,
    inventory_risks,
    kpi_bundle,
    product_rank,
    worst_profit,
)


def _iso(v) -> str | None:
    if v is None:
        return None
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return str(v)


def _mean(vals: list[float]) -> float:
    return sum(vals) / len(vals) if vals else 0.0


def traffic_board(db: Session, days: int = 30) -> dict:
    """Ad clicks stand in for visits; leftover paid orders are 'organic'."""
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT gs::date AS dt,
                   COALESCE((
                     SELECT SUM(impressions) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS impressions,
                   COALESCE((
                     SELECT SUM(clicks) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS visits,
                   COALESCE((
                     SELECT SUM(cost) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS cost,
                   COALESCE((
                     SELECT SUM(orders_count) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS ad_orders,
                   COALESCE((
                     SELECT SUM(gmv) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS ad_gmv,
                   COALESCE((
                     SELECT COUNT(*) FROM orders
                     WHERE status IN ('paid', 'shipped', 'completed') AND created_at::date = gs::date
                   ), 0) AS store_orders,
                   COALESCE((
                     SELECT SUM(payment_amount) FROM orders
                     WHERE status IN ('paid', 'shipped', 'completed') AND created_at::date = gs::date
                   ), 0) AS store_gmv
            FROM generate_series(
              CAST(:d AS date) - (:days - 1),
              CAST(:d AS date),
              interval '1 day'
            ) AS gs
            ORDER BY 1
            """
        ),
        {"d": d, "days": days},
    ).mappings().all()

    trend = []
    for r in rows:
        visits = int(r["visits"] or 0)
        impressions = int(r["impressions"] or 0)
        ad_orders = int(r["ad_orders"] or 0)
        store_orders = int(r["store_orders"] or 0)
        cost = float(r["cost"] or 0)
        organic = max(store_orders - ad_orders, 0)
        trend.append(
            {
                "date": r["dt"].isoformat(),
                "impressions": impressions,
                "visits": visits,
                "cost": round(cost, 2),
                "ad_orders": ad_orders,
                "organic_orders": organic,
                "store_orders": store_orders,
                "ad_gmv": round(float(r["ad_gmv"] or 0), 2),
                "store_gmv": round(float(r["store_gmv"] or 0), 2),
                "ctr": round(visits / impressions, 4) if impressions else 0,
                "cvr": round(ad_orders / visits, 4) if visits else 0,
                "cpc": round(cost / visits, 2) if visits else 0,
            }
        )

    today = trend[-1] if trend else None
    prior = trend[-8:-1] if len(trend) > 7 else trend[:-1]
    visits_avg = _mean([x["visits"] for x in prior])
    visits_delta = (
        (today["visits"] - visits_avg) / visits_avg if today and visits_avg else 0
    )

    cat_rows = db.execute(
        text(
            """
            SELECT p.category,
                   SUM(s.impressions) AS impressions,
                   SUM(s.clicks) AS visits,
                   SUM(s.orders_count) AS orders,
                   SUM(s.cost) AS cost,
                   SUM(s.gmv) AS gmv
            FROM campaign_daily_stats s
            JOIN campaigns c ON c.id = s.campaign_id
            JOIN products p ON p.id = c.product_id
            WHERE s.stat_date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
            GROUP BY p.category
            ORDER BY visits DESC
            """
        ),
        {"d": d, "days": days},
    ).mappings().all()

    channels = [
        {
            "channel": f"付费·{r['category']}",
            "source": "paid",
            "impressions": int(r["impressions"] or 0),
            "visits": int(r["visits"] or 0),
            "orders": int(r["orders"] or 0),
            "cost": round(float(r["cost"] or 0), 2),
            "gmv": round(float(r["gmv"] or 0), 2),
        }
        for r in cat_rows
    ]
    org_orders = sum(x["organic_orders"] for x in trend)
    org_gmv = round(sum(max(x["store_gmv"] - x["ad_gmv"], 0) for x in trend), 2)
    channels.append(
        {
            "channel": "自然转化",
            "source": "organic",
            "impressions": 0,
            "visits": 0,
            "orders": org_orders,
            "cost": 0,
            "gmv": org_gmv,
        }
    )

    camp_rows = db.execute(
        text(
            """
            SELECT c.id, c.name, p.category, p.name AS product_name,
                   SUM(s.impressions) AS impressions,
                   SUM(s.clicks) AS visits,
                   SUM(s.orders_count) AS orders,
                   SUM(s.cost) AS cost,
                   SUM(s.gmv) AS gmv
            FROM campaigns c
            JOIN campaign_daily_stats s ON s.campaign_id = c.id
            JOIN products p ON p.id = c.product_id
            WHERE s.stat_date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
            GROUP BY c.id, c.name, p.category, p.name
            ORDER BY visits DESC
            """
        ),
        {"d": d, "days": days},
    ).mappings().all()
    campaigns = []
    for r in camp_rows:
        visits = int(r["visits"] or 0)
        impressions = int(r["impressions"] or 0)
        orders = int(r["orders"] or 0)
        cost = float(r["cost"] or 0)
        gmv = float(r["gmv"] or 0)
        campaigns.append(
            {
                "id": r["id"],
                "name": r["name"],
                "category": r["category"],
                "product_name": r["product_name"],
                "impressions": impressions,
                "visits": visits,
                "orders": orders,
                "cost": round(cost, 2),
                "gmv": round(gmv, 2),
                "ctr": round(visits / impressions, 4) if impressions else 0,
                "cvr": round(orders / visits, 4) if visits else 0,
                "cpc": round(cost / visits, 2) if visits else 0,
                "roas": round(gmv / cost, 2) if cost else 0,
            }
        )

    kpis = {
        "visits": today["visits"] if today else 0,
        "impressions": today["impressions"] if today else 0,
        "ctr": today["ctr"] if today else 0,
        "cvr": today["cvr"] if today else 0,
        "cpc": today["cpc"] if today else 0,
        "visits_delta": round(visits_delta, 4),
        "organic_orders": today["organic_orders"] if today else 0,
        "ad_orders": today["ad_orders"] if today else 0,
    }
    note = "店铺没有独立流量表。访问量用广告点击近似；自然单 = 全店支付单 − 广告归因单。"
    owned = 0
    try:
        owned = db.execute(text("SELECT COUNT(*) FROM traffic_daily")).scalar() or 0
    except Exception:
        db.rollback()
        owned = 0
    if owned:
        note = "访问量来自流量日表（可在产品库导入 CSV）。"
        td_ch = db.execute(
            text(
                """
                SELECT channel, SUM(visits) AS visits, SUM(orders_count) AS orders, SUM(gmv) AS gmv
                FROM traffic_daily
                WHERE stat_date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
                GROUP BY channel
                ORDER BY visits DESC
                """
            ),
            {"d": d, "days": days},
        ).mappings().all()
        if td_ch:
            channels = [
                {
                    "channel": r["channel"],
                    "source": "organic" if "自然" in str(r["channel"]) else "paid",
                    "impressions": 0,
                    "visits": int(r["visits"] or 0),
                    "orders": int(r["orders"] or 0),
                    "cost": 0,
                    "gmv": round(float(r["gmv"] or 0), 2),
                }
                for r in td_ch
            ]
        by_day = {
            r["stat_date"].isoformat() if hasattr(r["stat_date"], "isoformat") else str(r["stat_date"]): int(r["visits"] or 0)
            for r in db.execute(
                text(
                    """
                    SELECT stat_date, SUM(visits) AS visits
                    FROM traffic_daily
                    WHERE stat_date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
                    GROUP BY stat_date
                    """
                ),
                {"d": d, "days": days},
            ).mappings()
        }
        for x in trend:
            if x["date"] in by_day:
                x["visits"] = by_day[x["date"]]
        if today:
            kpis["visits"] = today["visits"]
    return {
        "business_date": d.isoformat(),
        "note": note,
        "kpis": kpis,
        "trend": trend,
        "channels": channels,
        "campaigns": campaigns,
    }


def competitor_board(db: Session) -> dict:
    comps = db.execute(text("SELECT id, name FROM competitors ORDER BY id")).mappings().all()
    ratings = {
        r["product_id"]: round(float(r["avg_rating"]), 2)
        for r in db.execute(
            text("SELECT product_id, AVG(rating) AS avg_rating FROM reviews GROUP BY product_id")
        ).mappings()
    }
    rows = db.execute(
        text(
            """
            SELECT o.id, o.product_id, p.name AS product_name, p.brand, p.category, p.price AS our_price,
                   c.name AS competitor, o.offer_name, o.price AS rival_price,
                   o.rating AS rival_rating, o.selling_point, o.updated_at
            FROM competitor_offers o
            JOIN competitors c ON c.id = o.competitor_id
            JOIN products p ON p.id = o.product_id
            ORDER BY p.category, p.id, c.name
            """
        )
    ).mappings().all()

    items = []
    cheaper = dearer = close = 0
    points: dict[str, int] = {}
    by_comp: dict[str, dict] = {
        c["name"]: {"name": c["name"], "offers": 0, "we_dearer": 0, "we_cheaper": 0}
        for c in comps
    }
    for r in rows:
        our = float(r["our_price"] or 0)
        rival = float(r["rival_price"] or 0)
        gap = (our - rival) / our if our else 0
        if gap > 0.02:
            verdict = "我们更贵"
            dearer += 1
            by_comp[r["competitor"]]["we_dearer"] += 1
        elif gap < -0.02:
            verdict = "我们更便宜"
            cheaper += 1
            by_comp[r["competitor"]]["we_cheaper"] += 1
        else:
            verdict = "价格接近"
            close += 1
        by_comp[r["competitor"]]["offers"] += 1
        sp = r["selling_point"] or "其他"
        points[sp] = points.get(sp, 0) + 1
        our_rating = ratings.get(r["product_id"])
        items.append(
            {
                "id": r["id"],
                "product_id": r["product_id"],
                "product_name": r["product_name"],
                "brand": r["brand"] or "",
                "category": r["category"],
                "our_price": round(our, 2),
                "our_rating": our_rating,
                "competitor": r["competitor"],
                "offer_name": r["offer_name"],
                "rival_price": round(rival, 2),
                "rival_rating": round(float(r["rival_rating"] or 0), 2),
                "price_gap_pct": round(gap, 4),
                "verdict": verdict,
                "selling_point": sp,
                "updated_at": _iso(r["updated_at"]),
            }
        )
    return {
        "competitors": [by_comp[c["name"]] for c in comps],
        "summary": {
            "offers": len(items),
            "we_cheaper": cheaper,
            "we_dearer": dearer,
            "close": close,
            "selling_points": [{"label": k, "value": v} for k, v in points.items()],
        },
        "items": items,
    }


def weekly_strategy(db: Session, summary_only: bool = False) -> dict:
    kpis = kpi_bundle(db)
    d = kpis["business_date"]
    actions: list[dict] = []

    if kpis["gmv_delta_pct"] <= -0.1:
        actions.append(
            {
                "priority": "high",
                "area": "gmv",
                "title": f"今日 GMV 较 7 日均下降 {abs(kpis['gmv_delta_pct'])*100:.1f}%",
                "why": "支付转化或订单量弱于近一周，需要先分清是流量还是转化问题。",
                "action": "打开流量分析看点击是否还在，再让助手追问「为什么今天 GMV 比 7 日均下降」。",
                "task_title": "复盘今日 GMV 下滑并同步原因",
                "related_product_id": None,
            }
        )

    for r in inventory_risks(db, 8):
        if r["days"] > 5:
            continue
        actions.append(
            {
                "priority": "high" if r["days"] <= 3 else "medium",
                "area": "inventory",
                "title": f"{r['name']} 可售约 {r['days']} 天",
                "why": f"SKU {r['id']} 近 7 日动销快，库存 {r['stock']}。",
                "action": "先补货，暂停加大投放，避免把预算打到即将缺货的 SKU。",
                "task_title": f"补货 {r['id']} {r['name']}",
                "related_product_id": r["id"],
            }
        )

    inv_days = {r["id"]: r["days"] for r in inventory_risks(db, 40)}
    for c in campaign_board(db):
        pid = c.get("product_id")
        days = inv_days.get(pid, 999)
        if c["roas"] < 2:
            actions.append(
                {
                    "priority": "high",
                    "area": "ads",
                    "title": f"{c['name']} 近 5 日 ROAS {c['roas']:.2f}",
                    "why": f"计划 {c['id']} 消耗 ¥{c['cost']:.0f}，带来 GMV ¥{c['gmv']:.0f}。",
                    "action": "按投放规范提交预算下调（需主管审批后才会改库）。",
                    "task_title": f"复盘并提报下调 {c['id']}",
                    "related_product_id": pid,
                }
            )
        elif c["roas"] >= 3.5 and days > 7:
            actions.append(
                {
                    "priority": "medium",
                    "area": "ads",
                    "title": f"{c['name']} ROAS {c['roas']:.2f} 且库存充足",
                    "why": f"计划 {c['id']} 效率高于全店，可售天数约 {days if days < 999 else '充足'}。",
                    "action": "可申请上调预算，单次不超过 30%，走审批。",
                    "task_title": f"评估上调 {c['id']} 预算",
                    "related_product_id": pid,
                }
            )

    for r in worst_profit(db, 6):
        if r["profit"] >= 0:
            continue
        actions.append(
            {
                "priority": "medium",
                "area": "profit",
                "title": f"{r['name']} 近 30 日毛利为负",
                "why": f"GMV ¥{r['gmv']:.0f}，毛利 ¥{r['profit']:.0f}。",
                "action": "停掉低价冲量或调价，不要再给该 SKU 加投放。",
                "task_title": f"处理负毛利商品 {r['id']}",
                "related_product_id": r["id"],
            }
        )

    if not actions:
        actions.append(
            {
                "priority": "low",
                "area": "ops",
                "title": "本周暂无自动预警",
                "why": "GMV、库存、投放均未触及默认阈值。",
                "action": "用右侧助手追问本周类目结构和用户分层即可。",
                "task_title": None,
                "related_product_id": None,
            }
        )

    if summary_only:
        rolled: dict[str, dict] = {}
        for a in actions:
            key = a["area"]
            item = rolled.setdefault(
                key,
                {
                    "priority": a["priority"],
                    "area": a["area"],
                    "title": "",
                    "why": "",
                    "action": a["action"],
                    "task_title": None,
                    "related_product_id": None,
                    "count": 0,
                },
            )
            item["count"] += 1
            if a["priority"] == "high":
                item["priority"] = "high"
        labels = {
            "gmv": "销售异常需要复盘",
            "inventory": "若干在售商品库存偏紧",
            "ads": "投放效率需要主管决策",
            "profit": "有商品在拖累毛利",
            "ops": "经营节奏平稳",
        }
        actions = []
        for key, item in rolled.items():
            n = item.pop("count")
            item["title"] = f"{labels.get(key, key)}（{n} 项）"
            item["why"] = "管理层只看汇总，明细交给商品经理和投手处理。"
            actions.append(item)

    high = sum(1 for a in actions if a["priority"] == "high")
    return {
        "business_date": d,
        "kpis": {
            "gmv_today": kpis["gmv_today"],
            "gmv_delta_pct": kpis["gmv_delta_pct"],
            "profit_mtd": kpis["profit_mtd"],
            "ad_roas": kpis["ad_roas"],
            "ad_cost_today": kpis["ad_cost_today"],
        },
        "alerts": insights(db) if not summary_only else [],
        "actions": actions,
        "high_priority": high,
        "narrative": (
            f"业务日 {d}：今日 GMV ¥{kpis['gmv_today']:,.0f}，"
            f"较 7 日均 {kpis['gmv_delta_pct']*100:.1f}%；"
            f"本月毛利 ¥{kpis['profit_mtd']:,.0f}，广告 ROAS {kpis['ad_roas']:.2f}。"
            f"本周建议优先处理 {high} 件高优先级事项。"
        ),
    }


def weekly_report(db: Session, summary_only: bool = False) -> dict:
    kpis = kpi_bundle(db)
    strategy = weekly_strategy(db, summary_only=summary_only)
    payload = {
        "business_date": kpis["business_date"],
        "kpis": kpis,
        "trend": daily_trend(db, 7),
        "ads": daily_ad_trend(db, 7),
        "categories": category_gmv(db),
        "rank": [] if summary_only else product_rank(db, 7, 8),
        "inventory": [] if summary_only else inventory_risks(db, 8),
        "campaigns": [] if summary_only else campaign_board(db)[:8],
        "actions": strategy["actions"],
        "narrative": strategy["narrative"],
    }
    payload["markdown"] = render_weekly_markdown(payload)
    return payload


def render_weekly_markdown(report: dict) -> str:
    d = report["business_date"]
    k = report["kpis"]
    lines = [
        f"# 经营周报（截至 {d}）",
        "",
        report.get("narrative") or "",
        "",
        "## 核心指标",
        f"- 今日 GMV：¥{float(k.get('gmv_today') or 0):,.0f}（较 7 日均 {float(k.get('gmv_delta_pct') or 0)*100:.1f}%）",
        f"- 本月 GMV：¥{float(k.get('gmv_mtd') or 0):,.0f}",
        f"- 本月毛利：¥{float(k.get('profit_mtd') or 0):,.0f}",
        f"- 广告 ROAS：{float(k.get('ad_roas') or 0):.2f}（今日消耗 ¥{float(k.get('ad_cost_today') or 0):,.0f}）",
        f"- 退款率：{float(k.get('refund_rate') or 0)*100:.2f}%",
        "",
        "## 今日类目",
    ]
    for c in report.get("categories") or []:
        lines.append(f"- {c['category']}：¥{float(c['gmv']):,.0f}")
    lines += ["", "## 本周建议"]
    for a in report.get("actions") or []:
        lines.append(f"- 【{a['priority']}】{a['title']} — {a['action']}")
    if report.get("inventory"):
        lines += ["", "## 库存偏紧"]
        for r in report["inventory"][:6]:
            lines.append(f"- {r['name']}（{r['id']}）可售 {r['days']} 天，库存 {r['stock']}")
    if report.get("campaigns"):
        lines += ["", "## 投放效率"]
        for c in report["campaigns"][:8]:
            lines.append(f"- {c['id']} {c['name']} ROAS {c['roas']:.2f}")
    lines += ["", "— 由电商运营 Copilot 根据模拟库生成"]
    return "\n".join(lines).strip() + "\n"
