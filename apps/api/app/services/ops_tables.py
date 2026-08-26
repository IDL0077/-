"""Ensure CRM / quotes / SOP tables exist and have a few demo rows."""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import text
from sqlalchemy.orm import Session

DDL = [
    """
    CREATE TABLE IF NOT EXISTS crm_leads (
        id              SERIAL PRIMARY KEY,
        name            TEXT NOT NULL,
        company         TEXT NOT NULL DEFAULT '',
        contact         TEXT NOT NULL DEFAULT '',
        stage           TEXT NOT NULL DEFAULT 'new',
        potential       TEXT NOT NULL DEFAULT 'medium',
        channel         TEXT NOT NULL DEFAULT '',
        city            TEXT NOT NULL DEFAULT '',
        note            TEXT NOT NULL DEFAULT '',
        owner_id        INTEGER REFERENCES staff_users(id),
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_followups (
        id              SERIAL PRIMARY KEY,
        lead_id         INTEGER NOT NULL REFERENCES crm_leads(id) ON DELETE CASCADE,
        content         TEXT NOT NULL,
        created_by      INTEGER REFERENCES staff_users(id),
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS quotes (
        id              SERIAL PRIMARY KEY,
        lead_id         INTEGER REFERENCES crm_leads(id) ON DELETE SET NULL,
        product_id      TEXT NOT NULL REFERENCES products(id),
        qty             INTEGER NOT NULL DEFAULT 1,
        unit_price      NUMERIC(12, 2) NOT NULL,
        total           NUMERIC(12, 2) NOT NULL,
        margin_pct      NUMERIC(8, 4),
        status          TEXT NOT NULL DEFAULT 'draft',
        valid_until     DATE,
        terms           TEXT NOT NULL DEFAULT '',
        created_by      INTEGER REFERENCES staff_users(id),
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS sops (
        id              SERIAL PRIMARY KEY,
        title           TEXT NOT NULL,
        stage           TEXT NOT NULL DEFAULT 'ops',
        steps           TEXT NOT NULL DEFAULT '',
        script          TEXT NOT NULL DEFAULT '',
        notes           TEXT NOT NULL DEFAULT '',
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS specs TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_no TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS remark TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS next_follow_at DATE",
    "ALTER TABLE crm_followups ADD COLUMN IF NOT EXISTS next_at DATE",
    "ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reply TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE reviews ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ",
    "ALTER TABLE reviews ADD COLUMN IF NOT EXISTS replied_by INTEGER REFERENCES staff_users(id)",
    "ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()",
    "ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE sops ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()",
    "ALTER TABLE sops ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1",
    """
    CREATE TABLE IF NOT EXISTS traffic_daily (
        stat_date       DATE NOT NULL,
        channel         TEXT NOT NULL,
        visits          INTEGER NOT NULL DEFAULT 0,
        orders_count    INTEGER NOT NULL DEFAULT 0,
        gmv             NUMERIC(12, 2) NOT NULL DEFAULT 0,
        PRIMARY KEY (stat_date, channel)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS alert_rules (
        id              SERIAL PRIMARY KEY,
        name            TEXT NOT NULL,
        metric          TEXT NOT NULL,
        op              TEXT NOT NULL DEFAULT 'lt',
        threshold       NUMERIC(12, 4) NOT NULL,
        enabled         BOOLEAN NOT NULL DEFAULT TRUE,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS platform_connections (
        id                  SERIAL PRIMARY KEY,
        platform            TEXT NOT NULL UNIQUE,
        shop_name           TEXT NOT NULL DEFAULT '',
        status              TEXT NOT NULL DEFAULT 'disconnected',
        app_key             TEXT NOT NULL DEFAULT '',
        credentials_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
        authorize_state     TEXT,
        last_sync_at        TIMESTAMPTZ,
        last_error          TEXT NOT NULL DEFAULT '',
        created_by          INTEGER REFERENCES staff_users(id),
        created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS platform_sync_logs (
        id              SERIAL PRIMARY KEY,
        platform        TEXT NOT NULL,
        connection_id   INTEGER REFERENCES platform_connections(id) ON DELETE SET NULL,
        status          TEXT NOT NULL,
        message         TEXT NOT NULL DEFAULT '',
        stats_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    "ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS langsmith_url TEXT",
    "ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS trace_backend TEXT NOT NULL DEFAULT 'local'",
]


def chunk_text(text: str, size: int = 280) -> list[str]:
    parts, buf = [], ""
    for line in text.splitlines():
        if not line.strip():
            if buf:
                parts.append(buf.strip())
                buf = ""
            continue
        if len(buf) + len(line) > size and buf:
            parts.append(buf.strip())
            buf = line
        else:
            buf = f"{buf}\n{line}" if buf else line
    if buf:
        parts.append(buf.strip())
    return parts or [text[:size]]


def ensure_ops_tables(db: Session) -> None:
    for stmt in DDL:
        db.execute(text(stmt))
    db.commit()
    db.execute(
        text(
            """
            UPDATE orders
            SET tracking_no = CONCAT('SF', lpad(regexp_replace(id, '\\D', '', 'g'), 12, '0'))
            WHERE COALESCE(tracking_no, '') = ''
              AND status IN ('paid', 'shipped', 'completed')
            """
        )
    )
    db.commit()
    _seed_if_empty(db)
    _seed_alerts(db)
    _seed_traffic(db)


def _seed_if_empty(db: Session) -> None:
    n = db.execute(text("SELECT COUNT(*) FROM crm_leads")).scalar() or 0
    if n:
        return
    owner = db.execute(text("SELECT id FROM staff_users WHERE email = 'operator@shop.local'")).scalar()
    manager = db.execute(text("SELECT id FROM staff_users WHERE email = 'manager@shop.local'")).scalar()
    sku = db.execute(text("SELECT id, price, cost FROM products ORDER BY id LIMIT 1")).mappings().first()
    if not owner or not sku:
        return

    leads = [
        ("王敏", "华东团购社", "13800001111", "contacted", "high", "团购", "上海", "想做节日礼盒渠道"),
        ("陈浩", "校园分销点", "13900002222", "new", "medium", "分销", "杭州", "先要样品价"),
        ("刘芳", "社区团长联盟", "13700003333", "converted", "high", "社群", "成都", "已下过试单"),
    ]
    ids = []
    for name, company, contact, stage, potential, channel, city, note in leads:
        row = db.execute(
            text(
                """
                INSERT INTO crm_leads (name, company, contact, stage, potential, channel, city, note, owner_id)
                VALUES (:name, :company, :contact, :stage, :potential, :channel, :city, :note, :oid)
                RETURNING id
                """
            ),
            {
                "name": name,
                "company": company,
                "contact": contact,
                "stage": stage,
                "potential": potential,
                "channel": channel,
                "city": city,
                "note": note,
                "oid": owner,
            },
        ).first()
        ids.append(row[0])
    db.execute(
        text("INSERT INTO crm_followups (lead_id, content, created_by) VALUES (:lid, :c, :uid)"),
        {"lid": ids[0], "c": "已寄样品，下周确认档期。", "uid": owner},
    )

    price = float(sku["price"])
    cost = float(sku["cost"])
    qty = 50
    margin = (price - cost) / price if price else 0
    db.execute(
        text(
            """
            INSERT INTO quotes (lead_id, product_id, qty, unit_price, total, margin_pct, status, valid_until, terms, created_by)
            VALUES (:lid, :pid, :qty, :price, :total, :m, 'draft', :until, :terms, :uid)
            """
        ),
        {
            "lid": ids[0],
            "pid": sku["id"],
            "qty": qty,
            "price": price,
            "total": price * qty,
            "m": margin,
            "until": date.today() + timedelta(days=14),
            "terms": "人民币报价，含税，有效期内可下单。大促价需主管确认。",
            "uid": manager or owner,
        },
    )

    db.execute(
        text(
            """
            INSERT INTO sops (title, stage, steps, script, notes) VALUES
            (:t1, 'replenish', :s1, :sc1, :n1),
            (:t2, 'ads', :s2, :sc2, :n2)
            """
        ),
        {
            "t1": "可售天数低于 5 天补货",
            "s1": "1. 打开产品库核对库存\n2. 建补货任务给运营专员\n3. 通知投手勿加投",
            "sc1": "该 SKU 可售天数已低于 5 天，按投放规范先停加投、走补货任务，不直接改预算。",
            "n1": "对照广告投放规范第 4 条。",
            "t2": "ROAS 低于 2 提交下调",
            "s2": "1. 广告分析确认近窗 ROAS\n2. 投手提交预算下调审批\n3. 主管在审批中心处理",
            "sc2": "计划连续低效 ROAS 低于 2.0，建议日预算下调至约 70%，已提交审批，通过后才会改库。",
            "n2": "禁止声称已经改了预算。",
        },
    )
    db.commit()


def _seed_alerts(db: Session) -> None:
    n = db.execute(text("SELECT COUNT(*) FROM alert_rules")).scalar() or 0
    if n:
        return
    db.execute(
        text(
            """
            INSERT INTO alert_rules (name, metric, op, threshold, enabled) VALUES
            ('今日 GMV 较 7 日均下降超过 10%', 'gmv_delta_pct', 'lt', -0.10, TRUE),
            ('库存可售天数低于 5 天', 'inventory_days', 'lt', 5, TRUE),
            ('广告计划近 5 日 ROAS 低于 2', 'roas', 'lt', 2, TRUE)
            """
        )
    )
    db.commit()


def _seed_traffic(db: Session) -> None:
    n = db.execute(text("SELECT COUNT(*) FROM traffic_daily")).scalar() or 0
    if n:
        return
    db.execute(
        text(
            """
            INSERT INTO traffic_daily (stat_date, channel, visits, orders_count, gmv)
            SELECT s.stat_date, CONCAT('付费·', p.category),
                   SUM(s.clicks), SUM(s.orders_count), SUM(s.gmv)
            FROM campaign_daily_stats s
            JOIN campaigns c ON c.id = s.campaign_id
            JOIN products p ON p.id = c.product_id
            GROUP BY s.stat_date, p.category
            """
        )
    )
    db.execute(
        text(
            """
            INSERT INTO traffic_daily (stat_date, channel, visits, orders_count, gmv)
            SELECT d.dt, '自然转化', 0,
                   GREATEST(d.paid_orders - COALESCE(a.ad_orders, 0), 0),
                   GREATEST(d.paid_gmv - COALESCE(a.ad_gmv, 0), 0)
            FROM (
              SELECT created_at::date AS dt,
                     COUNT(*) FILTER (WHERE status IN ('paid', 'shipped', 'completed')) AS paid_orders,
                     COALESCE(SUM(payment_amount) FILTER (WHERE status IN ('paid', 'shipped', 'completed')), 0) AS paid_gmv
              FROM orders
              GROUP BY created_at::date
            ) d
            LEFT JOIN (
              SELECT stat_date, SUM(orders_count) AS ad_orders, SUM(gmv) AS ad_gmv
              FROM campaign_daily_stats
              GROUP BY stat_date
            ) a ON a.stat_date = d.dt
            ON CONFLICT (stat_date, channel) DO NOTHING
            """
        )
    )
    db.commit()
