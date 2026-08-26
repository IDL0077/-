from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm

router = APIRouter(tags=["sops"])


class SopIn(BaseModel):
    title: str
    stage: str = "ops"
    steps: str = ""
    script: str = ""
    notes: str = ""


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
    return d


@router.get("/api/sops")
def list_sops(q: str = "", user: dict = Depends(require_perm("knowledge.read")), db: Session = Depends(get_db)):
    like = f"%{q.strip()}%" if q.strip() else None
    rows = db.execute(
        text(
            """
            SELECT * FROM sops
            WHERE CAST(:q AS TEXT) IS NULL
               OR title ILIKE :q OR stage ILIKE :q OR steps ILIKE :q OR script ILIKE :q OR notes ILIKE :q
            ORDER BY id DESC
            """
        ),
        {"q": like},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.post("/api/sops")
def create_sop(body: SopIn, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    if not body.title.strip():
        raise HTTPException(400, "标题不能空")
    row = db.execute(
        text(
            """
            INSERT INTO sops (title, stage, steps, script, notes)
            VALUES (:title, :stage, :steps, :script, :notes)
            RETURNING id
            """
        ),
        body.model_dump(),
    ).first()
    db.commit()
    return {"id": row[0]}


@router.patch("/api/sops/{sop_id}")
def update_sop(sop_id: int, body: SopIn, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    if not body.title.strip():
        raise HTTPException(400, "标题不能空")
    row = db.execute(text("SELECT id FROM sops WHERE id = :id"), {"id": sop_id}).first()
    if not row:
        raise HTTPException(404, "SOP 不存在")
    db.execute(
        text(
            """
            UPDATE sops SET title = :title, stage = :stage, steps = :steps, script = :script, notes = :notes,
              version = version + 1, updated_at = now()
            WHERE id = :id
            """
        ),
        {**body.model_dump(), "id": sop_id},
    )
    db.commit()
    return {"ok": True}


@router.delete("/api/sops/{sop_id}")
def delete_sop(sop_id: int, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id FROM sops WHERE id = :id"), {"id": sop_id}).first()
    if not row:
        raise HTTPException(404, "SOP 不存在")
    db.execute(text("DELETE FROM sops WHERE id = :id"), {"id": sop_id})
    db.commit()
    return {"ok": True}
