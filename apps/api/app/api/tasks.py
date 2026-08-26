from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

PRIORITIES = {"high", "medium", "low"}
STATUSES = {"todo", "in_progress", "done"}


class TaskIn(BaseModel):
    title: str
    description: str | None = None
    priority: str = "medium"
    due_date: date | None = None
    related_product_id: str | None = None
    assignee_id: int | None = None


class TaskPatch(BaseModel):
    title: str | None = None
    description: str | None = None
    status: str | None = None
    assignee_id: int | None = None
    priority: str | None = None
    due_date: date | None = None


def _priority(raw: str | None, fallback: str = "medium") -> str:
    key = (raw or fallback).strip().lower()
    if key not in PRIORITIES:
        raise HTTPException(400, "优先级须为 high / medium / low")
    return key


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
            ORDER BY
              CASE WHEN t.status = 'done' THEN 1 ELSE 0 END,
              CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
              t.updated_at DESC, t.id DESC
            LIMIT 200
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
    title = (body.title or "").strip()
    if not title:
        raise HTTPException(400, "标题不能空")
    row = db.execute(
        text(
            """
            INSERT INTO tasks (title, description, assignee_id, priority, status, source, due_date, created_by, related_product_id, updated_at)
            VALUES (:title, :description, :assignee_id, :priority, 'todo', 'manual', :due_date, :uid, :pid, now())
            RETURNING id
            """
        ),
        {
            "title": title,
            "description": body.description,
            "assignee_id": body.assignee_id or user["id"],
            "priority": _priority(body.priority),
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
    user: dict = Depends(require_perm("tasks.create")),
    db: Session = Depends(get_db),
):
    row = db.execute(text("SELECT * FROM tasks WHERE id = :id"), {"id": task_id}).mappings().first()
    if not row:
        raise HTTPException(404, "任务不存在")
    next_status = (body.status if body else None) or status or row["status"]
    if next_status not in STATUSES:
        raise HTTPException(400, "非法状态")
    assignee = row["assignee_id"]
    if body and body.assignee_id is not None:
        assignee = body.assignee_id
    priority = row["priority"]
    if body and body.priority:
        priority = _priority(body.priority, row["priority"])
    due = row["due_date"]
    if body and "due_date" in (body.model_fields_set if hasattr(body, "model_fields_set") else []):
        due = body.due_date
    title = row["title"]
    if body and body.title is not None:
        title = body.title.strip()
        if not title:
            raise HTTPException(400, "标题不能空")
    description = row["description"]
    if body and "description" in body.model_fields_set:
        description = body.description
    db.execute(
        text(
            """
            UPDATE tasks SET title = :title, description = :desc, status = :s, assignee_id = :a,
              priority = :p, due_date = :d, updated_at = now()
            WHERE id = :id
            """
        ),
        {
            "title": title,
            "desc": description,
            "s": next_status,
            "a": assignee,
            "p": priority,
            "d": due,
            "id": task_id,
        },
    )
    write_audit(db, user["id"], "update_task", "task", {"id": task_id, "status": next_status})
    db.commit()
    return {"ok": True}


@router.delete("/completed")
def delete_completed(user: dict = Depends(require_perm("tasks.create")), db: Session = Depends(get_db)):
    n = db.execute(text("DELETE FROM tasks WHERE status = 'done'")).rowcount
    write_audit(db, user["id"], "clear_done_tasks", "task", {"deleted": n})
    db.commit()
    return {"ok": True, "deleted": n}


@router.delete("/{task_id}")
def delete_task(task_id: int, user: dict = Depends(require_perm("tasks.create")), db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status FROM tasks WHERE id = :id"), {"id": task_id}).mappings().first()
    if not row:
        raise HTTPException(404, "任务不存在")
    db.execute(text("DELETE FROM tasks WHERE id = :id"), {"id": task_id})
    write_audit(db, user["id"], "delete_task", "task", {"id": task_id, "status": row["status"]})
    db.commit()
    return {"ok": True}
