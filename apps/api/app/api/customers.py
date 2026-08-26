from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.geo import province_of, provinces
from app.services.metrics import business_date

router = APIRouter(prefix="/api/customers", tags=["customers"])


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, date) and not isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = float(v)
    return d


def _segment(recency, freq, monetary) -> str:
    if recency is None:
        return "流失风险"
    if recency <= 14 and freq >= 4 and monetary >= 800:
        return "高价值"
    if recency <= 30 and freq >= 2:
        return "活跃"
    if recency <= 60:
        return "沉默"
    return "流失风险"


@router.get("")
def list_customers(
    segment: str = "",
    city: str = "",
    province: str = "",
    q: str = "",
    user: dict = Depends(require_perm("customers.read")),
    db: Session = Depends(get_db),
):
    if "data.summary_only" in user["permissions"]:
        return {"items": [], "cities": [], "provinces": provinces(), "note": "管理层只看分层汇总，不下钻买家。"}
    d = business_date(db)
    rows = db.execute(
        text(
            """
            SELECT c.id, c.gender, c.age, c.city, c.register_date,
                   CAST(:d AS date) - MAX(o.created_at::date) FILTER (WHERE o.status IN ('paid', 'shipped', 'completed')) AS recency,
                   COUNT(o.id) FILTER (WHERE o.status IN ('paid', 'shipped', 'completed')) AS frequency,
                   COALESCE(SUM(o.payment_amount) FILTER (WHERE o.status IN ('paid', 'shipped', 'completed')), 0) AS monetary
            FROM customers c
            LEFT JOIN orders o ON o.customer_id = c.id
              AND o.created_at::date BETWEEN CAST(:d AS date) - 89 AND CAST(:d AS date)
            GROUP BY c.id, c.gender, c.age, c.city, c.register_date
            ORDER BY monetary DESC
            LIMIT 400
            """
        ),
        {"d": d},
    ).mappings().all()
    items = []
    cities = sorted({r["city"] for r in rows if r["city"]})
    for r in rows:
        item = _row(r)
        item["segment"] = _segment(r["recency"], int(r["frequency"] or 0), float(r["monetary"] or 0))
        item["province"] = province_of(r["city"])
        if segment and item["segment"] != segment:
            continue
        if city and item["city"] != city:
            continue
        if province and item["province"] != province:
            continue
        if q.strip() and q.strip() not in str(item["id"]) and q.strip() not in (item["city"] or "") and q.strip() not in item["province"]:
            continue
        items.append(item)
    return {"items": items[:120], "cities": cities, "provinces": provinces()}


@router.get("/{customer_id}")
def customer_detail(customer_id: int, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    if "data.summary_only" in user["permissions"]:
        raise HTTPException(403, "管理层不下钻买家")
    d = business_date(db)
    head = db.execute(
        text(
            """
            SELECT c.id, c.gender, c.age, c.city, c.register_date, c.last_login_at,
                   CAST(:d AS date) - MAX(o.created_at::date) FILTER (WHERE o.status IN ('paid', 'shipped', 'completed')) AS recency,
                   COUNT(o.id) FILTER (WHERE o.status IN ('paid', 'shipped', 'completed')) AS frequency,
                   COALESCE(SUM(o.payment_amount) FILTER (WHERE o.status IN ('paid', 'shipped', 'completed')), 0) AS monetary
            FROM customers c
            LEFT JOIN orders o ON o.customer_id = c.id
            WHERE c.id = :id
            GROUP BY c.id
            """
        ),
        {"id": customer_id, "d": d},
    ).mappings().first()
    if not head:
        raise HTTPException(404, "买家不存在")
    orders = db.execute(
        text(
            """
            SELECT id, status, payment_amount, created_at
            FROM orders WHERE customer_id = :id
            ORDER BY created_at DESC LIMIT 20
            """
        ),
        {"id": customer_id},
    ).mappings().all()
    item = _row(head)
    item["segment"] = _segment(head["recency"], int(head["frequency"] or 0), float(head["monetary"] or 0))
    item["province"] = province_of(head["city"])
    return {"customer": item, "orders": [_row(r) for r in orders]}
