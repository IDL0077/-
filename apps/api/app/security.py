from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.db import SessionLocal

bearer = HTTPBearer(auto_error=False)


def hash_password(raw: str) -> str:
    return bcrypt.hashpw(raw.encode(), bcrypt.gensalt()).decode()


def verify_password(raw: str, hashed: str) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(raw.encode(), hashed.encode())
    except ValueError:
        return False


def create_token(user_id: int, email: str) -> str:
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=settings.jwt_expire_hours),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def load_user(db: Session, user_id: int) -> dict:
    row = db.execute(
        text(
            """
            SELECT u.id, u.email, u.name, u.is_active, r.code AS role, r.name AS role_name
            FROM staff_users u
            JOIN roles r ON r.id = u.role_id
            WHERE u.id = :id
            """
        ),
        {"id": user_id},
    ).mappings().first()
    if not row or not row["is_active"]:
        raise HTTPException(status_code=401, detail="用户无效")
    perms = db.execute(
        text(
            """
            SELECT p.code
            FROM role_permissions rp
            JOIN permissions p ON p.id = rp.permission_id
            JOIN staff_users u ON u.role_id = rp.role_id
            WHERE u.id = :id
            """
        ),
        {"id": user_id},
    ).scalars().all()
    return {**dict(row), "permissions": set(perms)}


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> dict:
    if not creds:
        raise HTTPException(status_code=401, detail="未登录")
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=["HS256"])
        user_id = int(payload["sub"])
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=401, detail="登录已过期") from exc
    return load_user(db, user_id)


def require_perm(code: str):
    def _inner(user: dict = Depends(current_user)) -> dict:
        if code not in user["permissions"]:
            raise HTTPException(status_code=403, detail=f"缺少权限 {code}")
        return user

    return _inner


def is_summary_only(user: dict) -> bool:
    return "data.summary_only" in user.get("permissions", ())


def forbid_summary(user: dict, action: str = "改写业务数据") -> None:
    if is_summary_only(user):
        raise HTTPException(status_code=403, detail=f"当前身份只能看汇总，不能{action}")
