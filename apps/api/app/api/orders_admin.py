from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit

router = APIRouter(tags=["orders-admin"])

ORDER_STATUSES = {"paid", "shipped", "completed", "refunded", "cancelled"}


class OrderPatch(BaseModel):
    status: str | None = None
    tracking_no: str | None = None
    remark: str | None = None


class OrderItemIn(BaseModel):
    product_id: str
    quantity: int
    unit_price: float | None = None


class OrderCreate(BaseModel):
    customer_id: int | None = None
    city: str = ""
    items: list[OrderItemIn]
    tracking_no: str = ""
    remark: str = ""
    status: str = "paid"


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


@router.get("/api/orders-admin")
def list_orders(
    q: str = "",
    status: str = "",
    user: dict = Depends(require_perm("orders.read")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        text(
            """
            SELECT o.id, o.customer_id, o.status, o.payment_amount, o.discount_amount,
                   o.refund_amount, o.created_at, o.tracking_no, o.remark,
                   (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
            FROM orders o
            WHERE (CAST(:st AS TEXT) IS NULL OR o.status = :st)
              AND (CAST(:q AS TEXT) IS NULL OR o.id ILIKE :q)
            ORDER BY o.created_at DESC
            LIMIT 80
            """
        ),
        {"st": status or None, "q": f"%{q.strip()}%" if q.strip() else None},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.get("/api/orders-admin/{order_id}")
def order_detail(order_id: str, user: dict = Depends(require_perm("orders.read")), db: Session = Depends(get_db)):
    head = db.execute(text("SELECT * FROM orders WHERE id = :id"), {"id": order_id}).mappings().first()
    if not head:
        raise HTTPException(404, "订单不存在")
    items = db.execute(
        text(
            """
            SELECT oi.*, p.name AS product_name
            FROM order_items oi
            JOIN products p ON p.id = oi.product_id
            WHERE oi.order_id = :id
            ORDER BY oi.id
            """
        ),
        {"id": order_id},
    ).mappings().all()
    return {"order": _row(head), "items": [_row(r) for r in items]}


@router.post("/api/orders-admin")
def create_order(body: OrderCreate, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    if body.status not in ORDER_STATUSES:
        raise HTTPException(400, "状态无效")
    if not body.items:
        raise HTTPException(400, "至少一行商品")
    cid = body.customer_id
    if cid:
        exists = db.execute(text("SELECT id FROM customers WHERE id = :id"), {"id": cid}).first()
        if not exists:
            raise HTTPException(400, "买家不存在")
    else:
        row = db.execute(
            text(
                """
                INSERT INTO customers (gender, age, city, register_date)
                VALUES ('unknown', 0, :city, CURRENT_DATE) RETURNING id
                """
            ),
            {"city": body.city.strip() or "未填"},
        ).first()
        cid = row[0]
    lines = []
    total = Decimal("0")
    for it in body.items:
        if it.quantity <= 0:
            raise HTTPException(400, "数量须大于 0")
        p = db.execute(
            text("SELECT id, name, price FROM products WHERE id = :id"),
            {"id": it.product_id},
        ).mappings().first()
        if not p:
            raise HTTPException(400, f"商品不存在 {it.product_id}")
        price = Decimal(str(it.unit_price if it.unit_price is not None else p["price"]))
        pay = (price * it.quantity).quantize(Decimal("0.01"))
        total += pay
        lines.append((p["id"], it.quantity, price, pay))
        if body.status == "paid":
            inv = db.execute(text("SELECT stock FROM inventory WHERE product_id = :id"), {"id": p["id"]}).scalar()
            if inv is not None and inv < it.quantity:
                raise HTTPException(400, f"{p['id']} 库存不足")
    oid = f"O-MAN-{int(datetime.now(timezone.utc).timestamp())}"
    db.execute(
        text(
            """
            INSERT INTO orders (id, customer_id, status, payment_amount, discount_amount, refund_amount,
                                created_at, tracking_no, remark)
            VALUES (:id, :cid, :st, :pay, 0, 0, now(), :track, :remark)
            """
        ),
        {"id": oid, "cid": cid, "st": body.status, "pay": total, "track": body.tracking_no.strip(), "remark": body.remark.strip()},
    )
    for pid, qty, price, pay in lines:
        db.execute(
            text(
                """
                INSERT INTO order_items (order_id, product_id, quantity, unit_price, discount_amount, payment_amount, refund_amount)
                VALUES (:oid, :pid, :qty, :price, 0, :pay, 0)
                """
            ),
            {"oid": oid, "pid": pid, "qty": qty, "price": price, "pay": pay},
        )
        if body.status == "paid":
            db.execute(
                text("UPDATE inventory SET stock = GREATEST(stock - :qty, 0), updated_at = now() WHERE product_id = :id"),
                {"qty": qty, "id": pid},
            )
    write_audit(db, user["id"], "create_order", "order", {"id": oid})
    db.commit()
    return {"id": oid, "payment_amount": float(total)}


@router.patch("/api/orders-admin/{order_id}")
def patch_order(order_id: str, body: OrderPatch, user: dict = Depends(require_perm("orders.read")), db: Session = Depends(get_db)):
    head = db.execute(text("SELECT * FROM orders WHERE id = :id"), {"id": order_id}).mappings().first()
    if not head:
        raise HTTPException(404, "订单不存在")
    status = body.status if body.status is not None else head["status"]
    if status not in ORDER_STATUSES:
        raise HTTPException(400, "状态无效")
    tracking = body.tracking_no if body.tracking_no is not None else head.get("tracking_no") or ""
    remark = body.remark if body.remark is not None else head.get("remark") or ""
    db.execute(
        text("UPDATE orders SET status = :st, tracking_no = :t, remark = :r WHERE id = :id"),
        {"st": status, "t": tracking, "r": remark, "id": order_id},
    )
    write_audit(db, user["id"], "update_order", "order", {"id": order_id, "status": status})
    db.commit()
    return {"ok": True, "id": order_id, "status": status}
