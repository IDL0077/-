from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm

router = APIRouter(prefix="/api/traces", tags=["traces"])


@router.get("")
def list_runs(user: dict = Depends(require_perm("traces.read")), db: Session = Depends(get_db)):
    all_runs = "traces.read_all" in user["permissions"]
    rows = db.execute(
        text(
            """
            SELECT r.id, r.query, r.status, r.latency_ms, r.token_in, r.token_out, r.created_at,
                   u.name AS user_name,
                   r.langsmith_url, r.trace_backend
            FROM agent_runs r
            JOIN staff_users u ON u.id = r.user_id
            WHERE (:all = TRUE OR r.user_id = :uid)
            ORDER BY r.created_at DESC
            LIMIT 50
            """
        ),
        {"all": all_runs, "uid": user["id"]},
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


@router.get("/{run_id}")
def get_run(run_id: str, user: dict = Depends(require_perm("traces.read")), db: Session = Depends(get_db)):
    run = db.execute(
        text("SELECT * FROM agent_runs WHERE id = :id"),
        {"id": run_id},
    ).mappings().first()
    if not run:
        raise HTTPException(404, "不存在")
    if run["user_id"] != user["id"] and "traces.read_all" not in user["permissions"]:
        raise HTTPException(403, "不能查看他人 Trace")
    spans = db.execute(
        text(
            """
            SELECT id, name, span_type, input_json, output_json, duration_ms, created_at
            FROM agent_spans WHERE run_id = :id ORDER BY id
            """
        ),
        {"id": run_id},
    ).mappings().all()
    return {"run": dict(run), "spans": [dict(s) for s in spans]}
