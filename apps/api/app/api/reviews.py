from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import forbid_summary, get_db, require_perm
from app.services.audit import write_audit
from app.services.review_nlp import top_keywords

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


class ReplyIn(BaseModel):
    reply: str


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
    return d


@router.get("/stats")
def review_stats(user: dict = Depends(require_perm("reviews.read")), db: Session = Depends(get_db)):
    rows = db.execute(
        text(
            """
            SELECT r.product_id, p.name AS product_name, r.rating, r.content
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            """
        )
    ).mappings().all()
    stars = {n: 0 for n in range(1, 6)}
    by_product: dict[str, dict] = {}
    all_texts: list[str] = []
    for r in rows:
        rating = int(r["rating"] or 0)
        if rating in stars:
            stars[rating] += 1
        pid = r["product_id"]
        bucket = by_product.setdefault(
            pid,
            {"product_id": pid, "product_name": r["product_name"], "count": 0, "sum": 0, "stars": {n: 0 for n in range(1, 6)}, "texts": []},
        )
        bucket["count"] += 1
        bucket["sum"] += rating
        if rating in bucket["stars"]:
            bucket["stars"][rating] += 1
        if r["content"]:
            bucket["texts"].append(r["content"])
            all_texts.append(r["content"])
    products = []
    for item in by_product.values():
        avg = round(item["sum"] / item["count"], 2) if item["count"] else 0
        products.append(
            {
                "product_id": item["product_id"],
                "product_name": item["product_name"],
                "count": item["count"],
                "avg": avg,
                "stars": [{"label": f"{n}星", "value": item["stars"][n]} for n in range(1, 6)],
                "keywords": top_keywords(item["texts"], 6),
            }
        )
    ranked = sorted(products, key=lambda x: (x["avg"], x["count"]), reverse=True)
    return {
        "total": len(rows),
        "stars": [{"label": f"{n}星", "value": stars[n]} for n in range(1, 6)],
        "keywords": top_keywords(all_texts, 10),
        "high": [p for p in ranked if p["count"] >= 1][:8],
        "low": list(reversed([p for p in ranked if p["count"] >= 1][-8:])),
        "products": ranked,
    }


@router.get("")
def list_reviews(
    q: str = "",
    rating: int | None = None,
    product_id: str = "",
    user: dict = Depends(require_perm("reviews.read")),
    db: Session = Depends(get_db),
):
    like = f"%{q.strip()}%" if q.strip() else None
    if "data.summary_only" in user["permissions"]:
        return {"items": [], "note": "管理层只看评价汇总，不下钻评论文本。"}
    rows = db.execute(
        text(
            """
            SELECT r.id, r.product_id, p.name AS product_name, r.rating, r.content,
                   r.reply, r.replied_at, r.created_at, r.customer_id
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            WHERE (CAST(:pid AS TEXT) IS NULL OR r.product_id = :pid)
              AND (CAST(:rating AS INT) IS NULL OR r.rating = :rating)
              AND (CAST(:q AS TEXT) IS NULL OR r.content ILIKE :q OR p.name ILIKE :q)
            ORDER BY r.created_at DESC
            LIMIT 80
            """
        ),
        {"pid": product_id or None, "rating": rating, "q": like},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.patch("/{review_id}")
def reply_review(
    review_id: int,
    body: ReplyIn,
    user: dict = Depends(require_perm("reviews.read")),
    db: Session = Depends(get_db),
):
    forbid_summary(user, "回复评价")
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
