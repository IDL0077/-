from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session


def business_date(db: Session) -> date:
    row = db.execute(text("SELECT MAX(business_date) FROM business_calendar")).scalar()
    return row


SUGGESTED = {
    "operator": [
        "为什么今天 GMV 比 7 日均下降？",
        "哪些商品可能在 7 天内缺货？",
        "这个商品能不能参加满 300 减 50 的活动？",
    ],
    "product_manager": [
        "最近 30 天利润最差的 10 个商品原因是什么？",
        "声界长续航无线耳机的差评主要集中在什么？",
        "P-BAT-01 库存还能卖几天？",
    ],
    "ads_specialist": [
        "哪些计划 ROAS 低于 2，建议怎么调预算？",
        "帮我分析一下最近广告投放。",
        "CAMP-ROAS-LOW 要不要按投放规范下调预算？",
    ],
    "ops_manager": [
        "今天全店异常有哪些，该先处理什么？",
        "列出待我审批的事项。",
        "为什么这个月利润可能被拖累？",
    ],
    "executive": [
        "这个月利润为什么下降？",
        "哪个商品值得加大投入？",
        "最近广告整体 ROI 怎么样？",
    ],
}


def kpi_bundle(db: Session) -> dict:
    d = business_date(db)
    row = db.execute(
        text(
            """
            SELECT
              (SELECT COALESCE(SUM(payment_amount), 0) FROM orders
                WHERE status IN ('paid', 'shipped', 'completed') AND created_at::date = CAST(:d AS date)) AS gmv_today,
              (SELECT COUNT(*) FROM orders
                WHERE status IN ('paid', 'shipped', 'completed') AND created_at::date = CAST(:d AS date)) AS orders_today,
              (SELECT COALESCE(SUM(refund_amount), 0) FROM orders
                WHERE created_at::date = CAST(:d AS date)) AS refund_today,
              (SELECT COALESCE(SUM(payment_amount), 0) / 7.0 FROM orders
                WHERE status IN ('paid', 'shipped', 'completed')
                  AND created_at::date BETWEEN CAST(:d AS date) - 7 AND CAST(:d AS date) - 1) AS gmv_7d_avg,
              (SELECT COALESCE(SUM(payment_amount), 0) FROM orders
                WHERE status IN ('paid', 'shipped', 'completed')
                  AND created_at::date >= date_trunc('month', CAST(:d AS date))
                  AND created_at::date <= CAST(:d AS date)) AS gmv_mtd,
              (SELECT COALESCE(SUM(oi.payment_amount - oi.quantity * pr.cost - COALESCE(oi.refund_amount, 0)), 0)
                FROM order_items oi
                JOIN orders o ON o.id = oi.order_id
                JOIN products pr ON pr.id = oi.product_id
                WHERE o.status IN ('paid', 'shipped', 'completed')
                  AND o.created_at::date >= date_trunc('month', CAST(:d AS date))
                  AND o.created_at::date <= CAST(:d AS date)) AS profit_mtd
            """
        ),
        {"d": d},
    ).mappings().one()

    ads = db.execute(
        text(
            """
            SELECT
              COALESCE(SUM(cost), 0) AS cost,
              COALESCE(SUM(gmv), 0) AS gmv,
              COALESCE(SUM(clicks), 0) AS clicks,
              COALESCE(SUM(impressions), 0) AS impressions,
              COALESCE(SUM(orders_count), 0) AS ad_orders
            FROM campaign_daily_stats
            WHERE stat_date = :d
            """
        ),
        {"d": d},
    ).mappings().one()

    gmv_today = float(row["gmv_today"] or 0)
    orders_today = int(row["orders_today"] or 0)
    refund_today = float(row["refund_today"] or 0)
    gmv_7d = float(row["gmv_7d_avg"] or 0)
    clicks = int(ads["clicks"] or 0)
    cost = float(ads["cost"] or 0)
    ad_gmv = float(ads["gmv"] or 0)

    return {
        "business_date": d.isoformat(),
        "gmv_today": round(gmv_today, 2),
        "orders_today": orders_today,
        "aov": round(gmv_today / orders_today, 2) if orders_today else 0,
        "refund_rate": round(refund_today / gmv_today, 4) if gmv_today else 0,
        "gmv_7d_avg": round(gmv_7d, 2),
        "gmv_delta_pct": round((gmv_today - gmv_7d) / gmv_7d, 4) if gmv_7d else 0,
        "conversion": round(orders_today / clicks, 4) if clicks else 0,
        "ad_roi": round((ad_gmv - cost) / cost, 4) if cost else 0,
        "ad_roas": round(ad_gmv / cost, 4) if cost else 0,
        "gmv_mtd": round(float(row["gmv_mtd"] or 0), 2),
        "profit_mtd": round(float(row["profit_mtd"] or 0), 2),
        "ad_cost_today": round(cost, 2),
        "ad_clicks_today": clicks,
        "ad_gmv_today": round(ad_gmv, 2),
        "refund_today": round(refund_today, 2),
    }


