from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session
import json

from app.security import hash_password, current_user, get_db

router = APIRouter(prefix="/api/settings", tags=["settings"])

ADMIN_ROLES = {"ops_manager", "executive"}


def require_admin(user: dict = Depends(current_user)) -> dict:
    if user["role"] not in ADMIN_ROLES:
        raise HTTPException(403, "仅主管与管理层可访问")
    return user


class StaffCreate(BaseModel):
    email: str
    name: str
    password: str
    role: str = "operator"


class PasswordIn(BaseModel):
    password: str


class MatrixIn(BaseModel):
    codes: list[str]


class StaffPatch(BaseModel):
    is_active: bool | None = None
    role: str | None = None


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else v


@router.get("")
def get_settings(user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    staff = db.execute(
        text(
            """
            SELECT u.id, u.email, u.name, u.is_active, u.created_at,
                   r.code AS role, r.name AS role_name
            FROM staff_users u
            JOIN roles r ON r.id = u.role_id
            ORDER BY u.id
            """
        )
    ).mappings().all()
    roles = db.execute(text("SELECT id, code, name FROM roles ORDER BY id")).mappings().all()
    perms = db.execute(text("SELECT id, code, name FROM permissions ORDER BY id")).mappings().all()
    links = db.execute(
        text(
            """
            SELECT r.code AS role, p.code AS perm
            FROM role_permissions rp
            JOIN roles r ON r.id = rp.role_id
            JOIN permissions p ON p.id = rp.permission_id
            """
        )
    ).mappings().all()
    matrix: dict[str, list[str]] = {r["code"]: [] for r in roles}
    for row in links:
        matrix[row["role"]].append(row["perm"])
    users = []
    for row in staff:
        item = dict(row)
        item["created_at"] = _iso(item.get("created_at"))
        users.append(item)
    return {
        "me": {"id": user["id"], "role": user["role"], "can_edit": user["role"] == "ops_manager"},
        "users": users,
        "roles": [dict(r) for r in roles],
        "permissions": [dict(p) for p in perms],
        "matrix": {k: sorted(v) for k, v in matrix.items()},
    }


@router.patch("/users/{user_id}")
def patch_staff(
    user_id: int,
    body: StaffPatch,
    user: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "管理层只读，改账号请让主管操作")
    if body.is_active is None and not body.role:
        raise HTTPException(400, "没有要改的字段")
    if user_id == user["id"] and body.is_active is False:
        raise HTTPException(400, "不能停用自己")
    if user_id == user["id"] and body.role and body.role != user["role"]:
        raise HTTPException(400, "不能改自己的角色")

    row = db.execute(
        text(
            """
            SELECT u.id, u.is_active, r.code AS role
            FROM staff_users u JOIN roles r ON r.id = u.role_id
            WHERE u.id = :id
            """
        ),
        {"id": user_id},
    ).mappings().first()
    if not row:
        raise HTTPException(404, "账号不存在")

    if body.is_active is False and row["role"] == "ops_manager":
        others = db.execute(
            text(
                """
                SELECT COUNT(*) FROM staff_users u
                JOIN roles r ON r.id = u.role_id
                WHERE r.code = 'ops_manager' AND u.is_active = TRUE AND u.id <> :id
                """
            ),
            {"id": user_id},
        ).scalar()
        if not others:
            raise HTTPException(400, "至少保留一名在职主管")

    role_id = None
    if body.role:
        role_id = db.execute(text("SELECT id FROM roles WHERE code = :c"), {"c": body.role}).scalar()
        if not role_id:
            raise HTTPException(400, "角色不存在")

    db.execute(
        text(
            """
            UPDATE staff_users
            SET is_active = COALESCE(:active, is_active),
                role_id = COALESCE(:rid, role_id)
            WHERE id = :id
            """
        ),
        {
            "active": body.is_active,
            "rid": role_id,
            "id": user_id,
        },
    )
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'update_staff', 'staff_user', CAST(:detail AS jsonb))
            """
        ),
        {
            "uid": user["id"],
            "detail": json.dumps(
                {
                    "target_id": user_id,
                    "is_active": body.is_active,
                    "role": body.role,
                    "from_role": row["role"],
                },
                ensure_ascii=False,
            ),
        },
    )
    db.commit()
    return {"ok": True}


@router.post("/users")
def create_staff(body: StaffCreate, user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可建账号")
    email = body.email.strip().lower()
    if not email or not body.name.strip() or len(body.password) < 6:
        raise HTTPException(400, "邮箱、姓名必填，密码至少 6 位")
    role_id = db.execute(text("SELECT id FROM roles WHERE code = :c"), {"c": body.role}).scalar()
    if not role_id:
        raise HTTPException(400, "角色不存在")
    exists = db.execute(text("SELECT 1 FROM staff_users WHERE email = :e"), {"e": email}).first()
    if exists:
        raise HTTPException(409, "邮箱已存在")
    row = db.execute(
        text(
            """
            INSERT INTO staff_users (email, name, password_hash, role_id)
            VALUES (:e, :n, :p, :rid) RETURNING id
            """
        ),
        {"e": email, "n": body.name.strip(), "p": hash_password(body.password), "rid": role_id},
    ).first()
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'create_staff', 'staff_user', CAST(:d AS jsonb))
            """
        ),
        {"uid": user["id"], "d": json.dumps({"id": row[0], "email": email, "role": body.role})},
    )
    db.commit()
    return {"id": row[0]}


@router.patch("/users/{user_id}/password")
def reset_password(user_id: int, body: PasswordIn, user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可重置密码")
    if len(body.password) < 6:
        raise HTTPException(400, "密码至少 6 位")
    n = db.execute(
        text("UPDATE staff_users SET password_hash = :p WHERE id = :id"),
        {"p": hash_password(body.password), "id": user_id},
    ).rowcount
    if not n:
        raise HTTPException(404, "账号不存在")
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'reset_password', 'staff_user', CAST(:d AS jsonb))
            """
        ),
        {"uid": user["id"], "d": json.dumps({"target_id": user_id})},
    )
    db.commit()
    return {"ok": True}


@router.put("/roles/{role_code}/permissions")
def set_role_perms(role_code: str, body: MatrixIn, user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可改权限矩阵")
    role_id = db.execute(text("SELECT id FROM roles WHERE code = :c"), {"c": role_code}).scalar()
    if not role_id:
        raise HTTPException(404, "角色不存在")
    codes = set(body.codes)
    if "dashboard.view" not in codes:
        codes.add("dashboard.view")
    if role_code == "ops_manager":
        codes.add("approvals.decide")
    valid = set(db.execute(text("SELECT code FROM permissions")).scalars().all())
    unknown = codes - valid
    if unknown:
        raise HTTPException(400, "未知权限：" + ",".join(sorted(unknown)))
    db.execute(text("DELETE FROM role_permissions WHERE role_id = :id"), {"id": role_id})
    for code in codes:
        db.execute(
            text(
                """
                INSERT INTO role_permissions (role_id, permission_id)
                SELECT :rid, id FROM permissions WHERE code = :c
                """
            ),
            {"rid": role_id, "c": code},
        )
    db.execute(
        text(
            """
            INSERT INTO audit_logs (user_id, action, resource, detail_json)
            VALUES (:uid, 'update_matrix', 'role_permissions', CAST(:d AS jsonb))
            """
        ),
        {"uid": user["id"], "d": json.dumps({"role": role_code, "codes": sorted(codes)})},
    )
    db.commit()
    return {"ok": True, "codes": sorted(codes)}
