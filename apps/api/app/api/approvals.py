from datetime import datetime, timezone
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import current_user, get_db, require_perm

router = APIRouter(prefix="/api/approvals", tags=["approvals"])


class DecisionIn(BaseModel):
    note: str | None = None


def _apply_budget(db: Session, payload: dict) -> None:
    db.execute(
        text("UPDATE campaigns SET daily_budget = :b WHERE id = :id"),
        {"b": payload["new_budget"], "id": payload["campaign_id"]},
    )


@router.get("")
def list_approvals(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    if not (user["permissions"] & {"approvals.submit", "approvals.decide"}):
        raise HTTPException(403, "缺少审批权限")
    # pitchers can list; managers have decide which includes submit in matrix... 
    # ads_specialist has submit; manager has decide.
    can_all = "approvals.decide" in user["permissions"]
    rows = db.execute(
        text(
            """
            SELECT a.id, a.action_type, a.payload_json, a.status, a.created_at, a.reviewed_at,
                   a.decision_note, a.agent_run_id, u.name AS requester_name
            FROM approvals a
            JOIN staff_users u ON u.id = a.requester_id
            WHERE (:all = TRUE OR a.requester_id = :uid)
            ORDER BY a.created_at DESC
            LIMIT 100
            """
        ),
        {"all": can_all, "uid": user["id"]},
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


@router.post("/{approval_id}/approve")
def approve(
    approval_id: int,
    body: DecisionIn,
    user: dict = Depends(require_perm("approvals.decide")),
    db: Session = Depends(get_db),
):
    row = db.execute(
        text("SELECT * FROM approvals WHERE id = :id FOR UPDATE"),
        {"id": approval_id},
    ).mappings().first()
    if not row:
        raise HTTPException(404, "审批单不存在")
    if row["status"] != "pending":
        raise HTTPException(400, "已处理")
    payload = row["payload_json"]
    if row["action_type"] == "campaign_budget":
        _apply_budget(db, payload)
    db.execute(
        text(
            """
            UPDATE approvals
            SET status = 'approved', reviewer_id = :uid, reviewed_at = :ts, decision_note = :note
            WHERE id = :id
            """
        ),
        {"uid": user["id"], "ts": datetime.now(timezone.utc), "note": body.note, "id": approval_id},
    )
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'approve', 'approval', CAST(:detail AS jsonb))
            """
        ),
        {"uid": user["id"], "detail": json.dumps({"approval_id": approval_id, "payload": payload})},
    )
    db.commit()
    return {"ok": True, "executed": row["action_type"]}


@router.post("/{approval_id}/reject")
def reject(
    approval_id: int,
    body: DecisionIn,
    user: dict = Depends(require_perm("approvals.decide")),
    db: Session = Depends(get_db),
):
    n = db.execute(
        text(
            """
            UPDATE approvals
            SET status = 'rejected', reviewer_id = :uid, reviewed_at = :ts, decision_note = :note
            WHERE id = :id AND status = 'pending'
            """
        ),
        {
            "uid": user["id"],
            "ts": datetime.now(timezone.utc),
            "note": body.note,
            "id": approval_id,
        },
    ).rowcount
    if not n:
        raise HTTPException(400, "无法驳回")
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'reject', 'approval', CAST(:detail AS jsonb))
            """
        ),
        {"uid": user["id"], "detail": json.dumps({"approval_id": approval_id})},
    )
    db.commit()
    return {"ok": True}