def insights(db: Session) -> list[dict]:
    d = business_date(db)
    kpis = kpi_bundle(db)
    items: list[dict] = []
    if kpis["gmv_delta_pct"] <= -0.1:
        items.append(
            {
                "level": "crit" if kpis["gmv_delta_pct"] <= -0.2 else "warn",
                "topic": "gmv",
                "title": f"今日 GMV 较 7 日均下降 {abs(kpis['gmv_delta_pct'])*100:.1f}%",
                "hint": "可追问：为什么今天 GMV 比 7 日均下降？",
            }
        )

    low = db.execute(
        text(
            """
            WITH sales AS (
              SELECT oi.product_id, SUM(oi.quantity)::float / 7 AS avg_qty
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
              WHERE o.status IN ('paid', 'shipped', 'completed')
                AND o.created_at::date BETWEEN CAST(:d AS date) - 6 AND CAST(:d AS date)
              GROUP BY oi.product_id
            )
            SELECT p.id, p.name, i.stock, s.avg_qty,
                   CASE WHEN s.avg_qty > 0 THEN i.stock / s.avg_qty ELSE 999 END AS days
            FROM inventory i
            JOIN products p ON p.id = i.product_id
            JOIN sales s ON s.product_id = i.product_id
            WHERE s.avg_qty > 0 AND i.stock / s.avg_qty <= 5
            ORDER BY days ASC
            LIMIT 5
            """
        ),
        {"d": d},
    ).mappings().all()
    for r in low:
        days = float(r["days"])
        items.append(
            {
                "level": "crit" if days <= 2 else "warn",
                "topic": "inventory",
                "title": f"{r['name']} 库存约可售 {days:.1f} 天",
                "hint": f"SKU {r['id']} 建议补货，不宜加大投放。",
            }
        )

    bad = db.execute(
        text(
            """
            SELECT c.id, c.name,
                   CASE WHEN SUM(s.cost) > 0 THEN SUM(s.gmv) / SUM(s.cost) ELSE 0 END AS roas
            FROM campaigns c
            JOIN campaign_daily_stats s ON s.campaign_id = c.id
            WHERE s.stat_date BETWEEN CAST(:d AS date) - 4 AND CAST(:d AS date)
            GROUP BY c.id, c.name
            HAVING SUM(s.cost) > 0 AND SUM(s.gmv) / SUM(s.cost) < 2
            ORDER BY roas ASC
            LIMIT 3
            """
        ),
        {"d": d},
    ).mappings().all()
    for r in bad:
        roas = float(r["roas"])
        items.append(
            {
                "level": "crit" if roas < 1.5 else "warn",
                "topic": "ads",
                "title": f"计划 {r['id']} 近 5 日 ROAS {roas:.2f}",
                "hint": "按投放规范应提交预算下调，需主管审批。",
            }
        )

    good = db.execute(
        text(
            """
            SELECT c.id, c.name,
                   CASE WHEN SUM(s.cost) > 0 THEN SUM(s.gmv) / SUM(s.cost) ELSE 0 END AS roas
            FROM campaigns c
            JOIN campaign_daily_stats s ON s.campaign_id = c.id
            WHERE s.stat_date BETWEEN CAST(:d AS date) - 6 AND CAST(:d AS date)
            GROUP BY c.id, c.name
            HAVING SUM(s.cost) > 0
            ORDER BY roas DESC
            LIMIT 1
            """
        ),
        {"d": d},
    ).mappings().first()
    if good:
        items.append(
            {
                "level": "ok",
                "topic": "ads",
                "title": f"{good['name']} 近 7 日 ROAS {float(good['roas']):.2f}",
                "hint": "在库存充足时可考虑申请上调预算（单次不超过 30%）。",
            }
        )
    return items[:8]


