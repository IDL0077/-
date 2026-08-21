from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit
from app.services.metrics import business_date

router = APIRouter(prefix="/api/competitors", tags=["competitors"])


class CompetitorIn(BaseModel):
    name: str


class OfferIn(BaseModel):
    competitor_id: int
    product_id: str
    offer_name: str
    price: float
    rating: float = 4.5
    selling_point: str = "价格"


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
        elif hasattr(v, "isoformat") and not isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = float(v)
    return d


@router.get("")
def list_competitors(user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT id, name FROM competitors ORDER BY id")).mappings().all()
    return {"items": [dict(r) for r in rows]}


@router.post("")
def create_competitor(body: CompetitorIn, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "名称不能空")
    try:
        row = db.execute(text("INSERT INTO competitors (name) VALUES (:n) RETURNING id"), {"n": name}).first()
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        raise HTTPException(409, "竞品已存在") from exc
    write_audit(db, user["id"], "create_competitor", "competitor", {"id": row[0], "name": name})
    db.commit()
    return {"id": row[0]}


@router.post("/offers")
def create_offer(body: OfferIn, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    prod = db.execute(text("SELECT id FROM products WHERE id = :id"), {"id": body.product_id}).first()
    if not prod:
        raise HTTPException(400, "商品不存在")
    d = business_date(db)
    row = db.execute(
        text(
            """
            INSERT INTO competitor_offers
                (competitor_id, product_id, offer_name, price, rating, selling_point, updated_at)
            VALUES (:cid, :pid, :name, :price, :rating, :sp, :d)
            RETURNING id
            """
        ),
        {
            "cid": body.competitor_id,
            "pid": body.product_id,
            "name": body.offer_name.strip() or body.product_id,
            "price": body.price,
            "rating": body.rating,
            "sp": body.selling_point.strip() or "价格",
            "d": d,
        },
    ).first()
    write_audit(db, user["id"], "create_offer", "competitor_offer", {"id": row[0]})
    db.commit()
    return {"id": row[0]}


@router.delete("/offers/{offer_id}")
def delete_offer(offer_id: int, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    n = db.execute(text("DELETE FROM competitor_offers WHERE id = :id"), {"id": offer_id}).rowcount
    if not n:
        raise HTTPException(404, "对标不存在")
    write_audit(db, user["id"], "delete_offer", "competitor_offer", {"id": offer_id})
    db.commit()
    return {"ok": True}
