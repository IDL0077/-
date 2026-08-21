from __future__ import annotations

import json
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Callable

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.metrics import business_date


def _jsonable(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_jsonable(v) for v in value]
    return value


@dataclass
class ToolContext:
    db: Session
    user: dict
    run_id: str
    pending_approval_id: int | None = None
    spans: list[dict] = field(default_factory=list)

    @property
    def permissions(self) -> set[str]:
        return self.user["permissions"]

    def allow(self, *codes: str) -> bool:
        return any(c in self.permissions for c in codes)

    def deny(self, code: str) -> dict:
        return {"error": f"当前角色缺少权限 {code}，请更换账号或提交主管审批。"}

    def record(self, name: str, span_type: str, inputs: dict, output: Any, ms: int) -> None:
        payload = _jsonable(output)
        self.spans.append(
            {
                "name": name,
                "span_type": span_type,
                "input_json": inputs,
                "output_json": payload if isinstance(payload, (dict, list)) else {"result": payload},
                "duration_ms": ms,
            }
        )


def wrap(ctx: ToolContext, name: str, fn: Callable[..., Any], **kwargs: Any) -> Any:
    t0 = time.perf_counter()
    out = fn(ctx, **kwargs)
    ctx.record(name, "tool", kwargs, out, int((time.perf_counter() - t0) * 1000))
    return out


def get_product(ctx: ToolContext, product_id: str) -> dict:
    if not ctx.allow("products.read"):
        return ctx.deny("products.read")
    row = ctx.db.execute(
        text("SELECT id, name, category, brand, price, cost, status FROM products WHERE id = :id"),
        {"id": product_id},
    ).mappings().first()
    return dict(row) if row else {"error": "商品不存在"}


def get_product_sales(ctx: ToolContext, days: int = 30, product_id: str | None = None, limit: int = 10) -> dict:
    if not ctx.allow("products.read"):
        return ctx.deny("products.read")
    d = business_date(ctx.db)
    limit = 5 if "data.summary_only" in ctx.permissions else min(limit, 20)
    rows = ctx.db.execute(
        text(
            """
            SELECT p.id, p.name, p.category,
                   SUM(oi.quantity) AS qty,
                   SUM(oi.payment_amount) AS gmv
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.status = 'paid'
              AND o.created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
              AND (CAST(:pid AS TEXT) IS NULL OR p.id = :pid)
            GROUP BY p.id, p.name, p.category
            ORDER BY gmv ASC
            LIMIT :lim
            """
        ),
        {"d": d, "days": days, "pid": product_id, "lim": limit},
    ).mappings().all()
    return {"business_date": d.isoformat(), "days": days, "items": [dict(r) for r in rows]}