TOPIC_BY_ROLE = {
    "operator": {"gmv", "inventory"},
    "product_manager": {"inventory", "gmv"},
    "ads_specialist": {"ads"},
    "ops_manager": {"gmv", "inventory", "ads"},
    "executive": {"gmv", "ads"},
}


def _money(n: float) -> str:
    return f"¥{n:,.0f}"


def inventory_risks(db: Session, limit: int = 8) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            WITH sales AS (
              SELECT oi.product_id, SUM(oi.quantity)::float / 7 AS avg_qty
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
              WHERE o.status IN ('paid', 'shipped', 'completed')
                AND o.created_at::date BETWEEN CAST(:d AS date) - 6 AND CAST(:d AS date)
              GROUP BY oi.product_id
            )
            SELECT p.id, p.name, p.category, i.stock,
                   CASE WHEN s.avg_qty > 0 THEN i.stock / s.avg_qty ELSE 999 END AS days
            FROM inventory i
            JOIN products p ON p.id = i.product_id
            LEFT JOIN sales s ON s.product_id = i.product_id
            ORDER BY CASE WHEN s.avg_qty > 0 THEN i.stock / s.avg_qty ELSE 999 END ASC
            LIMIT :lim
            """
        ),
        {"d": d, "lim": limit},
    ).mappings().all()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "category": r["category"],
            "stock": int(r["stock"]),
            "days": round(float(r["days"]), 1),
        }
        for r in rows
    ]


def worst_profit(db: Session, limit: int = 8) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT p.id, p.name, p.category,
                   COALESCE(s.gmv, 0) AS gmv,
                   COALESCE(s.profit, 0) AS profit
            FROM products p
            LEFT JOIN (
              SELECT oi.product_id,
                     SUM(oi.payment_amount) AS gmv,
                     SUM(oi.payment_amount - oi.quantity * p2.cost - COALESCE(oi.refund_amount, 0)) AS profit
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
              JOIN products p2 ON p2.id = oi.product_id
              WHERE o.status IN ('paid', 'shipped', 'completed')
                AND o.created_at::date BETWEEN CAST(:d AS date) - 29 AND CAST(:d AS date)
              GROUP BY oi.product_id
            ) s ON s.product_id = p.id
            ORDER BY COALESCE(s.profit, 0) ASC
            LIMIT :lim
            """
        ),
        {"d": d, "lim": limit},
    ).mappings().all()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "category": r["category"],
            "gmv": round(float(r["gmv"] or 0), 2),
            "profit": round(float(r["profit"] or 0), 2),
        }
        for r in rows
    ]


def campaign_board(db: Session) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT c.id, c.name, c.daily_budget, c.product_id, p.name AS product_name,
                   COALESCE(SUM(s.cost), 0) AS cost, COALESCE(SUM(s.gmv), 0) AS gmv
            FROM campaigns c
            JOIN products p ON p.id = c.product_id
            LEFT JOIN campaign_daily_stats s
              ON s.campaign_id = c.id
             AND s.stat_date BETWEEN CAST(:d AS date) - 4 AND CAST(:d AS date)
            GROUP BY c.id, c.name, c.daily_budget, c.product_id, p.name
            ORDER BY CASE WHEN COALESCE(SUM(s.cost),0)>0 THEN SUM(s.gmv)/SUM(s.cost) ELSE 0 END ASC
            """
        ),
        {"d": d},
    ).mappings().all()
    out = []
    for r in rows:
        cost = float(r["cost"] or 0)
        gmv = float(r["gmv"] or 0)
        out.append(
            {
                "id": r["id"],
                "name": r["name"],
                "product_id": r["product_id"],
                "product_name": r["product_name"],
                "daily_budget": float(r["daily_budget"]),
                "cost": round(cost, 2),
                "gmv": round(gmv, 2),
                "roas": round(gmv / cost, 2) if cost else 0,
            }
        )
    return out


def category_gmv(db: Session) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT p.category, SUM(oi.payment_amount) AS gmv
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.status IN ('paid', 'shipped', 'completed') AND o.created_at::date = CAST(:d AS date)
            GROUP BY p.category
            ORDER BY gmv DESC
            """
        ),
        {"d": d},
    ).mappings().all()
    return [{"category": r["category"], "gmv": round(float(r["gmv"] or 0), 2)} for r in rows]


