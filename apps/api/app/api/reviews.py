from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


class ReplyIn(BaseModel):
    reply: str


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
    return d


@router.get("")
def list_reviews(
    q: str = "",
    rating: int | None = None,
    product_id: str = "",
    user: dict = Depends(require_perm("reviews.read")),
    db: Session = Depends(get_db),
):
    like = f"%{q.strip()}%" if q.strip() else None
    summary_only = "data.summary_only" in user["permissions"]
    rows = db.execute(
        text(
            """
            SELECT r.id, r.product_id, p.name AS product_name, r.rating, r.content,
                   r.reply, r.replied_at, r.created_at,
                   CASE WHEN :hide THEN NULL ELSE r.customer_id END AS customer_id
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            WHERE (CAST(:pid AS TEXT) IS NULL OR r.product_id = :pid)
              AND (CAST(:rating AS INT) IS NULL OR r.rating = :rating)
              AND (CAST(:q AS TEXT) IS NULL OR r.content ILIKE :q OR p.name ILIKE :q)
            ORDER BY r.created_at DESC
            LIMIT 80
            """
        ),
        {"pid": product_id or None, "rating": rating, "q": like, "hide": summary_only},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.patch("/{review_id}")
def reply_review(
    review_id: int,
    body: ReplyIn,
    user: dict = Depends(require_perm("reviews.read")),
    db: Session = Depends(get_db),
):
    if "data.summary_only" in user["permissions"]:
        raise HTTPException(403, "管理层不能回复评价")
    if not body.reply.strip():
        raise HTTPException(400, "回复不能空")
    row = db.execute(text("SELECT id FROM reviews WHERE id = :id"), {"id": review_id}).first()
    if not row:
        raise HTTPException(404, "评价不存在")
    db.execute(
        text(
            """
            UPDATE reviews SET reply = :r, replied_at = now(), replied_by = :uid
            WHERE id = :id
            """
        ),
        {"r": body.reply.strip(), "uid": user["id"], "id": review_id},
    )
    write_audit(db, user["id"], "reply_review", "review", {"id": review_id})
    db.commit()
    return {"ok": True}
