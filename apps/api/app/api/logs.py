from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm

router = APIRouter(prefix="/api/logs", tags=["logs"])


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else v


@router.get("")
def list_logs(
    action: str = "",
    resource: str = "",
    q: str = "",
    user: dict = Depends(require_perm("traces.read")),
    db: Session = Depends(get_db),
):
    all_logs = "traces.read_all" in user["permissions"]
    like = f"%{q.strip()}%" if q.strip() else ""
    rows = db.execute(
        text(
            """
            SELECT l.id, l.action, l.resource, l.detail_json, l.created_at,
                   u.name AS user_name, u.email AS user_email
            FROM audit_logs l
            LEFT JOIN staff_users u ON u.id = l.user_id
            WHERE (:all = TRUE OR l.user_id = :uid)
              AND (:action = '' OR l.action = :action)
              AND (:resource = '' OR l.resource = :resource)
              AND (
                :q = ''
                OR l.action ILIKE :like
                OR l.resource ILIKE :like
                OR COALESCE(u.name, '') ILIKE :like
                OR CAST(l.detail_json AS text) ILIKE :like
              )
            ORDER BY l.created_at DESC
            LIMIT 200
            """
        ),
        {
            "all": all_logs,
            "uid": user["id"],
            "action": action,
            "resource": resource,
            "q": q.strip(),
            "like": like or "%",
        },
    ).mappings().all()
    actions = db.execute(text("SELECT DISTINCT action FROM audit_logs ORDER BY 1")).scalars().all()
    resources = db.execute(text("SELECT DISTINCT resource FROM audit_logs ORDER BY 1")).scalars().all()
    items = []
    for r in rows:
        item = dict(r)
        item["created_at"] = _iso(item.get("created_at"))
        items.append(item)
    return {
        "items": items,
        "actions": list(actions),
        "resources": list(resources),
        "scope": "all" if all_logs else "mine",
    }