def workspace_home(db: Session, user: dict) -> dict:
    role = user["role"]
    kpis = kpi_bundle(db)
    all_insights = insights(db)
    topics = TOPIC_BY_ROLE.get(role, TOPIC_BY_ROLE["operator"])
    shown = [i for i in all_insights if i.get("topic") in topics]
    if role == "executive":
        shown = [i for i in shown if i["topic"] != "inventory"]
        low_n = sum(1 for i in all_insights if i.get("topic") == "inventory")
        if low_n:
            shown.append(
                {
                    "level": "warn",
                    "topic": "inventory",
                    "title": f"{low_n} 个在售商品库存偏紧",
                    "hint": "详情由商品经理处理，管理层看板不下钻 SKU。",
                }
            )

    pending = db.execute(
        text(
            """
            SELECT COUNT(*) FROM approvals
            WHERE status = 'pending'
              AND (:all = TRUE OR requester_id = :uid)
            """
        ),
        {"all": "approvals.decide" in user["permissions"], "uid": user["id"]},
    ).scalar()
    todo = db.execute(text("SELECT COUNT(*) FROM tasks WHERE status <> 'done'")).scalar()
    camps = campaign_board(db) if role in {"ads_specialist", "ops_manager", "operator"} else []
    low_camps = [c for c in camps if c["roas"] < 2]
    inv = inventory_risks(db) if role in {"operator", "product_manager", "ops_manager"} else []
    profits = worst_profit(db) if role in {"product_manager", "ops_manager", "executive"} else []
    cats = category_gmv(db)

    cards: list[dict]
    panels: list[dict]
    if role == "product_manager":
        cards = [
            {"label": "本月毛利", "value": _money(kpis["profit_mtd"]), "hint": "实付减成本"},
            {"label": "今日 GMV", "value": _money(kpis["gmv_today"]), "hint": f"{kpis['gmv_delta_pct']*100:.1f}% vs 7日均"},
            {"label": "库存预警", "value": str(sum(1 for x in inv if x['days'] <= 5)), "hint": "可售天数 ≤ 5"},
            {"label": "负毛利 SKU", "value": str(sum(1 for x in profits if x['profit'] < 0)), "hint": "近 30 日"},
        ]
        panels = [
            {"kind": "profit", "title": "近 30 日毛利最差商品", "rows": profits[:8]},
            {"kind": "inventory", "title": "库存可售天数（由低到高）", "rows": inv[:8]},
        ]
        title, subtitle = "商品经营看板", "盯毛利、库存和差评，不负责改广告预算"
    elif role == "ads_specialist":
        cards = [
            {"label": "今日消耗", "value": _money(kpis["ad_cost_today"]), "hint": "广告花费"},
            {"label": "今日 ROAS", "value": f"{kpis['ad_roas']:.2f}", "hint": f"ROI {kpis['ad_roi']:.2f}"},
            {"label": "低效计划", "value": str(len(low_camps)), "hint": "近 5 日 ROAS < 2"},
            {"label": "我的待审方案", "value": str(int(pending or 0)), "hint": "提交后等主管批准"},
        ]
        panels = [{"kind": "campaigns", "title": "近 5 日计划效率（差→好）", "rows": camps[:12]}]
        title, subtitle = "广告投放看板", "看消耗与 ROAS，下调预算需主管审批后才会改库"
    elif role == "ops_manager":
        cards = [
            {"label": "今日 GMV", "value": _money(kpis["gmv_today"]), "hint": f"{kpis['gmv_delta_pct']*100:.1f}% vs 7日均"},
            {"label": "本月毛利", "value": _money(kpis["profit_mtd"]), "hint": "全店"},
            {"label": "广告 ROAS", "value": f"{kpis['ad_roas']:.2f}", "hint": f"消耗 {_money(kpis['ad_cost_today'])}"},
            {"label": "待我审批", "value": str(int(pending or 0)), "hint": f"未完成任务 {int(todo or 0)}"},
        ]
        panels = [
            {"kind": "campaigns", "title": "需关注的投放", "rows": low_camps or camps[:5]},
            {"kind": "profit", "title": "利润拖累商品", "rows": profits[:5]},
        ]
        title, subtitle = "运营管理看板", "看全局异常、批预算、给团队派任务"
    elif role == "executive":
        cards = [
            {"label": "本月 GMV", "value": _money(kpis["gmv_mtd"]), "hint": "月至今"},
            {"label": "本月毛利", "value": _money(kpis["profit_mtd"]), "hint": "不下钻订单"},
            {"label": "今日相对 7 日均", "value": f"{kpis['gmv_delta_pct']*100:.1f}%", "hint": "今日 GMV " + _money(kpis["gmv_today"])},
            {"label": "广告 ROAS", "value": f"{kpis['ad_roas']:.2f}", "hint": "全店汇总"},
        ]
        panels = [{"kind": "categories", "title": "今日类目结构（汇总）", "rows": cats}]
        title, subtitle = "经营概览", "只读汇总：看为什么、投哪个，不处理执行细节"
    else:
        cards = [
            {"label": "今日 GMV", "value": _money(kpis["gmv_today"]), "hint": f"{kpis['gmv_delta_pct']*100:.1f}% vs 7日均"},
            {"label": "订单", "value": str(kpis["orders_today"]), "hint": f"客单价 {_money(kpis['aov'])}"},
            {"label": "退款率", "value": f"{kpis['refund_rate']*100:.2f}%", "hint": "含部分退"},
            {"label": "待办任务", "value": str(int(todo or 0)), "hint": "含系统预置任务"},
        ]
        panels = [
            {"kind": "categories", "title": "今日类目 GMV", "rows": cats},
            {"kind": "inventory", "title": "可能缺货的商品", "rows": [x for x in inv if x["days"] <= 7][:8]},
        ]
        title, subtitle = "今日运营看板", "看异常、问原因、建任务；不能直接改广告预算"

    return {
        "role": role,
        "role_name": user["role_name"],
        "title": title,
        "subtitle": subtitle,
        "business_date": kpis["business_date"],
        "cards": cards,
        "insights": shown[:6],
        "questions": SUGGESTED.get(role, SUGGESTED["operator"]),
        "panels": panels,
        "pending_approvals": int(pending or 0),
    }


