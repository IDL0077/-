"""Deterministic 90-day merchant seed. Random seed = 42."""

from __future__ import annotations

import os
import random
import sys
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import bcrypt
import psycopg
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parent
KNOWLEDGE_DIR = ROOT / "knowledge"
SCHEMA_PATH = ROOT / "schema.sql"

RNG = random.Random(42)
TODAY = date.today()
DAYS = 90
START = TODAY - timedelta(days=DAYS - 1)

CITIES = ["上海", "北京", "广州", "深圳", "杭州", "成都", "武汉", "南京", "西安", "苏州"]
CATEGORIES = {
    "数码": ["声界", "极充", "键影"],
    "家居": ["栖所", "暖石"],
    "个护": ["澄光", "简研"],
    "食品": ["谷田", "鲜造"],
    "服饰": ["织间", "北裁"],
}

PRODUCT_NAMES = {
    "数码": ["无线耳机", "蓝牙音箱", "充电器", "移动电源", "机械键盘", "鼠标", "平板支架", "数据线"],
    "家居": ["香薰灯", "收纳盒", "保温杯", "抱枕", "桌面时钟", "加湿器"],
    "个护": ["洁面乳", "身体乳", "牙膏", "洗发水", "护手霜"],
    "食品": ["坚果礼盒", "挂耳咖啡", "燕麦片", "果干"],
    "服饰": ["基础T恤", "卫衣", "帆布袋", "袜子"],
}

REVIEW_POS = ["物流很快，包装完整。", "质量不错，会回购。", "和描述一致，好评。", "客服态度好，使用顺手。"]
REVIEW_NEG_BAT = ["续航不行，用两天就没电。", "宣传长续航，实际掉电很快。", "续航太差，没法通勤用。"]
REVIEW_NEG_OTHER = ["包装有点破。", "物流慢了一天。", "味道一般。", "尺码偏小。", "价格有点贵。"]

PERMISSIONS = [
    ("dashboard.view", "看看板"),
    ("products.read", "读商品"),
    ("orders.read", "读订单"),
    ("customers.read", "读用户"),
    ("inventory.read", "读库存"),
    ("reviews.read", "读评价"),
    ("ads.read", "读广告明细"),
    ("ads.read_summary", "读广告汇总"),
    ("ads.propose_budget", "提交预算方案"),
    ("ads.execute_budget", "执行预算"),
    ("tasks.create", "建任务"),
    ("tasks.read", "读任务"),
    ("approvals.submit", "提交审批"),
    ("approvals.decide", "审批"),
    ("agent.chat", "使用助手"),
    ("knowledge.read", "读制度"),
    ("traces.read", "读自己的 Trace"),
    ("traces.read_all", "读全部 Trace"),
    ("data.detail", "下钻明细"),
    ("data.summary_only", "仅汇总"),
    ("data.import", "导入业务 CSV"),
]

ROLE_PERMS = {
    "operator": [
        "dashboard.view", "products.read", "orders.read", "customers.read", "inventory.read",
        "reviews.read", "ads.read", "ads.read_summary", "tasks.create", "tasks.read",
        "agent.chat", "knowledge.read", "traces.read", "data.detail",
    ],
    "product_manager": [
        "dashboard.view", "products.read", "orders.read", "customers.read", "inventory.read",
        "reviews.read", "ads.read_summary", "tasks.create", "tasks.read", "agent.chat",
        "knowledge.read", "traces.read", "data.detail",
    ],
    "ads_specialist": [
        "dashboard.view", "products.read", "orders.read", "ads.read", "ads.read_summary",
        "ads.propose_budget", "tasks.create", "tasks.read", "approvals.submit", "agent.chat",
        "knowledge.read", "traces.read", "data.detail",
    ],
    "ops_manager": [
        "dashboard.view", "products.read", "orders.read", "customers.read", "inventory.read",
        "reviews.read", "ads.read", "ads.read_summary", "ads.propose_budget", "ads.execute_budget",
        "tasks.create", "tasks.read", "approvals.submit", "approvals.decide", "agent.chat",
        "knowledge.read", "traces.read", "traces.read_all", "data.detail", "data.import",
    ],
    "executive": [
        "dashboard.view", "products.read", "orders.read", "customers.read", "inventory.read",
        "reviews.read", "ads.read_summary", "tasks.read", "agent.chat", "knowledge.read",
        "traces.read", "data.summary_only",
    ],
}

