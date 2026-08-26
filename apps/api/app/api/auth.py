from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import create_token, get_db, verify_password, hash_password, current_user

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str
    password: str


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    row = db.execute(
        text("SELECT id, email, password_hash, is_active FROM staff_users WHERE email = :e"),
        {"e": body.email},
    ).mappings().first()
    if not row or not row["is_active"] or not verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="邮箱或密码错误")
    token = create_token(row["id"], row["email"])
    return {"token": token}


class PasswordIn(BaseModel):
    old_password: str
    new_password: str


@router.post("/password")
def change_password(body: PasswordIn, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    if len(body.new_password.strip()) < 6:
        raise HTTPException(400, "新密码至少 6 位")
    row = db.execute(
        text("SELECT password_hash FROM staff_users WHERE id = :id"),
        {"id": user["id"]},
    ).first()
    if not row or not verify_password(body.old_password, row[0]):
        raise HTTPException(400, "当前密码不对")
    db.execute(
        text("UPDATE staff_users SET password_hash = :h WHERE id = :id"),
        {"h": hash_password(body.new_password.strip()), "id": user["id"]},
    )
    db.commit()
    return {"ok": True}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "role_name": user["role_name"],
        "permissions": sorted(user["permissions"]),
    }
