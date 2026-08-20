from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class TaskIn(BaseModel):
    title: str
    description: str | None = None
    priority: str = "medium"
    due_date: date | None = None
    related_product_id: str | None = None
    assignee_id: int | None = None


@router.get("")
def list_tasks(user: dict = Depends(require_perm("tasks.read")), db: Session = Depends(get_db)):
    rows = db.execute(
        text(
            """
            SELECT t.id, t.title, t.description, t.priority, t.status, t.source, t.due_date,
                   t.related_product_id, t.created_at, u.name AS assignee_name
            FROM tasks t
            LEFT JOIN staff_users u ON u.id = t.assignee_id
            ORDER BY t.created_at DESC
            LIMIT 100
            """
        )
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


@router.post("")
def create_task(
    body: TaskIn,
    user: dict = Depends(require_perm("tasks.create")),
    db: Session = Depends(get_db),
):
    row = db.execute(
        text(
            """
            INSERT INTO tasks (title, description, assignee_id, priority, status, source, due_date, created_by, related_product_id, updated_at)
            VALUES (:title, :description, :assignee_id, :priority, 'todo', 'manual', :due_date, :uid, :pid, now())
            RETURNING id
            """
        ),
        {
            "title": body.title,
            "description": body.description,
            "assignee_id": body.assignee_id or user["id"],
            "priority": body.priority,
            "due_date": body.due_date,
            "uid": user["id"],
            "pid": body.related_product_id,
        },
    ).first()
    db.commit()
    return {"id": row[0]}


@router.patch("/{task_id}")
def update_task(
    task_id: int,
    status: str,
    user: dict = Depends(require_perm("tasks.read")),
    db: Session = Depends(get_db),
):
    if status not in {"todo", "in_progress", "done"}:
        raise HTTPException(400, "非法状态")
    db.execute(
        text("UPDATE tasks SET status = :s, updated_at = now() WHERE id = :id"),
        {"s": status, "id": task_id},
    )
    db.commit()
    return {"ok": True}
