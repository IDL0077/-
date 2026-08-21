"""CSV import for merchant tables. Columns match schema.sql; Chinese aliases accepted."""

from __future__ import annotations

import csv
import io
import json
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Callable

from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

MAX_ROWS = 50000
MAX_ERRORS = 30
PREVIEW_ROWS = 20

ALIASES: dict[str, dict[str, str]] = {
    "products": {
        "id": "id",
        "sku": "id",
        "商品编码": "id",
        "商品id": "id",
        "name": "name",
        "商品名称": "name",
        "名称": "name",
        "category": "category",
        "类目": "category",
        "分类": "category",
        "brand": "brand",
        "品牌": "brand",
        "price": "price",
        "售价": "price",
        "单价": "price",
        "cost": "cost",
        "成本": "cost",
        "status": "status",
        "状态": "status",
        "specs": "specs",
        "规格": "specs",
    },
    "inventory": {
        "product_id": "product_id",
        "sku": "product_id",
        "id": "product_id",
        "商品编码": "product_id",
        "stock": "stock",
        "库存": "stock",
        "reserved_stock": "reserved_stock",
        "占用库存": "reserved_stock",
    },
    "orders": {
        "id": "id",
        "order_id": "id",
        "订单号": "id",
        "customer_id": "customer_id",
        "买家id": "customer_id",
        "status": "status",
        "状态": "status",
        "payment_amount": "payment_amount",
        "实付": "payment_amount",
        "实付金额": "payment_amount",
        "discount_amount": "discount_amount",
        "优惠": "discount_amount",
        "refund_amount": "refund_amount",
        "退款": "refund_amount",
        "created_at": "created_at",
        "下单时间": "created_at",
        "日期": "created_at",
        "tracking_no": "tracking_no",
        "物流单号": "tracking_no",
    },
    "order_items": {
        "order_id": "order_id",
        "订单号": "order_id",
        "product_id": "product_id",
        "sku": "product_id",
        "商品编码": "product_id",
        "quantity": "quantity",
        "数量": "quantity",
        "unit_price": "unit_price",
        "单价": "unit_price",
        "discount_amount": "discount_amount",
        "优惠": "discount_amount",
        "payment_amount": "payment_amount",
        "实付": "payment_amount",
        "refund_amount": "refund_amount",
        "退款": "refund_amount",
    },
    "ads": {
        "campaign_id": "campaign_id",
        "计划id": "campaign_id",
        "stat_date": "stat_date",
        "日期": "stat_date",
        "impressions": "impressions",
        "曝光": "impressions",
        "clicks": "clicks",
        "点击": "clicks",
        "cost": "cost",
        "花费": "cost",
        "消耗": "cost",
        "orders_count": "orders_count",
        "转化订单": "orders_count",
        "gmv": "gmv",
        "广告gmv": "gmv",
        "campaign_name": "campaign_name",
        "计划名称": "campaign_name",
        "product_id": "product_id",
        "sku": "product_id",
        "daily_budget": "daily_budget",
        "日预算": "daily_budget",
    },
    "reviews": {
        "product_id": "product_id",
        "sku": "product_id",
        "商品编码": "product_id",
        "customer_id": "customer_id",
        "买家id": "customer_id",
        "rating": "rating",
        "评分": "rating",
        "content": "content",
        "评价": "content",
        "created_at": "created_at",
        "时间": "created_at",
    },
    "competitors": {
        "competitor": "competitor",
        "竞品": "competitor",
        "product_id": "product_id",
        "sku": "product_id",
        "商品编码": "product_id",
        "offer_name": "offer_name",
        "对标商品": "offer_name",
        "price": "price",
        "价格": "price",
        "rating": "rating",
        "评分": "rating",
        "selling_point": "selling_point",
        "卖点": "selling_point",
        "updated_at": "updated_at",
        "日期": "updated_at",
    },
    "crm": {
        "name": "name",
        "姓名": "name",
        "company": "company",
        "公司": "company",
        "contact": "contact",
        "联系方式": "contact",
        "stage": "stage",
        "阶段": "stage",
        "potential": "potential",
        "潜力": "potential",
        "channel": "channel",
        "渠道": "channel",
        "city": "city",
        "城市": "city",
        "note": "note",
        "备注": "note",
    },
    "traffic": {
        "stat_date": "stat_date",
        "日期": "stat_date",
        "channel": "channel",
        "渠道": "channel",
        "visits": "visits",
        "访问": "visits",
        "orders_count": "orders_count",
        "订单": "orders_count",
        "gmv": "gmv",
    },
}