def get_product_profit(ctx: ToolContext, days: int = 30, limit: int = 10) -> dict:
    if not ctx.allow("products.read"):
        return ctx.deny("products.read")
    d = business_date(ctx.db)
    limit = 5 if "data.summary_only" in ctx.permissions else min(limit, 20)
    rows = ctx.db.execute(
        text(
            """
            SELECT p.id, p.name, p.category, p.price, p.cost,
                   SUM(oi.quantity) AS qty,
                   SUM(oi.payment_amount) AS gmv,
                   SUM(oi.payment_amount - oi.quantity * p.cost) AS profit
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.status = 'paid'
              AND o.created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
            GROUP BY p.id, p.name, p.category, p.price, p.cost
            ORDER BY profit ASC
            LIMIT :lim
            """
        ),
        {"d": d, "days": days, "lim": limit},
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


def get_inventory(ctx: ToolContext, product_id: str | None = None, low_days: int = 7) -> dict:
    if not ctx.allow("inventory.read"):
        return ctx.deny("inventory.read")
    d = business_date(ctx.db)
    rows = ctx.db.execute(
        text(
            """
            WITH sales AS (
              SELECT oi.product_id, SUM(oi.quantity)::float / 7 AS avg_qty
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
              WHERE o.status = 'paid'
                AND o.created_at::date BETWEEN CAST(:d AS date) - 6 AND CAST(:d AS date)
              GROUP BY oi.product_id
            )
            SELECT p.id, p.name, i.stock, i.reserved_stock,
                   COALESCE(s.avg_qty, 0) AS avg_daily_qty,
                   CASE WHEN COALESCE(s.avg_qty, 0) > 0 THEN i.stock / s.avg_qty ELSE 999 END AS days_of_supply
            FROM inventory i
            JOIN products p ON p.id = i.product_id
            LEFT JOIN sales s ON s.product_id = i.product_id
            WHERE (CAST(:pid AS TEXT) IS NULL OR p.id = :pid)
            ORDER BY days_of_supply ASC
            LIMIT 15
            """
        ),
        {"d": d, "pid": product_id},
    ).mappings().all()
    items = [dict(r) for r in rows]
    if product_id is None:
        items = [r for r in items if float(r["days_of_supply"]) <= low_days] or items[:8]
    return {"items": items}


def query_gmv(ctx: ToolContext, days: int = 1) -> dict:
    if not ctx.allow("orders.read"):
        return ctx.deny("orders.read")
    d = business_date(ctx.db)
    row = ctx.db.execute(
        text(
            """
            SELECT
              (SELECT COALESCE(SUM(payment_amount),0) FROM orders
                WHERE status='paid' AND created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)) AS gmv,
              (SELECT COUNT(*) FROM orders
                WHERE status='paid' AND created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)) AS orders,
              (SELECT COALESCE(SUM(payment_amount),0)/7.0 FROM orders
                WHERE status='paid' AND created_at::date BETWEEN CAST(:d AS date) - 7 AND CAST(:d AS date) - 1) AS gmv_7d_avg
            """
        ),
        {"d": d, "days": days},
    ).mappings().one()
    gmv = float(row["gmv"] or 0)
    avg = float(row["gmv_7d_avg"] or 0)
    by_cat = []
    if "data.summary_only" not in ctx.permissions:
        by_cat = [
            dict(r)
            for r in ctx.db.execute(
                text(
                    """
                    SELECT p.category, SUM(oi.payment_amount) AS gmv
                    FROM order_items oi
                    JOIN orders o ON o.id = oi.order_id
                    JOIN products p ON p.id = oi.product_id
                    WHERE o.status = 'paid' AND o.created_at::date = CAST(:d AS date)
                    GROUP BY p.category
                    ORDER BY gmv DESC
                    """
                ),
                {"d": d},
            ).mappings().all()
        ]
    return {
        "business_date": d.isoformat(),
        "days": days,
        "gmv": gmv,
        "orders": int(row["orders"] or 0),
        "gmv_7d_avg": avg,
        "delta_pct": (gmv - avg) / avg if avg else 0,
        "by_category": by_cat,
    }


def query_orders_summary(ctx: ToolContext, days: int = 1) -> dict:
    if not ctx.allow("orders.read"):
        return ctx.deny("orders.read")
    d = business_date(ctx.db)
    rows = ctx.db.execute(
        text(
            """
            SELECT status, COUNT(*) AS n, COALESCE(SUM(payment_amount),0) AS amount
            FROM orders
            WHERE created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
            GROUP BY status
            """
        ),
        {"d": d, "days": days},
    ).mappings().all()
    return {"days": days, "by_status": [dict(r) for r in rows]}


def query_refund(ctx: ToolContext, days: int = 7) -> dict:
    if not ctx.allow("orders.read"):
        return ctx.deny("orders.read")
    d = business_date(ctx.db)
    row = ctx.db.execute(
        text(
            """
            SELECT COALESCE(SUM(payment_amount) FILTER (WHERE status='paid'),0) AS gmv,
                   COALESCE(SUM(refund_amount),0) AS refund
            FROM orders
            WHERE created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
            """
        ),
        {"d": d, "days": days},
    ).mappings().one()
    gmv = float(row["gmv"] or 0)
    refund = float(row["refund"] or 0)
    return {"days": days, "gmv": gmv, "refund": refund, "refund_rate": refund / gmv if gmv else 0}


def get_user_segments(ctx: ToolContext) -> dict:
    if not ctx.allow("customers.read"):
        return ctx.deny("customers.read")
    d = business_date(ctx.db)
    row = ctx.db.execute(
        text(
            """
            WITH last_pay AS (
              SELECT customer_id, MAX(created_at::date) AS last_d, COUNT(*) AS freq,
                     SUM(payment_amount) AS monetary
              FROM orders WHERE status = 'paid'
              GROUP BY customer_id
            )
            SELECT
              COUNT(*) FILTER (WHERE c.register_date >= CAST(:d AS date) - 13) AS new_users,
              COUNT(*) FILTER (WHERE lp.last_d >= CAST(:d AS date) - 14 AND lp.freq >= 4 AND lp.monetary >= 800) AS high_value,
              COUNT(*) FILTER (WHERE lp.last_d >= CAST(:d AS date) - 30) AS active,
              COUNT(*) FILTER (WHERE lp.last_d BETWEEN CAST(:d AS date) - 60 AND CAST(:d AS date) - 31) AS silent,
              COUNT(*) FILTER (WHERE lp.last_d < CAST(:d AS date) - 60 OR lp.last_d IS NULL) AS churned
            FROM customers c
            LEFT JOIN last_pay lp ON lp.customer_id = c.id
            """
        ),
        {"d": d},
    ).mappings().one()
    return dict(row)


def get_user_rfm(ctx: ToolContext) -> dict:
    if not ctx.allow("customers.read"):
        return ctx.deny("customers.read")
    d = business_date(ctx.db)
    rows = ctx.db.execute(
        text(
            """
            WITH rfm AS (
              SELECT customer_id,
                     CAST(:d AS date) - MAX(created_at::date) AS recency,
                     COUNT(*) AS frequency,
                     SUM(payment_amount) AS monetary
              FROM orders WHERE status = 'paid'
                AND created_at::date BETWEEN CAST(:d AS date) - 89 AND CAST(:d AS date)
              GROUP BY customer_id
            )
            SELECT
              CASE
                WHEN recency <= 14 AND frequency >= 4 AND monetary >= 800 THEN '高价值'
                WHEN recency <= 30 AND frequency >= 2 THEN '活跃'
                WHEN recency <= 60 THEN '沉默'
                ELSE '流失风险'
              END AS segment,
              COUNT(*) AS users,
              ROUND(AVG(monetary)::numeric, 2) AS avg_monetary
            FROM rfm
            GROUP BY 1
            ORDER BY users DESC
            """
        ),
        {"d": d},
    ).mappings().all()
    return {"segments": [dict(r) for r in rows]}


def get_campaign_metrics(ctx: ToolContext, days: int = 7, campaign_id: str | None = None) -> dict:
    if not ctx.allow("ads.read", "ads.read_summary"):
        return ctx.deny("ads.read")
    d = business_date(ctx.db)
    detail = "ads.read" in ctx.permissions and "data.summary_only" not in ctx.permissions
    totals = ctx.db.execute(
        text(
            """
            SELECT COALESCE(SUM(impressions),0) AS impressions,
                   COALESCE(SUM(clicks),0) AS clicks,
                   COALESCE(SUM(cost),0) AS cost,
                   COALESCE(SUM(orders_count),0) AS orders,
                   COALESCE(SUM(gmv),0) AS gmv
            FROM campaign_daily_stats
            WHERE stat_date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
              AND (CAST(:cid AS TEXT) IS NULL OR campaign_id = :cid)
            """
        ),
        {"d": d, "days": days, "cid": campaign_id},
    ).mappings().one()
    cost = float(totals["cost"] or 0)
    gmv = float(totals["gmv"] or 0)
    clicks = int(totals["clicks"] or 0)
    imps = int(totals["impressions"] or 0)
    summary = {
        "days": days,
        "impressions": imps,
        "clicks": clicks,
        "cost": cost,
        "gmv": gmv,
        "ctr": clicks / imps if imps else 0,
        "cpc": cost / clicks if clicks else 0,
        "roas": gmv / cost if cost else 0,
    }
    if not detail:
        return {"summary": summary, "campaigns": []}
    camps = ctx.db.execute(
        text(
            """
            SELECT c.id, c.name, c.daily_budget, p.name AS product_name,
                   SUM(s.cost) AS cost, SUM(s.gmv) AS gmv, SUM(s.clicks) AS clicks,
                   SUM(s.impressions) AS impressions, SUM(s.orders_count) AS orders
            FROM campaigns c
            JOIN campaign_daily_stats s ON s.campaign_id = c.id
            JOIN products p ON p.id = c.product_id
            WHERE s.stat_date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
              AND (CAST(:cid AS TEXT) IS NULL OR c.id = :cid)
            GROUP BY c.id, c.name, c.daily_budget, p.name
            ORDER BY CASE WHEN SUM(s.cost)>0 THEN SUM(s.gmv)/SUM(s.cost) ELSE 0 END ASC
            """
        ),
        {"d": d, "days": days, "cid": campaign_id},
    ).mappings().all()
    items = []
    for r in camps:
        ccost = float(r["cost"] or 0)
        cgmv = float(r["gmv"] or 0)
        items.append(
            {
                **dict(r),
                "roas": cgmv / ccost if ccost else 0,
            }
        )
    return {"summary": summary, "campaigns": items}


def propose_budget_change(
    ctx: ToolContext,
    campaign_id: str,
    new_daily_budget: float,
    reason: str,
) -> dict:
    if not ctx.allow("ads.propose_budget"):
        return ctx.deny("ads.propose_budget")
    camp = ctx.db.execute(
        text("SELECT id, name, daily_budget FROM campaigns WHERE id = :id"),
        {"id": campaign_id},
    ).mappings().first()
    if not camp:
        return {"error": "计划不存在"}
    payload = {
        "campaign_id": campaign_id,
        "campaign_name": camp["name"],
        "old_budget": float(camp["daily_budget"]),
        "new_budget": float(new_daily_budget),
        "reason": reason,
    }
    row = ctx.db.execute(
        text(
            """
            INSERT INTO approvals (action_type, payload_json, requester_id, status, agent_run_id)
            VALUES ('campaign_budget', CAST(:payload AS jsonb), :uid, 'pending', :run)
            RETURNING id
            """
        ),
        {"payload": json.dumps(payload), "uid": ctx.user["id"], "run": ctx.run_id},
    ).first()
    ctx.db.commit()
    ctx.pending_approval_id = row[0]
    return {
        "approval_id": row[0],
        "status": "pending",
        "message": "已生成预算调整审批单，需运营主管批准后才会改库。",
        "payload": payload,
    }


def search_ops_knowledge(ctx: ToolContext, query: str) -> dict:
    if not ctx.allow("knowledge.read"):
        return ctx.deny("knowledge.read")
    from app.services.embeddings import embed_texts, vector_literal

    vectors = embed_texts([query])
    if vectors:
        has_emb = ctx.db.execute(
            text("SELECT 1 FROM knowledge_chunks WHERE embedding IS NOT NULL LIMIT 1")
        ).first()
        if has_emb:
            rows = ctx.db.execute(
                text(
                    """
                    SELECT d.title, c.content
                    FROM knowledge_chunks c
                    JOIN knowledge_documents d ON d.id = c.document_id
                    WHERE c.embedding IS NOT NULL
                    ORDER BY c.embedding <=> CAST(:q AS vector)
                    LIMIT 6
                    """
                ),
                {"q": vector_literal(vectors[0])},
            ).mappings().all()
            if rows:
                return {"hits": [dict(r) for r in rows], "mode": "vector"}
    tokens = [t for t in query.replace("？", " ").replace("?", " ").split() if len(t) >= 1]
    like = "%" + "%".join(tokens[:4]) + "%" if tokens else f"%{query}%"
    rows = ctx.db.execute(
        text(
            """
            SELECT d.title, c.content
            FROM knowledge_chunks c
            JOIN knowledge_documents d ON d.id = c.document_id
            WHERE c.content ILIKE :q OR d.title ILIKE :q
            LIMIT 6
            """
        ),
        {"q": like if "%" in like else f"%{query}%"},
    ).mappings().all()
    if not rows:
        rows = ctx.db.execute(
            text(
                """
                SELECT d.title, c.content
                FROM knowledge_chunks c
                JOIN knowledge_documents d ON d.id = c.document_id
                WHERE c.content ILIKE :q
                LIMIT 6
                """
            ),
            {"q": f"%{tokens[0] if tokens else query}%"},
        ).mappings().all()
    return {"hits": [dict(r) for r in rows], "mode": "keyword"}


def apply_campaign_budget(db: Session, user: dict, payload: dict) -> dict:
    perms = user.get("permissions") or set()
    if "approvals.decide" not in perms and "ads.execute_budget" not in perms:
        return {"error": "缺少审批执行权限"}
    camp_id = payload.get("campaign_id")
    new_budget = payload.get("new_budget")
    if not camp_id or new_budget is None:
        return {"error": "审批载荷不完整"}
    n = db.execute(
        text("UPDATE campaigns SET daily_budget = :b WHERE id = :id"),
        {"b": new_budget, "id": camp_id},
    ).rowcount
    if not n:
        return {"error": "计划不存在"}
    return {"ok": True, "campaign_id": camp_id, "daily_budget": float(new_budget)}


_SQL_FORBIDDEN = re.compile(
    r"\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|execute|call|do)\b"
)
_SQL_ALLOWED_TABLES = {
    "products",
    "inventory",
    "orders",
    "order_items",
    "reviews",
    "campaigns",
    "campaign_daily_stats",
    "competitors",
    "competitor_offers",
    "customers",
    "tasks",
    "knowledge_documents",
    "sops",
    "quotes",
    "crm_leads",
    "traffic_daily",
    "alert_rules",
}


def run_readonly_sql(ctx: ToolContext, sql: str) -> dict:
    if not ctx.allow("data.detail"):
        return ctx.deny("data.detail")
    if "data.summary_only" in ctx.permissions:
        return {"error": "管理层禁用任意 SQL，请改用汇总问题。"}
    raw = (sql or "").strip().rstrip(";")
    low = raw.lower()
    if not low.startswith("select"):
        return {"error": "只允许单条 SELECT"}
    if ";" in raw:
        return {"error": "禁止多语句"}
    if _SQL_FORBIDDEN.search(low) or "pg_" in low or "information_schema" in low or "password" in low:
        return {"error": "SQL 含有不允许的关键字或系统表"}
    mentioned = {t for t in _SQL_ALLOWED_TABLES if t in low}
    if not mentioned:
        return {"error": "只能查询业务表：" + "、".join(sorted(_SQL_ALLOWED_TABLES))}
    wrapped = f"SELECT * FROM ({raw}) AS q LIMIT 200"
    try:
        rows = ctx.db.execute(text(wrapped)).mappings().all()
    except Exception as exc:  # noqa: BLE001
        return {"error": f"SQL 执行失败：{exc}"}
    return {"rows": [_jsonable(dict(r)) for r in rows], "count": len(rows)}


def create_task(
    ctx: ToolContext,
    title: str,
    description: str = "",
    priority: str = "medium",
    related_product_id: str | None = None,
) -> dict:
    if not ctx.allow("tasks.create"):
        return ctx.deny("tasks.create")
    row = ctx.db.execute(
        text(
            """
            INSERT INTO tasks (title, description, assignee_id, priority, status, source, created_by, related_product_id, updated_at)
            VALUES (:title, :description, :uid, :priority, 'todo', 'agent', :uid, :pid, now())
            RETURNING id
            """
        ),
        {
            "title": title,
            "description": description,
            "uid": ctx.user["id"],
            "priority": priority,
            "pid": related_product_id,
        },
    ).first()
    ctx.db.commit()
    return {"task_id": row[0], "status": "todo"}


def get_task(ctx: ToolContext, task_id: int | None = None) -> dict:
    if not ctx.allow("tasks.read"):
        return ctx.deny("tasks.read")
    if task_id:
        row = ctx.db.execute(text("SELECT * FROM tasks WHERE id = :id"), {"id": task_id}).mappings().first()
        return dict(row) if row else {"error": "任务不存在"}
    rows = ctx.db.execute(
        text("SELECT id, title, status, priority, source FROM tasks ORDER BY id DESC LIMIT 10")
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


def list_pending_approvals(ctx: ToolContext) -> dict:
    if not ctx.allow("approvals.submit", "approvals.decide"):
        return ctx.deny("approvals.submit")
    rows = ctx.db.execute(
        text(
            """
            SELECT id, action_type, payload_json, status, created_at, requester_id
            FROM approvals
            WHERE status = 'pending'
              AND (:all = TRUE OR requester_id = :uid)
            ORDER BY id DESC
            LIMIT 20
            """
        ),
        {"all": "approvals.decide" in ctx.permissions, "uid": ctx.user["id"]},
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


def get_review_themes(ctx: ToolContext, product_id: str | None = None, days: int = 30) -> dict:
    if not ctx.allow("reviews.read"):
        return ctx.deny("reviews.read")
    d = business_date(ctx.db)
    rows = ctx.db.execute(
        text(
            """
            SELECT product_id, rating, content
            FROM reviews
            WHERE created_at::date BETWEEN CAST(:d AS date) - (:days - 1) AND CAST(:d AS date)
              AND (CAST(:pid AS TEXT) IS NULL OR product_id = :pid)
            """
        ),
        {"d": d, "days": days, "pid": product_id},
    ).mappings().all()
    themes = {"续航": 0, "物流": 0, "包装": 0, "价格": 0, "质量": 0}
    neg = 0
    for r in rows:
        if r["rating"] <= 3:
            neg += 1
            text_c = r["content"]
            for k in themes:
                if k in text_c:
                    themes[k] += 1
    total = len(rows) or 1
    return {
        "review_count": len(rows),
        "negative_count": neg,
        "themes": {k: {"count": v, "share": v / neg if neg else 0} for k, v in themes.items()},
        "sample_size": total,
    }


TOOL_REGISTRY: dict[str, dict] = {
    "get_product": {"fn": get_product, "perm": "products.read"},
    "get_product_sales": {"fn": get_product_sales, "perm": "products.read"},
    "get_product_profit": {"fn": get_product_profit, "perm": "products.read"},
    "get_inventory": {"fn": get_inventory, "perm": "inventory.read"},
    "query_gmv": {"fn": query_gmv, "perm": "orders.read"},
    "query_orders_summary": {"fn": query_orders_summary, "perm": "orders.read"},
    "query_refund": {"fn": query_refund, "perm": "orders.read"},
    "get_user_segments": {"fn": get_user_segments, "perm": "customers.read"},
    "get_user_rfm": {"fn": get_user_rfm, "perm": "customers.read"},
    "get_campaign_metrics": {"fn": get_campaign_metrics, "perm": "ads.read_summary"},
    "propose_budget_change": {"fn": propose_budget_change, "perm": "ads.propose_budget"},
    "search_ops_knowledge": {"fn": search_ops_knowledge, "perm": "knowledge.read"},
    "create_task": {"fn": create_task, "perm": "tasks.create"},
    "get_task": {"fn": get_task, "perm": "tasks.read"},
    "list_pending_approvals": {"fn": list_pending_approvals, "perm": "approvals.submit"},
    "get_review_themes": {"fn": get_review_themes, "perm": "reviews.read"},
    "run_readonly_sql": {"fn": run_readonly_sql, "perm": "data.detail"},
}


LC_SCHEMAS = {
    "get_product": {"product_id": "str"},
    "get_product_sales": {"days": "int", "product_id": "str?", "limit": "int"},
    "get_product_profit": {"days": "int", "limit": "int"},
    "get_inventory": {"product_id": "str?", "low_days": "int"},
    "query_gmv": {"days": "int"},
    "query_orders_summary": {"days": "int"},
    "query_refund": {"days": "int"},
    "get_user_segments": {},
    "get_user_rfm": {},
    "get_campaign_metrics": {"days": "int", "campaign_id": "str?"},
    "propose_budget_change": {"campaign_id": "str", "new_daily_budget": "float", "reason": "str"},
    "search_ops_knowledge": {"query": "str"},
    "create_task": {"title": "str", "description": "str", "priority": "str", "related_product_id": "str?"},
    "get_task": {"task_id": "int?"},
    "list_pending_approvals": {},
    "get_review_themes": {"product_id": "str?", "days": "int"},
    "run_readonly_sql": {"sql": "str"},
}


def persist_run(ctx: ToolContext, query: str, answer: str, status: str, latency_ms: int) -> None:
    ctx.db.execute(
        text(
            """
            INSERT INTO agent_runs (id, user_id, query, status, answer, latency_ms)
            VALUES (:id, :uid, :q, :st, :a, :ms)
            ON CONFLICT (id) DO UPDATE SET answer = :a, status = :st, latency_ms = :ms
            """
        ),
        {"id": ctx.run_id, "uid": ctx.user["id"], "q": query, "st": status, "a": answer, "ms": latency_ms},
    )
    for sp in ctx.spans:
        ctx.db.execute(
            text(
                """
                INSERT INTO agent_spans (run_id, name, span_type, input_json, output_json, duration_ms)
                VALUES (:rid, :n, :t, CAST(:i AS jsonb), CAST(:o AS jsonb), :ms)
                """
            ),
            {
                "rid": ctx.run_id,
                "n": sp["name"],
                "t": sp["span_type"],
                "i": json.dumps(sp["input_json"], ensure_ascii=False, default=str),
                "o": json.dumps(sp["output_json"], ensure_ascii=False, default=str),
                "ms": sp["duration_ms"],
            },
        )
    ctx.db.commit()


def new_run_id() -> str:
    return str(uuid.uuid4())
