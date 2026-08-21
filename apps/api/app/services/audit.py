from __future__ import annotations

import json
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session


def write_audit(db: Session, user_id: int | None, action: str, resource: str, detail: dict[str, Any] | None = None) -> None:
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, :action, :resource, CAST(:detail AS jsonb))
            """
        ),
        {
            "uid": user_id,
            "action": action,
            "resource": resource,
            "detail": json.dumps(detail or {}, ensure_ascii=False, default=str),
        },
    )