REQUIRED: dict[str, list[str]] = {
    "products": ["id", "name", "category", "brand", "price", "cost"],
    "inventory": ["product_id", "stock"],
    "orders": ["id", "customer_id", "created_at"],
    "order_items": ["order_id", "product_id", "quantity", "unit_price", "payment_amount"],
    "ads": ["campaign_id", "stat_date", "impressions", "clicks", "cost", "orders_count", "gmv"],
    "reviews": ["product_id", "rating", "content"],
    "competitors": ["competitor", "product_id", "offer_name", "price"],
    "crm": ["name"],
    "traffic": ["stat_date", "channel", "visits"],
}

TEMPLATE_COLUMNS: dict[str, list[str]] = {
    "products": ["id", "name", "category", "brand", "price", "cost", "status", "specs"],
    "inventory": ["product_id", "stock", "reserved_stock"],
    "orders": ["id", "customer_id", "status", "payment_amount", "discount_amount", "refund_amount", "created_at", "tracking_no"],
    "order_items": ["order_id", "product_id", "quantity", "unit_price", "discount_amount", "payment_amount", "refund_amount"],
    "ads": [
        "campaign_id",
        "stat_date",
        "impressions",
        "clicks",
        "cost",
        "orders_count",
        "gmv",
        "campaign_name",
        "product_id",
        "daily_budget",
    ],
    "reviews": ["product_id", "customer_id", "rating", "content", "created_at"],
    "competitors": ["competitor", "product_id", "offer_name", "price", "rating", "selling_point", "updated_at"],
    "crm": ["name", "company", "contact", "stage", "potential", "channel", "city", "note"],
    "traffic": ["stat_date", "channel", "visits", "orders_count", "gmv"],
}

SAMPLE_ROWS: dict[str, list[dict[str, str]]] = {
    "products": [
        {
            "id": "P-DEMO-01",
            "name": "示例无线耳机",
            "category": "数码",
            "brand": "声界",
            "price": "199.00",
            "cost": "80.00",
            "status": "on_sale",
            "specs": "续航 8 小时",
        }
    ],
    "inventory": [{"product_id": "P-DEMO-01", "stock": "120", "reserved_stock": "0"}],
    "orders": [
        {
            "id": "O-DEMO-01",
            "customer_id": "1",
            "status": "paid",
            "payment_amount": "199.00",
            "discount_amount": "0",
            "refund_amount": "0",
            "created_at": date.today().isoformat(),
        }
    ],
    "order_items": [
        {
            "order_id": "O-DEMO-01",
            "product_id": "P-DEMO-01",
            "quantity": "1",
            "unit_price": "199.00",
            "discount_amount": "0",
            "payment_amount": "199.00",
            "refund_amount": "0",
        }
    ],
    "ads": [
        {
            "campaign_id": "CAMP-DEMO-01",
            "stat_date": date.today().isoformat(),
            "impressions": "10000",
            "clicks": "300",
            "cost": "450.00",
            "orders_count": "12",
            "gmv": "2388.00",
            "campaign_name": "示例投放计划",
            "product_id": "P-DEMO-01",
            "daily_budget": "800.00",
        }
    ],
    "reviews": [
        {
            "product_id": "P-DEMO-01",
            "customer_id": "1",
            "rating": "5",
            "content": "续航不错",
            "created_at": date.today().isoformat(),
        }
    ],
    "competitors": [
        {
            "competitor": "对标店A",
            "product_id": "P-DEMO-01",
            "offer_name": "同款耳机",
            "price": "189.00",
            "rating": "4.6",
            "selling_point": "价格",
            "updated_at": date.today().isoformat(),
        }
    ],
    "crm": [
        {
            "name": "赵磊",
            "company": "渠道商",
            "contact": "13600004444",
            "stage": "new",
            "potential": "medium",
            "channel": "转介绍",
            "city": "南京",
            "note": "要样品",
        }
    ],
    "traffic": [
        {
            "stat_date": date.today().isoformat(),
            "channel": "付费·数码",
            "visits": "320",
            "orders_count": "12",
            "gmv": "2400.00",
        }
    ],
}

DATASETS = [
    {"key": "products", "label": "商品", "hint": "主键 id。覆盖模式会清空依赖的库存、订单、广告计划。"},
    {"key": "inventory", "label": "库存", "hint": "主键 product_id，商品须已存在。"},
    {"key": "orders", "label": "订单", "hint": "先导订单头，再导订单行。不存在的 customer_id 会自动建占位买家。"},
    {"key": "order_items", "label": "订单行", "hint": "order_id 与 product_id 都必须已存在。"},
    {"key": "ads", "label": "广告日统计", "hint": "计划不存在时，需带 campaign_name、product_id、daily_budget 以便自动建计划。"},
    {"key": "reviews", "label": "商品评价", "hint": "商品须已存在。customer_id 为空会建占位买家。"},
    {"key": "competitors", "label": "竞品对标", "hint": "按竞品名自动建 competitors，再写入对标价。"},
    {"key": "crm", "label": "CRM 线索", "hint": "按姓名写入线索，阶段默认 new。"},
    {"key": "traffic", "label": "流量日表", "hint": "按日期+渠道覆盖访问量。有这张表后流量分析不再用广告点击近似。"},
]