STAFF = [
    ("operator@shop.local", "林晓", "operator"),
    ("pm@shop.local", "周衡", "product_manager"),
    ("ads@shop.local", "许宁", "ads_specialist"),
    ("manager@shop.local", "陈启", "ops_manager"),
    ("exec@shop.local", "赵闻", "executive"),
]


def dsn() -> str:
    url = os.environ.get(
        "DATABASE_URL",
        "postgresql+psycopg://copilot:copilot@localhost:5432/copilot",
    )
    return url.replace("postgresql+psycopg://", "postgresql://")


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


def build_products() -> list[dict]:
    rows = []
    n = 0
    # Forced SKUs for anomaly stories
    rows.append(
        {
            "id": "P-BAT-01",
            "name": "声界长续航无线耳机",
            "category": "数码",
            "brand": "声界",
            "price": Decimal("399.00"),
            "cost": Decimal("180.00"),
            "status": "on_sale",
        }
    )
    for i in range(1, 4):
        rows.append(
            {
                "id": f"P-LOSS-0{i}",
                "name": f"冲量引流款 {i}",
                "category": "服饰",
                "brand": "织间",
                "price": Decimal("29.90"),
                "cost": Decimal("28.50"),
                "status": "on_sale",
            }
        )
    n = 4
    while n < 120:
        cat = list(CATEGORIES.keys())[n % 5]
        brand = RNG.choice(CATEGORIES[cat])
        base = RNG.choice(PRODUCT_NAMES[cat])
        pid = f"P{10000 + n}"
        price = Decimal(str(round(RNG.uniform(19, 599), 2)))
        cost = (price * Decimal(str(round(RNG.uniform(0.35, 0.62), 2)))).quantize(Decimal("0.01"))
        rows.append(
            {
                "id": pid,
                "name": f"{brand}{base}",
                "category": cat,
                "brand": brand,
                "price": price,
                "cost": cost,
                "status": "on_sale",
            }
        )
        n += 1
    return rows


def dt_on(day: date, hour: int | None = None) -> datetime:
    h = hour if hour is not None else RNG.randint(8, 22)
    m = RNG.randint(0, 59)
    return datetime.combine(day, time(h, m), tzinfo=timezone(timedelta(hours=8)))


