from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class TaskIn(BaseModel):
    title: str
    description: str | None = None
    priority: str = "medium"
    due_date: date | None = None
    related_product_id: str | None = None
    assignee_id: int | None = None


class TaskPatch(BaseModel):
    status: str | None = None
    assignee_id: int | None = None
    priority: str | None = None
    due_date: date | None = None


@router.get("/staff")
def list_staff(user: dict = Depends(require_perm("tasks.read")), db: Session = Depends(get_db)):
    rows = db.execute(
        text(
            """
            SELECT u.id, u.name, r.name AS role_name
            FROM staff_users u JOIN roles r ON r.id = u.role_id
            WHERE u.is_active = TRUE
            ORDER BY u.id
            """
        )
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


@router.get("")
def list_tasks(user: dict = Depends(require_perm("tasks.read")), db: Session = Depends(get_db)):
    rows = db.execute(
        text(
            """
            SELECT t.id, t.title, t.description, t.priority, t.status, t.source, t.due_date,
                   t.related_product_id, t.created_at, t.assignee_id, u.name AS assignee_name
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
    write_audit(db, user["id"], "create_task", "task", {"id": row[0]})
    db.commit()
    return {"id": row[0]}


@router.patch("/{task_id}")
def update_task(
    task_id: int,
    body: TaskPatch | None = None,
    status: str | None = None,
    user: dict = Depends(require_perm("tasks.read")),
    db: Session = Depends(get_db),
):
    row = db.execute(text("SELECT * FROM tasks WHERE id = :id"), {"id": task_id}).mappings().first()
    if not row:
        raise HTTPException(404, "任务不存在")
    next_status = (body.status if body else None) or status or row["status"]
    if next_status not in {"todo", "in_progress", "done"}:
        raise HTTPException(400, "非法状态")
    assignee = row["assignee_id"]
    if body and body.assignee_id is not None:
        assignee = body.assignee_id
    priority = row["priority"]
    if body and body.priority:
        priority = body.priority
    due = row["due_date"]
    if body and "due_date" in (body.model_fields_set if hasattr(body, "model_fields_set") else []):
        due = body.due_date
    db.execute(
        text(
            """
            UPDATE tasks SET status = :s, assignee_id = :a, priority = :p, due_date = :d, updated_at = now()
            WHERE id = :id
            """
        ),
        {"s": next_status, "a": assignee, "p": priority, "d": due, "id": task_id},
    )
    write_audit(db, user["id"], "update_task", "task", {"id": task_id, "status": next_status})
    db.commit()
    return {"ok": True}
