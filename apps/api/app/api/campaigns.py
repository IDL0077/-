from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit
from app.services.metrics import campaign_board

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])


class CampaignIn(BaseModel):
    id: str = ""
    name: str
    product_id: str
    daily_budget: float
    status: str = "active"


class CampaignPatch(BaseModel):
    name: str | None = None
    status: str | None = None


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = float(v)
    return d


@router.get("")
def list_campaigns(user: dict = Depends(require_perm("ads.read_summary")), db: Session = Depends(get_db)):
    rows = db.execute(
        text(
            """
            SELECT c.id, c.name, c.product_id, p.name AS product_name, c.daily_budget, c.status, c.created_at
            FROM campaigns c JOIN products p ON p.id = c.product_id
            ORDER BY c.id
            """
        )
    ).mappings().all()
    board = {c["id"]: c for c in campaign_board(db)}
    items = []
    for r in rows:
        item = _row(r)
        extra = board.get(r["id"]) or {}
        item["roas"] = extra.get("roas")
        item["cost"] = extra.get("cost")
        item["gmv"] = extra.get("gmv")
        if "ads.read" not in user["permissions"] or "data.summary_only" in user["permissions"]:
            item.pop("daily_budget", None)
        items.append(item)
    if "ads.read" not in user["permissions"] or "data.summary_only" in user["permissions"]:
        return {"items": [], "note": "当前身份只看广告汇总，不下钻计划。"}
    return {"items": items}


@router.post("")
def create_campaign(body: CampaignIn, user: dict = Depends(require_perm("ads.propose_budget")), db: Session = Depends(get_db)):
    if "data.summary_only" in user["permissions"]:
        raise HTTPException(403, "当前身份不能新建广告计划")
    cid = body.id.strip() or f"C-{int(datetime.now().timestamp())}"
    if not body.name.strip():
        raise HTTPException(400, "计划名称不能空")
    if body.status not in {"active", "paused"}:
        raise HTTPException(400, "状态须为 active 或 paused")
    if body.daily_budget <= 0:
        raise HTTPException(400, "日预算须大于 0")
    prod = db.execute(text("SELECT id FROM products WHERE id = :id"), {"id": body.product_id}).first()
    if not prod:
        raise HTTPException(400, "商品不存在")
    exists = db.execute(text("SELECT 1 FROM campaigns WHERE id = :id"), {"id": cid}).first()
    if exists:
        raise HTTPException(409, "计划编码已存在")
    db.execute(
        text(
            """
            INSERT INTO campaigns (id, name, product_id, daily_budget, status)
            VALUES (:id, :name, :pid, :b, :st)
            """
        ),
        {"id": cid, "name": body.name.strip(), "pid": body.product_id, "b": body.daily_budget, "st": body.status},
    )
    write_audit(db, user["id"], "create_campaign", "campaign", {"id": cid})
    db.commit()
    return {"ok": True, "id": cid}


@router.patch("/{campaign_id}")
def patch_campaign(
    campaign_id: str,
    body: CampaignPatch,
    user: dict = Depends(require_perm("ads.propose_budget")),
    db: Session = Depends(get_db),
):
    if "data.summary_only" in user["permissions"]:
        raise HTTPException(403, "当前身份不能改广告计划")
    row = db.execute(text("SELECT id, name, status FROM campaigns WHERE id = :id"), {"id": campaign_id}).mappings().first()
    if not row:
        raise HTTPException(404, "计划不存在")
    status = body.status if body.status is not None else row["status"]
    if status not in {"active", "paused"}:
        raise HTTPException(400, "状态须为 active 或 paused")
    name = body.name.strip() if body.name else row["name"]
    db.execute(
        text("UPDATE campaigns SET name = :n, status = :st WHERE id = :id"),
        {"n": name, "st": status, "id": campaign_id},
    )
    write_audit(db, user["id"], "update_campaign", "campaign", {"id": campaign_id, "status": status})
    db.commit()
    return {"ok": True, "id": campaign_id, "status": status}