def ensure_import_permission(db: Session) -> None:
    db.execute(
        text(
            """
            INSERT INTO permissions (code, name)
            SELECT 'data.import', '导入业务 CSV'
            WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'data.import')
            """
        )
    )
    db.execute(
        text(
            """
            INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id
            FROM roles r
            JOIN permissions p ON p.code = 'data.import'
            WHERE r.code = 'ops_manager'
            ON CONFLICT DO NOTHING
            """
        )
    )
    db.commit()


def template_csv(kind: str) -> bytes:
    cols = TEMPLATE_COLUMNS[kind]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    for row in SAMPLE_ROWS[kind]:
        writer.writerow(row)
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def _decode(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "gbk", "gb18030"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _norm_header(kind: str, name: str) -> str | None:
    key = name.strip().lstrip("\ufeff").lower()
    table = {k.lower(): v for k, v in ALIASES[kind].items()}
    return table.get(key) or table.get(name.strip())


def _dec(raw: str, default: str = "0") -> Decimal:
    s = (raw or default).strip().replace(",", "")
    if s == "":
        s = default
    try:
        return Decimal(s)
    except InvalidOperation as exc:
        raise ValueError(f"无法解析数字「{raw}」") from exc


def _int(raw: str, default: str = "0") -> int:
    s = (raw or default).strip().replace(",", "")
    if s == "":
        s = default
    return int(Decimal(s))


def _when(raw: str) -> datetime:
    s = (raw or "").strip().replace("/", "-").replace("T", " ")
    if not s:
        raise ValueError("时间为空")
    if "." in s:
        s = s.split(".")[0]
    if "+" in s[10:]:
        s = s[: 10 + s[10:].find("+")]
    s = s.strip()
    for fmt, n in (("%Y-%m-%d %H:%M:%S", 19), ("%Y-%m-%d %H:%M", 16), ("%Y-%m-%d", 10)):
        try:
            dt = datetime.strptime(s[:n], fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    raise ValueError(f"无法解析时间「{raw}」")


def _day(raw: str) -> date:
    return _when(raw).date()


def parse_csv(kind: str, raw: bytes) -> dict[str, Any]:
    if kind not in REQUIRED:
        return {"ok": False, "errors": [{"row": 0, "message": f"未知类型 {kind}"}], "rows": [], "columns": []}
    text_body = _decode(raw).strip()
    if not text_body:
        return {"ok": False, "errors": [{"row": 0, "message": "文件为空"}], "rows": [], "columns": []}
    reader = csv.DictReader(io.StringIO(text_body))
    if not reader.fieldnames:
        return {"ok": False, "errors": [{"row": 0, "message": "缺少表头"}], "rows": [], "columns": []}
    mapping: dict[str, str] = {}
    for h in reader.fieldnames:
        canon = _norm_header(kind, h or "")
        if canon:
            mapping[h] = canon
    missing = [c for c in REQUIRED[kind] if c not in mapping.values()]
    errors: list[dict[str, Any]] = []
    if missing:
        errors.append({"row": 1, "message": f"缺少列：{', '.join(missing)}。模板列：{', '.join(TEMPLATE_COLUMNS[kind])}"})
        return {"ok": False, "errors": errors, "rows": [], "columns": list(mapping.values())}

    mapped_rows: list[dict[str, Any]] = []
    for i, raw_row in enumerate(reader, start=2):
        if i - 1 > MAX_ROWS:
            errors.append({"row": i, "message": f"超过 {MAX_ROWS} 行上限"})
            break
        mapped_rows.append({mapping[k]: (v or "").strip() for k, v in raw_row.items() if k in mapping})
    parsed = validate_dict_rows(kind, mapped_rows, start_row=2)
    if errors:
        parsed = {
            **parsed,
            "ok": False,
            "errors": errors + parsed.get("errors", []),
        }
    parsed["columns"] = list(dict.fromkeys(mapping.values()))
    return parsed


def _as_str_row(row: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in row.items():
        if value is None:
            out[str(key)] = ""
        elif hasattr(value, "isoformat"):
            out[str(key)] = value.isoformat()
        else:
            out[str(key)] = str(value).strip()
    return out


def _canon_row(kind: str, row: dict[str, Any]) -> dict[str, str]:
    mapped = _as_str_row(row)
    canon: dict[str, str] = {}
    for key, value in mapped.items():
        name = _norm_header(kind, key) or key
        canon[name] = value
    return canon


def validate_dict_rows(kind: str, raw_rows: list[dict[str, Any]], *, start_row: int = 1) -> dict[str, Any]:
    if kind not in REQUIRED:
        return {"ok": False, "errors": [{"row": 0, "message": f"未知类型 {kind}"}], "rows": [], "columns": [], "count": 0}
    if not raw_rows:
        return {
            "ok": False,
            "errors": [{"row": 0, "message": "没有可导入的行"}],
            "rows": [],
            "columns": TEMPLATE_COLUMNS.get(kind, []),
            "count": 0,
        }
    errors: list[dict[str, Any]] = []
    rows: list[dict[str, Any]] = []
    for i, raw in enumerate(raw_rows):
        row_no = start_row + i
        canon = _canon_row(kind, raw)
        missing = [c for c in REQUIRED[kind] if c not in canon]
        if missing:
            if len(errors) < MAX_ERRORS:
                errors.append({"row": row_no, "message": f"缺少列：{', '.join(missing)}"})
            continue
        try:
            rows.append(_coerce(kind, canon))
        except ValueError as exc:
            if len(errors) < MAX_ERRORS:
                errors.append({"row": row_no, "message": str(exc)})
    return {
        "ok": len(errors) == 0 and len(rows) > 0,
        "errors": errors,
        "rows": rows,
        "columns": TEMPLATE_COLUMNS.get(kind, []),
        "count": len(rows),
    }


def _coerce(kind: str, row: dict[str, str]) -> dict[str, Any]:
    if kind == "products":
        pid = row.get("id") or ""
        if not pid:
            raise ValueError("id 为空")
        return {
            "id": pid,
            "name": row.get("name") or pid,
            "category": row.get("category") or "未分类",
            "brand": row.get("brand") or "—",
            "price": _dec(row.get("price", "")),
            "cost": _dec(row.get("cost", "")),
            "status": row.get("status") or "on_sale",
            "specs": row.get("specs") or "",
        }
    if kind == "inventory":
        pid = row.get("product_id") or ""
        if not pid:
            raise ValueError("product_id 为空")
        return {
            "product_id": pid,
            "stock": _int(row.get("stock", "")),
            "reserved_stock": _int(row.get("reserved_stock", ""), "0"),
        }
    if kind == "orders":
        oid = row.get("id") or ""
        if not oid:
            raise ValueError("订单号为空")
        cid = _int(row.get("customer_id", ""))
        st = row.get("status") or "paid"
        if st not in {"paid", "cancelled", "refunded", "shipped", "completed"}:
            raise ValueError(f"订单状态须为 paid / shipped / completed / cancelled / refunded，收到 {st}")
        return {
            "id": oid,
            "customer_id": cid,
            "status": st,
            "payment_amount": _dec(row.get("payment_amount", "")),
            "discount_amount": _dec(row.get("discount_amount", ""), "0"),
            "refund_amount": _dec(row.get("refund_amount", ""), "0"),
            "created_at": _when(row.get("created_at", "")),
            "tracking_no": row.get("tracking_no") or "",
        }
    if kind == "order_items":
        return {
            "order_id": row.get("order_id") or "",
            "product_id": row.get("product_id") or "",
            "quantity": _int(row.get("quantity", "")),
            "unit_price": _dec(row.get("unit_price", "")),
            "discount_amount": _dec(row.get("discount_amount", ""), "0"),
            "payment_amount": _dec(row.get("payment_amount", "")),
            "refund_amount": _dec(row.get("refund_amount", ""), "0"),
        }
    if kind == "ads":
        cid = row.get("campaign_id") or ""
        if not cid:
            raise ValueError("campaign_id 为空")
        return {
            "campaign_id": cid,
            "stat_date": _day(row.get("stat_date", "")),
            "impressions": _int(row.get("impressions", "")),
            "clicks": _int(row.get("clicks", "")),
            "cost": _dec(row.get("cost", "")),
            "orders_count": _int(row.get("orders_count", "")),
            "gmv": _dec(row.get("gmv", "")),
            "campaign_name": row.get("campaign_name") or cid,
            "product_id": row.get("product_id") or "",
            "daily_budget": _dec(row.get("daily_budget", "") or "0", "0"),
        }
    if kind == "reviews":
        pid = row.get("product_id") or ""
        if not pid:
            raise ValueError("product_id 为空")
        rating = _int(row.get("rating", "5"), "5")
        if rating < 1 or rating > 5:
            raise ValueError("评分须为 1-5")
        cid = _int(row.get("customer_id", "") or "0", "0")
        return {
            "product_id": pid,
            "customer_id": cid,
            "rating": rating,
            "content": row.get("content") or "",
            "created_at": _when(row.get("created_at") or date.today().isoformat()),
        }
    if kind == "competitors":
        if not row.get("competitor"):
            raise ValueError("竞品名称为空")
        if not row.get("product_id"):
            raise ValueError("product_id 为空")
        return {
            "competitor": row.get("competitor") or "",
            "product_id": row.get("product_id") or "",
            "offer_name": row.get("offer_name") or row.get("product_id") or "",
            "price": _dec(row.get("price", "")),
            "rating": _dec(row.get("rating", "") or "4.5", "4.5"),
            "selling_point": row.get("selling_point") or "价格",
            "updated_at": _day(row.get("updated_at") or date.today().isoformat()),
        }
    if kind == "crm":
        if not (row.get("name") or "").strip():
            raise ValueError("线索姓名为空")
        return {
            "name": row.get("name") or "",
            "company": row.get("company") or "",
            "contact": row.get("contact") or "",
            "stage": row.get("stage") or "new",
            "potential": row.get("potential") or "medium",
            "channel": row.get("channel") or "",
            "city": row.get("city") or "",
            "note": row.get("note") or "",
        }
    if kind == "traffic":
        ch = row.get("channel") or ""
        if not ch:
            raise ValueError("渠道为空")
        return {
            "stat_date": _day(row.get("stat_date", "")),
            "channel": ch,
            "visits": _int(row.get("visits", "")),
            "orders_count": _int(row.get("orders_count", "") or "0", "0"),
            "gmv": _dec(row.get("gmv", "") or "0", "0"),
        }
    raise ValueError(kind)


def preview_payload(parsed: dict[str, Any]) -> dict[str, Any]:
    rows = parsed.get("rows") or []
    slim = []
    for r in rows[:PREVIEW_ROWS]:
        item = {}
        for k, v in r.items():
            item[k] = v.isoformat() if hasattr(v, "isoformat") else str(v)
        slim.append(item)
    return {
        "ok": parsed["ok"],
        "count": parsed.get("count", len(rows)),
        "columns": parsed.get("columns") or [],
        "preview": slim,
        "errors": parsed.get("errors") or [],
    }


def refresh_business_date(db: Session) -> None:
    d = db.execute(text("SELECT MAX(created_at::date) FROM orders")).scalar()
    if not d:
        return
    db.execute(text("DELETE FROM business_calendar"))
    db.execute(text("INSERT INTO business_calendar (business_date) VALUES (:d)"), {"d": d})


def apply_rows(db: Session, kind: str, rows: list[dict[str, Any]], mode: str) -> dict[str, Any]:
    if mode not in {"upsert", "replace"}:
        raise ValueError("mode 须为 upsert 或 replace")
    if not rows:
        raise ValueError("没有可导入的行")

    if mode == "replace":
        _clear(db, kind)

    writers: dict[str, Callable[[Session, list[dict[str, Any]]], int]] = {
        "products": _write_products,
        "inventory": _write_inventory,
        "orders": _write_orders,
        "order_items": _write_order_items,
        "ads": _write_ads,
        "reviews": _write_reviews,
        "competitors": _write_competitors,
        "crm": _write_crm,
        "traffic": _write_traffic,
    }
    written = writers[kind](db, rows)
    if kind in {"orders", "order_items"}:
        refresh_business_date(db)
    db.commit()
    return {"written": written, "kind": kind, "mode": mode}


MANUAL_RECORD_KINDS = {"products", "inventory"}


def apply_manual_records(db: Session, kind: str, raw_rows: list[dict[str, Any]]) -> dict[str, Any]:
    if kind not in MANUAL_RECORD_KINDS:
        raise ValueError("手工录入仅支持商品和库存")
    parsed = validate_dict_rows(kind, raw_rows)
    if not parsed["ok"]:
        msg = parsed["errors"][0]["message"] if parsed["errors"] else "校验失败"
        raise ValueError(msg)
    result = apply_rows(db, kind, parsed["rows"], "upsert")
    result["records"] = _preview_rows(parsed["rows"])
    return result


def _line_payment(row: dict[str, str]) -> str:
    pay = (row.get("payment_amount") or "").strip()
    if pay:
        return pay
    qty = _dec(row.get("quantity", "0") or "0")
    price = _dec(row.get("unit_price", "0") or "0")
    disc = _dec(row.get("discount_amount", "") or "0", "0")
    return str(qty * price - disc)


def prepare_manual_order(order: dict[str, Any], items: list[dict[str, Any]]) -> tuple[dict[str, str], list[dict[str, str]]]:
    head = _canon_row("orders", order)
    oid = head.get("id") or ""
    prepared: list[dict[str, str]] = []
    total = Decimal("0")
    for raw in items:
        line = _canon_row("order_items", raw)
        if not (line.get("order_id") or "").strip():
            line["order_id"] = oid
        line["payment_amount"] = _line_payment(line)
        if not (line.get("refund_amount") or "").strip():
            line["refund_amount"] = "0"
        if not (line.get("discount_amount") or "").strip():
            line["discount_amount"] = "0"
        total += _dec(line["payment_amount"])
        prepared.append(line)
    if not (head.get("payment_amount") or "").strip():
        head["payment_amount"] = str(total)
    if not (head.get("discount_amount") or "").strip():
        head["discount_amount"] = "0"
    if not (head.get("refund_amount") or "").strip():
        head["refund_amount"] = "0"
    if not (head.get("status") or "").strip():
        head["status"] = "paid"
    return head, prepared


def apply_manual_order(db: Session, order: dict[str, Any], items: list[dict[str, Any]]) -> dict[str, Any]:
    if not items:
        raise ValueError("至少需要一行明细")
    head, prepared = prepare_manual_order(order, items)
    parsed_head = validate_dict_rows("orders", [head])
    parsed_items = validate_dict_rows("order_items", prepared)
    if not parsed_head["ok"]:
        raise ValueError(parsed_head["errors"][0]["message"] if parsed_head["errors"] else "订单头校验失败")
    if not parsed_items["ok"]:
        raise ValueError(parsed_items["errors"][0]["message"] if parsed_items["errors"] else "订单行校验失败")
    order_id = parsed_head["rows"][0]["id"]
    n1 = _write_orders(db, parsed_head["rows"])
    db.execute(text("DELETE FROM order_items WHERE order_id = :id"), {"id": order_id})
    n2 = _write_order_items(db, parsed_items["rows"])
    refresh_business_date(db)
    db.commit()
    return {
        "written": n1 + n2,
        "kind": "order",
        "mode": "upsert",
        "orders": n1,
        "items": n2,
        "records": {"order": _preview_rows(parsed_head["rows"])[0], "items": _preview_rows(parsed_items["rows"])},
    }


def _preview_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    slim = []
    for r in rows:
        item = {}
        for k, v in r.items():
            if hasattr(v, "isoformat"):
                item[k] = v.isoformat()
            else:
                item[k] = str(v)
        slim.append(item)
    return slim


def _public_row(row) -> dict[str, Any] | None:
    if not row:
        return None
    item = dict(row)
    for k, v in list(item.items()):
        if hasattr(v, "isoformat"):
            item[k] = v.isoformat()
        elif isinstance(v, Decimal):
            item[k] = str(v)
    return item


def import_context(db: Session) -> dict[str, Any]:
    d = db.execute(text("SELECT MAX(business_date) FROM business_calendar")).scalar()
    return {"business_date": d.isoformat() if d else date.today().isoformat()}


def list_recent(db: Session, limit: int = 12) -> dict[str, Any]:
    products = db.execute(
        text(
            """
            SELECT id, name, category, brand, price, cost, status, created_at
            FROM products ORDER BY created_at DESC LIMIT :n
            """
        ),
        {"n": limit},
    ).mappings().all()
    inventory = db.execute(
        text(
            """
            SELECT i.product_id, p.name, i.stock, i.reserved_stock, i.updated_at
            FROM inventory i
            JOIN products p ON p.id = i.product_id
            ORDER BY i.updated_at DESC LIMIT :n
            """
        ),
        {"n": limit},
    ).mappings().all()
    orders = db.execute(
        text(
            """
            SELECT o.id, o.customer_id, o.status, o.payment_amount, o.created_at,
                   (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
            FROM orders o
            ORDER BY o.created_at DESC LIMIT :n
            """
        ),
        {"n": limit},
    ).mappings().all()
    return {
        "business_date": import_context(db)["business_date"],
        "products": [_public_row(r) for r in products],
        "inventory": [_public_row(r) for r in inventory],
        "orders": [_public_row(r) for r in orders],
        "hint": "工作台和商品分析只列出近 30 日有销量或低库存的 SKU。刚录入、还没有订单的商品请在本页核对。",
    }


def lookup_product(db: Session, product_id: str) -> dict[str, Any]:
    prod = db.execute(
        text("SELECT id, name, category, brand, price, cost, status, created_at FROM products WHERE id = :id"),
        {"id": product_id},
    ).mappings().first()
    inv = db.execute(
        text("SELECT product_id, stock, reserved_stock, updated_at FROM inventory WHERE product_id = :id"),
        {"id": product_id},
    ).mappings().first()
    return {"product": _public_row(prod), "inventory": _public_row(inv)}


def _clear(db: Session, kind: str) -> None:
    if kind == "products":
        db.execute(text("DELETE FROM campaign_daily_stats"))
        db.execute(text("DELETE FROM campaigns"))
        db.execute(text("DELETE FROM order_items"))
        db.execute(text("DELETE FROM orders"))
        db.execute(text("DELETE FROM reviews"))
        db.execute(text("DELETE FROM competitor_offers"))
        db.execute(text("DELETE FROM inventory"))
        db.execute(text("DELETE FROM products"))
    elif kind == "inventory":
        db.execute(text("DELETE FROM inventory"))
    elif kind == "orders":
        db.execute(text("DELETE FROM order_items"))
        db.execute(text("DELETE FROM orders"))
    elif kind == "order_items":
        db.execute(text("DELETE FROM order_items"))
    elif kind == "ads":
        db.execute(text("DELETE FROM campaign_daily_stats"))
    elif kind == "reviews":
        db.execute(text("DELETE FROM reviews"))
    elif kind == "competitors":
        db.execute(text("DELETE FROM competitor_offers"))
    elif kind == "crm":
        db.execute(text("DELETE FROM crm_followups"))
        db.execute(text("DELETE FROM crm_leads"))
    elif kind == "traffic":
        db.execute(text("DELETE FROM traffic_daily"))


def _write_products(db: Session, rows: list[dict[str, Any]]) -> int:
    for r in rows:
        r.setdefault("specs", "")
    db.execute(
        text(
            """
            INSERT INTO products (id, name, category, brand, price, cost, status, specs)
            VALUES (:id, :name, :category, :brand, :price, :cost, :status, :specs)
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              category = EXCLUDED.category,
              brand = EXCLUDED.brand,
              price = EXCLUDED.price,
              cost = EXCLUDED.cost,
              status = EXCLUDED.status,
              specs = EXCLUDED.specs
            """
        ),
        rows,
    )
    return len(rows)


def _write_inventory(db: Session, rows: list[dict[str, Any]]) -> int:
    missing = []
    ids = {r["product_id"] for r in rows}
    found: set[str] = set()
    if ids:
        stmt = text("SELECT id FROM products WHERE id IN :ids").bindparams(bindparam("ids", expanding=True))
        found = set(db.execute(stmt, {"ids": list(ids)}).scalars().all())
    for r in rows:
        if r["product_id"] not in found:
            missing.append(r["product_id"])
    if missing:
        raise ValueError("商品不存在：" + ", ".join(missing[:8]))
    db.execute(
        text(
            """
            INSERT INTO inventory (product_id, stock, reserved_stock, updated_at)
            VALUES (:product_id, :stock, :reserved_stock, now())
            ON CONFLICT (product_id) DO UPDATE SET
              stock = EXCLUDED.stock,
              reserved_stock = EXCLUDED.reserved_stock,
              updated_at = now()
            """
        ),
        rows,
    )
    return len(rows)


def _write_orders(db: Session, rows: list[dict[str, Any]]) -> int:
    for r in rows:
        r.setdefault("tracking_no", "")
    ids = sorted({r["customer_id"] for r in rows})
    for cid in ids:
        db.execute(
            text(
                """
                INSERT INTO customers (id, gender, age, city, register_date)
                VALUES (:id, 'unknown', 0, '导入', CURRENT_DATE)
                ON CONFLICT (id) DO NOTHING
                """
            ),
            {"id": cid},
        )
    db.execute(text("SELECT setval(pg_get_serial_sequence('customers', 'id'), GREATEST((SELECT MAX(id) FROM customers), 1))"))
    db.execute(
        text(
            """
            INSERT INTO orders (id, customer_id, status, payment_amount, discount_amount, refund_amount, created_at, tracking_no)
            VALUES (:id, :customer_id, :status, :payment_amount, :discount_amount, :refund_amount, :created_at, :tracking_no)
            ON CONFLICT (id) DO UPDATE SET
              customer_id = EXCLUDED.customer_id,
              status = EXCLUDED.status,
              payment_amount = EXCLUDED.payment_amount,
              discount_amount = EXCLUDED.discount_amount,
              refund_amount = EXCLUDED.refund_amount,
              created_at = EXCLUDED.created_at,
              tracking_no = EXCLUDED.tracking_no
            """
        ),
        rows,
    )
    return len(rows)


def _write_order_items(db: Session, rows: list[dict[str, Any]]) -> int:
    if any(not r["order_id"] or not r["product_id"] for r in rows):
        raise ValueError("订单行缺少 order_id 或 product_id")
    db.execute(
        text(
            """
            INSERT INTO order_items (order_id, product_id, quantity, unit_price, discount_amount, payment_amount, refund_amount)
            VALUES (:order_id, :product_id, :quantity, :unit_price, :discount_amount, :payment_amount, :refund_amount)
            """
        ),
        rows,
    )
    return len(rows)


def _write_ads(db: Session, rows: list[dict[str, Any]]) -> int:
    existing = set(db.execute(text("SELECT id FROM campaigns")).scalars().all())
    for r in rows:
        if r["campaign_id"] in existing:
            continue
        if not r["product_id"]:
            raise ValueError(f"计划 {r['campaign_id']} 不存在，请提供 product_id 以便自动创建")
        prod = db.execute(text("SELECT id FROM products WHERE id = :id"), {"id": r["product_id"]}).scalar()
        if not prod:
            raise ValueError(f"计划 {r['campaign_id']} 绑定的商品 {r['product_id']} 不存在")
        budget = r["daily_budget"] if r["daily_budget"] else Decimal("100")
        db.execute(
            text(
                """
                INSERT INTO campaigns (id, name, product_id, daily_budget, status)
                VALUES (:id, :name, :pid, :budget, 'active')
                ON CONFLICT (id) DO NOTHING
                """
            ),
            {"id": r["campaign_id"], "name": r["campaign_name"], "pid": r["product_id"], "budget": budget},
        )
        existing.add(r["campaign_id"])
    db.execute(
        text(
            """
            INSERT INTO campaign_daily_stats (campaign_id, stat_date, impressions, clicks, cost, orders_count, gmv)
            VALUES (:campaign_id, :stat_date, :impressions, :clicks, :cost, :orders_count, :gmv)
            ON CONFLICT (campaign_id, stat_date) DO UPDATE SET
              impressions = EXCLUDED.impressions,
              clicks = EXCLUDED.clicks,
              cost = EXCLUDED.cost,
              orders_count = EXCLUDED.orders_count,
              gmv = EXCLUDED.gmv
            """
        ),
        rows,
    )
    return len(rows)


def _write_reviews(db: Session, rows: list[dict[str, Any]]) -> int:
    for r in rows:
        cid = int(r.get("customer_id") or 0)
        if cid <= 0:
            row = db.execute(
                text(
                    """
                    INSERT INTO customers (gender, age, city, register_date)
                    VALUES ('unknown', 0, '评价导入', CURRENT_DATE) RETURNING id
                    """
                )
            ).first()
            cid = row[0]
        else:
            db.execute(
                text(
                    """
                    INSERT INTO customers (id, gender, age, city, register_date)
                    VALUES (:id, 'unknown', 0, '评价导入', CURRENT_DATE)
                    ON CONFLICT (id) DO NOTHING
                    """
                ),
                {"id": cid},
            )
        db.execute(
            text(
                """
                INSERT INTO reviews (customer_id, product_id, rating, content, created_at)
                VALUES (:cid, :pid, :rating, :content, :ts)
                """
            ),
            {
                "cid": cid,
                "pid": r["product_id"],
                "rating": r["rating"],
                "content": r["content"],
                "ts": r["created_at"],
            },
        )
    return len(rows)


def _write_competitors(db: Session, rows: list[dict[str, Any]]) -> int:
    names = {r["competitor"] for r in rows}
    for name in names:
        db.execute(
            text("INSERT INTO competitors (name) VALUES (:n) ON CONFLICT (name) DO NOTHING"),
            {"n": name},
        )
    ids = {r["name"]: r["id"] for r in db.execute(text("SELECT id, name FROM competitors")).mappings()}
    for r in rows:
        db.execute(
            text(
                """
                INSERT INTO competitor_offers (competitor_id, product_id, offer_name, price, rating, selling_point, updated_at)
                VALUES (:cid, :pid, :name, :price, :rating, :sp, :d)
                """
            ),
            {
                "cid": ids[r["competitor"]],
                "pid": r["product_id"],
                "name": r["offer_name"],
                "price": r["price"],
                "rating": r["rating"],
                "sp": r["selling_point"],
                "d": r["updated_at"],
            },
        )
    return len(rows)


def _write_crm(db: Session, rows: list[dict[str, Any]]) -> int:
    owner = db.execute(text("SELECT id FROM staff_users ORDER BY id LIMIT 1")).scalar()
    for r in rows:
        db.execute(
            text(
                """
                INSERT INTO crm_leads (name, company, contact, stage, potential, channel, city, note, owner_id)
                VALUES (:name, :company, :contact, :stage, :potential, :channel, :city, :note, :oid)
                """
            ),
            {**r, "oid": owner},
        )
    return len(rows)


def _write_traffic(db: Session, rows: list[dict[str, Any]]) -> int:
    db.execute(
        text(
            """
            INSERT INTO traffic_daily (stat_date, channel, visits, orders_count, gmv)
            VALUES (:stat_date, :channel, :visits, :orders_count, :gmv)
            ON CONFLICT (stat_date, channel) DO UPDATE SET
              visits = EXCLUDED.visits,
              orders_count = EXCLUDED.orders_count,
              gmv = EXCLUDED.gmv
            """
        ),
        rows,
    )
    return len(rows)


def audit(db: Session, user_id: int, kind: str, detail: dict[str, Any]) -> None:
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'csv_import', :res, CAST(:detail AS jsonb))
            """
        ),
        {"uid": user_id, "res": kind, "detail": json.dumps(detail, ensure_ascii=False, default=str)},
    )
    db.commit()
