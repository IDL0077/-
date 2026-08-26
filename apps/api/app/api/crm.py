from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import forbid_summary, get_db, is_summary_only, require_perm
from app.services.audit import write_audit

router = APIRouter(prefix="/api/crm", tags=["crm"])


class LeadIn(BaseModel):
    name: str
    company: str = ""
    contact: str = ""
    stage: str = "new"
    potential: str = "medium"
    channel: str = ""
    city: str = ""
    note: str = ""
    next_follow_at: date | None = None


class FollowIn(BaseModel):
    content: str
    next_at: date | None = None


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, date) and not isinstance(v, datetime):
            d[k] = v.isoformat()
    return d


@router.get("/calendar")
def follow_calendar(user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        return {"items": [], "note": "管理层不下钻客户线索。"}
    rows = db.execute(
        text(
            """
            SELECT id, name, company, stage, next_follow_at, contact
            FROM crm_leads
            WHERE next_follow_at IS NOT NULL
            ORDER BY next_follow_at ASC
            LIMIT 50
            """
        )
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.get("/leads")
def list_leads(stage: str | None = None, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        return {"items": [], "note": "管理层不下钻客户线索。"}
    if stage and stage != "all":
        rows = db.execute(
            text(
                """
                SELECT l.*, u.name AS owner_name
                FROM crm_leads l LEFT JOIN staff_users u ON u.id = l.owner_id
                WHERE l.stage = :st
                ORDER BY l.updated_at DESC
                """
            ),
            {"st": stage},
        ).mappings().all()
    else:
        rows = db.execute(
            text(
                """
                SELECT l.*, u.name AS owner_name
                FROM crm_leads l LEFT JOIN staff_users u ON u.id = l.owner_id
                ORDER BY l.updated_at DESC
                """
            )
        ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.post("/leads")
def create_lead(body: LeadIn, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "改客户线索")
    if body.stage not in {"new", "contacted", "converted", "invalid"}:
        raise HTTPException(400, "阶段无效")
    row = db.execute(
        text(
            """
            INSERT INTO crm_leads (name, company, contact, stage, potential, channel, city, note, owner_id, next_follow_at)
            VALUES (:name, :company, :contact, :stage, :potential, :channel, :city, :note, :oid, :next_follow_at)
            RETURNING id
            """
        ),
        {**body.model_dump(), "oid": user["id"]},
    ).first()
    write_audit(db, user["id"], "create_lead", "crm_lead", {"id": row[0]})
    db.commit()
    return {"id": row[0]}


@router.patch("/leads/{lead_id}")
def update_lead(lead_id: int, body: LeadIn, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "改客户线索")
    if body.stage not in {"new", "contacted", "converted", "invalid"}:
        raise HTTPException(400, "阶段无效")
    row = db.execute(text("SELECT id FROM crm_leads WHERE id = :id"), {"id": lead_id}).first()
    if not row:
        raise HTTPException(404, "线索不存在")
    db.execute(
        text(
            """
            UPDATE crm_leads SET name=:name, company=:company, contact=:contact, stage=:stage,
              potential=:potential, channel=:channel, city=:city, note=:note,
              next_follow_at=:next_follow_at, updated_at=now()
            WHERE id = :id
            """
        ),
        {**body.model_dump(), "id": lead_id},
    )
    write_audit(db, user["id"], "update_lead", "crm_lead", {"id": lead_id})
    db.commit()
    return {"ok": True}


@router.delete("/leads/{lead_id}")
def delete_lead(lead_id: int, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "删除客户线索")
    row = db.execute(text("SELECT id FROM crm_leads WHERE id = :id"), {"id": lead_id}).first()
    if not row:
        raise HTTPException(404, "线索不存在")
    db.execute(text("UPDATE quotes SET lead_id = NULL WHERE lead_id = :id"), {"id": lead_id})
    db.execute(text("DELETE FROM crm_leads WHERE id = :id"), {"id": lead_id})
    write_audit(db, user["id"], "delete_lead", "crm_lead", {"id": lead_id})
    db.commit()
    return {"ok": True}


@router.get("/leads/{lead_id}/followups")
def list_followups(lead_id: int, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        return {"items": [], "note": "管理层不下钻客户线索。"}
    rows = db.execute(
        text(
            """
            SELECT f.*, u.name AS author
            FROM crm_followups f LEFT JOIN staff_users u ON u.id = f.created_by
            WHERE f.lead_id = :id ORDER BY f.id DESC
            """
        ),
        {"id": lead_id},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.post("/leads/{lead_id}/followups")
def add_followup(lead_id: int, body: FollowIn, user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "写跟进")
    if not body.content.strip():
        raise HTTPException(400, "跟进内容不能空")
    db.execute(
        text("INSERT INTO crm_followups (lead_id, content, created_by, next_at) VALUES (:id, :c, :uid, :n)"),
        {"id": lead_id, "c": body.content.strip(), "uid": user["id"], "n": body.next_at},
    )
    if body.next_at:
        db.execute(
            text("UPDATE crm_leads SET next_follow_at=:n, updated_at=now() WHERE id=:id"),
            {"n": body.next_at, "id": lead_id},
        )
    else:
        db.execute(text("UPDATE crm_leads SET updated_at=now() WHERE id=:id"), {"id": lead_id})
    db.commit()
    return {"ok": True}