def main() -> None:
    conn = psycopg.connect(dsn())
    conn.autocommit = False
    cur = conn.cursor()

    print("Applying schema if needed...")
    cur.execute(
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'products'"
    )
    if cur.fetchone()[0] == 0:
        cur.execute(SCHEMA_PATH.read_text(encoding="utf-8"))
        conn.commit()

    for stmt in [
        """CREATE TABLE IF NOT EXISTS crm_leads (
            id SERIAL PRIMARY KEY, name TEXT NOT NULL, company TEXT NOT NULL DEFAULT '',
            contact TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'new',
            potential TEXT NOT NULL DEFAULT 'medium', channel TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
            owner_id INTEGER REFERENCES staff_users(id),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now())""",
        """CREATE TABLE IF NOT EXISTS crm_followups (
            id SERIAL PRIMARY KEY,
            lead_id INTEGER NOT NULL REFERENCES crm_leads(id) ON DELETE CASCADE,
            content TEXT NOT NULL, created_by INTEGER REFERENCES staff_users(id),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now())""",
        """CREATE TABLE IF NOT EXISTS quotes (
            id SERIAL PRIMARY KEY, lead_id INTEGER REFERENCES crm_leads(id) ON DELETE SET NULL,
            product_id TEXT NOT NULL REFERENCES products(id), qty INTEGER NOT NULL DEFAULT 1,
            unit_price NUMERIC(12,2) NOT NULL, total NUMERIC(12,2) NOT NULL,
            margin_pct NUMERIC(8,4), status TEXT NOT NULL DEFAULT 'draft', valid_until DATE,
            terms TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES staff_users(id),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now())""",
        """CREATE TABLE IF NOT EXISTS sops (
            id SERIAL PRIMARY KEY, title TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'ops',
            steps TEXT NOT NULL DEFAULT '', script TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())""",
    ]:
        cur.execute(stmt)
    conn.commit()

    print("Truncating...")
    cur.execute(
        """
        TRUNCATE TABLE
            audit_logs, agent_spans, agent_runs, knowledge_chunks, knowledge_documents,
            approvals, tasks, competitor_offers, competitors, campaign_daily_stats,
            campaigns, reviews, order_items, orders, quotes, crm_followups, crm_leads, sops,
            inventory, products, customers,
            role_permissions, staff_users, permissions, roles, business_calendar
        RESTART IDENTITY CASCADE
        """
    )

    for i in range(DAYS):
        cur.execute(
            "INSERT INTO business_calendar (business_date) VALUES (%s)",
            (START + timedelta(days=i),),
        )

    for code, name in [
        ("operator", "运营专员"),
        ("product_manager", "商品经理"),
        ("ads_specialist", "广告投手"),
        ("ops_manager", "运营主管"),
        ("executive", "管理层"),
    ]:
        cur.execute("INSERT INTO roles (code, name) VALUES (%s, %s)", (code, name))

    for code, name in PERMISSIONS:
        cur.execute("INSERT INTO permissions (code, name) VALUES (%s, %s)", (code, name))

    cur.execute("SELECT id, code FROM roles")
    role_ids = {code: rid for rid, code in cur.fetchall()}
    cur.execute("SELECT id, code FROM permissions")
    perm_ids = {code: pid for pid, code in cur.fetchall()}

    for role, perms in ROLE_PERMS.items():
        for p in perms:
            cur.execute(
                "INSERT INTO role_permissions (role_id, permission_id) VALUES (%s, %s)",
                (role_ids[role], perm_ids[p]),
            )

    pw = bcrypt.hashpw(b"demo123", bcrypt.gensalt()).decode()
    staff_ids = {}
    for email, name, role in STAFF:
        cur.execute(
            """
            INSERT INTO staff_users (email, name, password_hash, role_id)
            VALUES (%s, %s, %s, %s) RETURNING id
            """,
            (email, name, pw, role_ids[role]),
        )
        staff_ids[role] = cur.fetchone()[0]

    products = build_products()
    for p in products:
        cur.execute(
            """
            INSERT INTO products (id, name, category, brand, price, cost, status, created_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                p["id"],
                p["name"],
                p["category"],
                p["brand"],
                p["price"],
                p["cost"],
                p["status"],
                dt_on(START - timedelta(days=RNG.randint(20, 200))),
            ),
        )

    product_by_id = {p["id"]: p for p in products}
    catalog = [p["id"] for p in products]
    hot = ["P-BAT-01", "P-LOSS-01", "P-LOSS-02", "P-LOSS-03"] + catalog[10:25]
    weights = [8 if pid in hot else 1 for pid in catalog]

    print("Customers...")
    customer_ids = []
    for i in range(2500):
        reg = START - timedelta(days=RNG.randint(0, 400))
        if i < 80:
            reg = TODAY - timedelta(days=RNG.randint(0, 13))
        last = dt_on(START + timedelta(days=RNG.randint(0, DAYS - 1)))
        cur.execute(
            """
            INSERT INTO customers (gender, age, city, register_date, last_login_at)
            VALUES (%s, %s, %s, %s, %s) RETURNING id
            """,
            (
                RNG.choice(["男", "女"]),
                RNG.randint(18, 55),
                RNG.choice(CITIES),
                reg,
                last,
            ),
        )
        customer_ids.append(cur.fetchone()[0])

    print("Orders...")
    order_n = 0
    item_rows = []
    review_n = 0
    daily_qty: dict[tuple[str, date], int] = {}

    for offset in range(DAYS):
        day = START + timedelta(days=offset)
        weekend = 1.25 if day.weekday() >= 5 else 1.0
        n_orders = int(RNG.randint(90, 160) * weekend)
        if day == TODAY:
            n_orders = int(n_orders * 0.72)

        for _ in range(n_orders):
            order_n += 1
            oid = f"ORD{order_n:06d}"
            cid = RNG.choice(customer_ids)
            n_items = 1 if RNG.random() < 0.75 else 2
            status = "paid"
            if RNG.random() < 0.04:
                status = "cancelled"
            pay = Decimal("0")
            disc = Decimal("0")
            refund = Decimal("0")
            lines = []
            for _i in range(n_items):
                pid = RNG.choices(catalog, weights=weights, k=1)[0]
                if day == TODAY and pid == "P-BAT-01" and RNG.random() < 0.4:
                    pid = catalog[30]
                prod = product_by_id[pid]
                qty = 2 if pid.startswith("P-LOSS") else 1
                if pid == "P-BAT-01" and day >= TODAY - timedelta(days=7):
                    qty = 1
                    # extra volume last 7 days handled by weight already
                unit = prod["price"]
                line_disc = (unit * qty * Decimal("0.05")).quantize(Decimal("0.01")) if RNG.random() < 0.12 else Decimal("0")
                line_pay = (unit * qty - line_disc).quantize(Decimal("0.01"))
                line_ref = Decimal("0")
                if status == "paid" and RNG.random() < 0.025:
                    line_ref = (line_pay * Decimal("1")).quantize(Decimal("0.01")) if RNG.random() < 0.5 else (line_pay * Decimal("0.5")).quantize(Decimal("0.01"))
                if status == "cancelled":
                    line_pay = Decimal("0")
                    line_disc = Decimal("0")
                lines.append((pid, qty, unit, line_disc, line_pay, line_ref))
                pay += line_pay
                disc += line_disc
                refund += line_ref
                daily_qty[(pid, day)] = daily_qty.get((pid, day), 0) + (qty if status == "paid" else 0)

            if status == "paid" and refund >= pay and pay > 0 and RNG.random() < 0.5:
                status = "refunded"

            created = dt_on(day)
            cur.execute(
                """
                INSERT INTO orders (id, customer_id, status, payment_amount, discount_amount, refund_amount, created_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (oid, cid, status, pay, disc, refund, created),
            )
            for pid, qty, unit, line_disc, line_pay, line_ref in lines:
                item_rows.append((oid, pid, qty, unit, line_disc, line_pay, line_ref))
                if status == "paid" and RNG.random() < 0.08:
                    review_n += 1
                    rating = RNG.choices([5, 4, 3, 2, 1], weights=[50, 25, 10, 8, 7])[0]
                    if pid == "P-BAT-01" and rating <= 3 and RNG.random() < 0.75:
                        content = RNG.choice(REVIEW_NEG_BAT)
                    elif prod_category := product_by_id[pid]["category"]:
                        if prod_category == "数码" and rating <= 2 and RNG.random() < 0.55:
                            content = RNG.choice(REVIEW_NEG_BAT)
                        elif rating <= 2:
                            content = RNG.choice(REVIEW_NEG_OTHER)
                        else:
                            content = RNG.choice(REVIEW_POS)
                    cur.execute(
                        """
                        INSERT INTO reviews (customer_id, product_id, rating, content, created_at)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (cid, pid, rating, content, created + timedelta(hours=RNG.randint(2, 48))),
                    )

        if offset % 15 == 0:
            print(f"  day {offset + 1}/{DAYS}, orders={order_n}")

    print(f"Inserting {len(item_rows)} order items...")
    cur.executemany(
        """
        INSERT INTO order_items (order_id, product_id, quantity, unit_price, discount_amount, payment_amount, refund_amount)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        item_rows,
    )

    print("Inventory...")
    for p in products:
        last7 = sum(daily_qty.get((p["id"], TODAY - timedelta(days=d)), 0) for d in range(7))
        avg = max(last7 / 7, 0.2)
        if p["id"] == "P-BAT-01":
            stock = max(int(avg * 2.5), 8)
        else:
            stock = int(avg * RNG.uniform(12, 40) + RNG.randint(20, 80))
        cur.execute(
            "INSERT INTO inventory (product_id, stock, reserved_stock) VALUES (%s, %s, %s)",
            (p["id"], stock, int(stock * 0.05)),
        )

    print("Campaigns...")
    camp_products = ["P-BAT-01"] + catalog[4:21]
    campaigns = []
    for i, pid in enumerate(camp_products):
        cid = "CAMP-ROAS-LOW" if i == 1 else f"CAMP-{i:02d}"
        name = f"{product_by_id[pid]['name']}投放" if cid != "CAMP-ROAS-LOW" else "冲量计划-低效"
        budget = Decimal("800.00") if cid == "CAMP-ROAS-LOW" else Decimal(str(RNG.randint(300, 1800)))
        campaigns.append((cid, name, pid, budget))
        cur.execute(
            """
            INSERT INTO campaigns (id, name, product_id, daily_budget, status)
            VALUES (%s, %s, %s, %s, 'active')
            """,
            (cid, name, pid, budget),
        )

    stats_rows = []
    for cid, name, pid, budget in campaigns:
        for offset in range(DAYS):
            day = START + timedelta(days=offset)
            impressions = RNG.randint(8000, 40000)
            ctr = RNG.uniform(0.035, 0.06)
            clicks = max(int(impressions * ctr), 1)
            cpc = RNG.uniform(1.2, 2.8)
            cost = min(Decimal(str(round(clicks * cpc, 2))), budget)
            if cost == budget:
                clicks = max(int(float(cost) / cpc), 1)
            roas = RNG.uniform(3.2, 6.5)
            if cid == "CAMP-ROAS-LOW" and day >= TODAY - timedelta(days=4):
                roas = RNG.uniform(1.2, 1.8)
                cost = budget
            gmv = (cost * Decimal(str(round(roas, 2)))).quantize(Decimal("0.01"))
            orders_c = max(int(float(gmv) / float(product_by_id[pid]["price"])), 1)
            stats_rows.append((cid, day, impressions, clicks, cost, orders_c, gmv))

    cur.executemany(
        """
        INSERT INTO campaign_daily_stats
            (campaign_id, stat_date, impressions, clicks, cost, orders_count, gmv)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        stats_rows,
    )

    print("Competitors...")
    for name in ("竞品云听", "极速数码坊", "邻店优品"):
        cur.execute("INSERT INTO competitors (name) VALUES (%s)", (name,))
    cur.execute("SELECT id, name FROM competitors")
    comps = cur.fetchall()
    for pid in ["P-BAT-01"] + catalog[5:44]:
        comp_id, _ = RNG.choice(comps)
        price = float(product_by_id[pid]["price"])
        cur.execute(
            """
            INSERT INTO competitor_offers
                (competitor_id, product_id, offer_name, price, rating, selling_point, updated_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                comp_id,
                pid,
                f"对标{product_by_id[pid]['name']}",
                Decimal(str(round(price * RNG.uniform(0.82, 1.05), 2))),
                round(RNG.uniform(4.2, 4.9), 2),
                "价格" if pid == "P-BAT-01" else RNG.choice(["价格", "物流", "赠品"]),
                TODAY,
            ),
        )

    print("Knowledge...")
    for path in sorted(KNOWLEDGE_DIR.glob("*.md")):
        text = path.read_text(encoding="utf-8")
        title = text.splitlines()[0].lstrip("# ").strip()
        cur.execute(
            """
            INSERT INTO knowledge_documents (title, category, content)
            VALUES (%s, %s, %s) RETURNING id
            """,
            (title, path.stem, text),
        )
        doc_id = cur.fetchone()[0]
        for idx, ch in enumerate(chunk_text(text)):
            cur.execute(
                """
                INSERT INTO knowledge_chunks (document_id, chunk_index, content)
                VALUES (%s, %s, %s)
                """,
                (doc_id, idx, ch),
            )

    cur.execute(
        """
        INSERT INTO tasks (title, description, assignee_id, priority, status, source, due_date, created_by, related_product_id)
        VALUES
        (%s, %s, %s, 'high', 'todo', 'seed', %s, %s, 'P-BAT-01'),
        (%s, %s, %s, 'high', 'todo', 'seed', %s, %s, NULL)
        """,
        (
            "处理声界耳机续航差评并评估是否补货",
            "近 7 日销量高、库存紧张，差评集中在续航。",
            staff_ids["operator"],
            TODAY + timedelta(days=2),
            staff_ids["ops_manager"],
            "复盘 CAMP-ROAS-LOW 并提交预算下调",
            "近 5 日 ROAS 跌破 2，按投放规范需主管审批后下调。",
            staff_ids["ads_specialist"],
            TODAY + timedelta(days=1),
            staff_ids["ops_manager"],
        ),
    )

    print("CRM / SOP / quotes...")
    sku = cur.execute("SELECT id, price, cost FROM products ORDER BY id LIMIT 1").fetchone()
    cur.execute(
        """
        INSERT INTO crm_leads (name, company, contact, stage, potential, channel, city, note, owner_id)
        VALUES
        ('王敏', '华东团购社', '13800001111', 'contacted', 'high', '团购', '上海', '想做节日礼盒渠道', %s),
        ('陈浩', '校园分销点', '13900002222', 'new', 'medium', '分销', '杭州', '先要样品价', %s),
        ('刘芳', '社区团长联盟', '13700003333', 'converted', 'high', '社群', '成都', '已下过试单', %s)
        RETURNING id
        """,
        (staff_ids["operator"], staff_ids["operator"], staff_ids["operator"]),
    )
    lead_ids = [r[0] for r in cur.fetchall()]
    if lead_ids:
        cur.execute(
            "INSERT INTO crm_followups (lead_id, content, created_by) VALUES (%s, %s, %s)",
            (lead_ids[0], "已寄样品，下周确认档期。", staff_ids["operator"]),
        )
    if sku:
        price, cost = float(sku[1]), float(sku[2])
        qty = 50
        margin = (price - cost) / price if price else 0
        cur.execute(
            """
            INSERT INTO quotes (lead_id, product_id, qty, unit_price, total, margin_pct, status, valid_until, terms, created_by)
            VALUES (%s, %s, %s, %s, %s, %s, 'draft', %s, %s, %s)
            """,
            (
                lead_ids[0] if lead_ids else None,
                sku[0],
                qty,
                price,
                price * qty,
                margin,
                TODAY + timedelta(days=14),
                "人民币报价，含税，有效期内可下单。大促价需主管确认。",
                staff_ids["ops_manager"],
            ),
        )
    cur.execute(
        """
        INSERT INTO sops (title, stage, steps, script, notes) VALUES
        (%s, 'replenish', %s, %s, %s),
        (%s, 'ads', %s, %s, %s)
        """,
        (
            "可售天数低于 5 天补货",
            "1. 打开产品库核对库存\n2. 建补货任务给运营专员\n3. 通知投手勿加投",
            "该 SKU 可售天数已低于 5 天，按投放规范先停加投、走补货任务，不直接改预算。",
            "对照广告投放规范第 4 条。",
            "ROAS 低于 2 提交下调",
            "1. 广告分析确认近窗 ROAS\n2. 投手提交预算下调审批\n3. 主管在审批中心处理",
            "计划连续低效 ROAS 低于 2.0，建议日预算下调至约 70%，已提交审批，通过后才会改库。",
            "禁止声称已经改了预算。",
        ),
    )

    conn.commit()
    cur.execute("SELECT COUNT(*) FROM orders")
    n_ord = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM products")
    n_prod = cur.fetchone()[0]
    print(f"Done. products={n_prod} orders={n_ord} today={TODAY}")
    conn.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # pragma: no cover
        print("SEED FAILED:", exc, file=sys.stderr)
        raise