def daily_trend(db: Session, days: int = 7) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT gs::date AS dt,
                   COALESCE((
                     SELECT SUM(payment_amount) FROM orders
                     WHERE status IN ('paid', 'shipped', 'completed') AND created_at::date = gs::date
                   ), 0) AS gmv,
                   COALESCE((
                     SELECT COUNT(*) FROM orders
                     WHERE status IN ('paid', 'shipped', 'completed') AND created_at::date = gs::date
                   ), 0) AS orders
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
    return [
        {
            "date": r["dt"].isoformat(),
            "gmv": round(float(r["gmv"] or 0), 2),
            "orders": int(r["orders"] or 0),
            "aov": round(float(r["gmv"] or 0) / int(r["orders"] or 0), 2) if r["orders"] else 0,
        }
        for r in rows
    ]


def daily_ad_trend(db: Session, days: int = 7) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT gs::date AS dt,
                   COALESCE((
                     SELECT SUM(cost) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS cost,
                   COALESCE((
                     SELECT SUM(gmv) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS gmv,
                   COALESCE((
                     SELECT SUM(clicks) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS clicks,
                   COALESCE((
                     SELECT SUM(orders_count) FROM campaign_daily_stats WHERE stat_date = gs::date
                   ), 0) AS orders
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
    out = []
    for r in rows:
        cost = float(r["cost"] or 0)
        gmv = float(r["gmv"] or 0)
        clicks = int(r["clicks"] or 0)
        orders = int(r["orders"] or 0)
        out.append(
            {
                "date": r["dt"].isoformat(),
                "cost": round(cost, 2),
                "gmv": round(gmv, 2),
                "clicks": clicks,
                "orders": orders,
                "roas": round(gmv / cost, 2) if cost else 0,
                "cvr": round(orders / clicks, 4) if clicks else 0,
            }
        )
    return out


def product_rank(db: Session, days: int = 30, limit: int = 10) -> list[dict]:
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT p.id, p.name, p.category,
                   COALESCE(s.qty, 0) AS qty,
                   COALESCE(s.gmv, 0) AS gmv
            FROM products p
            LEFT JOIN (
              SELECT oi.product_id, SUM(oi.quantity) AS qty, SUM(oi.payment_amount) AS gmv
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
              WHERE o.status IN ('paid', 'shipped', 'completed')
                AND o.created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
              GROUP BY oi.product_id
            ) s ON s.product_id = p.id
            ORDER BY COALESCE(s.gmv, 0) DESC
            LIMIT :lim
            """
        ),
        {"d": d, "days": days, "lim": limit},
    ).mappings().all()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "category": r["category"],
            "qty": int(r["qty"] or 0),
            "gmv": round(float(r["gmv"] or 0), 2),
        }
        for r in rows
    ]


def open_tasks(db: Session, limit: int = 6) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT id, title, priority, status, source
            FROM tasks WHERE status <> 'done'
            ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, id DESC
            LIMIT :lim
            """
        ),
        {"lim": limit},
    ).mappings().all()
    return [dict(r) for r in rows]


def pending_approvals(db: Session, user: dict, limit: int = 5) -> list[dict]:
    if not (user["permissions"] & {"approvals.submit", "approvals.decide"}):
        return []
    rows = db.execute(
        text(
            """
            SELECT a.id, a.action_type, a.payload_json, a.created_at, u.name AS requester_name
            FROM approvals a
            JOIN staff_users u ON u.id = a.requester_id
            WHERE a.status = 'pending'
              AND (:all = TRUE OR a.requester_id = :uid)
            ORDER BY a.id DESC
            LIMIT :lim
            """
        ),
        {
            "all": "approvals.decide" in user["permissions"],
            "uid": user["id"],
            "lim": limit,
        },
    ).mappings().all()
    out = []
    for r in rows:
        item = dict(r)
        if hasattr(item.get("created_at"), "isoformat"):
            item["created_at"] = item["created_at"].isoformat()
        payload = item.get("payload_json") or {}
        old_b = float(payload.get("old_budget") or 0)
        new_b = float(payload.get("new_budget") or 0)
        item["severity"] = "high" if new_b and old_b and new_b < old_b else "medium"
        out.append(item)
    return out


def workbench(db: Session, user: dict) -> dict:
    home = workspace_home(db, user)
    kpis = kpi_bundle(db)
    trend = daily_trend(db, 7)
    ads = daily_ad_trend(db, 7)
    metrics = [
        {
            "key": "gmv",
            "label": "销售额",
            "value": _money(kpis["gmv_today"]),
            "delta": kpis["gmv_delta_pct"],
            "hint": "较 7 日均",
            "spark": [x["gmv"] for x in trend],
        },
        {
            "key": "orders",
            "label": "订单量",
            "value": str(kpis.get("orders_today") or "—"),
            "delta": None,
            "hint": f"客单价 {_money(kpis['aov'])}",
            "spark": [x["orders"] for x in trend],
        },
        {
            "key": "aov",
            "label": "客单价",
            "value": _money(kpis["aov"]),
            "delta": None,
            "hint": "今日",
            "spark": [x["aov"] for x in trend],
        },
        {
            "key": "ad_cost",
            "label": "广告花费",
            "value": _money(kpis["ad_cost_today"]),
            "delta": None,
            "hint": "今日消耗",
            "spark": [x["cost"] for x in ads],
        },
        {
            "key": "roas",
            "label": "广告 ROAS",
            "value": f"{kpis['ad_roas']:.2f}",
            "delta": None,
            "hint": f"ROI {kpis['ad_roi']:.2f}",
            "spark": [x["roas"] for x in ads],
        },
        {
            "key": "cvr",
            "label": "支付转化",
            "value": f"{kpis['conversion']*100:.2f}%",
            "delta": None,
            "hint": f"退款率 {kpis['refund_rate']*100:.2f}%",
            "spark": [x["cvr"] for x in ads],
        },
    ]
    if user["role"] == "executive":
        metrics[1]["value"] = "汇总"
        metrics[1]["hint"] = "管理层不下钻订单量"
    return {
        **home,
        "kpis_raw": kpis,
        "metrics": metrics,
        "trend": trend,
        "product_rank": product_rank(db) if "data.summary_only" not in user["permissions"] else [],
        "categories": category_gmv(db),
        "campaigns": campaign_board(db)
        if user["role"] != "product_manager" and "data.summary_only" not in user["permissions"]
        else [],
        "inventory": inventory_risks(db)
        if user["role"] != "ads_specialist" and "data.summary_only" not in user["permissions"]
        else [],
    }


def rail(db: Session, user: dict) -> dict:
    home = workspace_home(db, user)
    return {
        "questions": home["questions"],
        "alerts": home["insights"],
        "tasks": open_tasks(db) if "tasks.read" in user["permissions"] else [],
        "approvals": pending_approvals(db, user),
        "business_date": home["business_date"],
        "role_name": user["role_name"],
        "name": user["name"],
    }
