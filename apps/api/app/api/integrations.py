from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import settings
from app.integrations.platforms import (
    PLATFORMS,
    catalog,
    complete_authorize,
    disconnect,
    list_connections,
    recent_logs,
    start_authorize,
    sync_now,
    upsert_connection,
)
from app.security import get_db
from app.api.settings import require_admin
from app.services.audit import write_audit

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


class SaveIn(BaseModel):
    shop_name: str = ""
    app_key: str
    app_secret: str = ""


class AuthCodeIn(BaseModel):
    code: str
    state: str


@router.get("")
def overview(user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    return {
        "platforms": list_connections(db),
        "catalog": catalog(),
        "logs": recent_logs(db),
        "policy": "只接商家授权的官方开放接口，禁止爬虫。",
        "can_edit": user["role"] == "ops_manager",
        "mcp": {
            "manifest": "/api/mcp/manifest",
            "call": "/api/mcp/call",
            "stdio": "python -m app.mcp",
            "public_url": settings.mcp_public_url,
        },
        "langsmith": {
            "enabled": bool(settings.langsmith_api_key) and settings.langsmith_tracing,
            "project": settings.langsmith_project,
            "configured": bool(settings.langsmith_api_key),
        },
    }


@router.put("/{platform}")
def save_platform(
    platform: str,
    body: SaveIn,
    user: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可改平台连接")
    if platform not in PLATFORMS:
        raise HTTPException(404, "不支持该平台")
    if not body.app_key.strip():
        raise HTTPException(400, "App Key 不能空")
    try:
        item = upsert_connection(
            db,
            platform,
            shop_name=body.shop_name,
            app_key=body.app_key,
            app_secret=body.app_secret or None,
            user_id=user["id"],
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    write_audit(db, user["id"], "save_platform", "integration", {"platform": platform, "shop": body.shop_name})
    db.commit()
    return item


@router.post("/{platform}/authorize")
def authorize(
    platform: str,
    user: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可发起授权")
    redirect = f"{settings.web_public_url.rstrip('/')}/integrations?platform={platform}"
    try:
        return start_authorize(db, platform, redirect)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/{platform}/callback")
def callback(
    platform: str,
    body: AuthCodeIn,
    user: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可完成授权")
    try:
        item = complete_authorize(db, platform, body.code, body.state)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    write_audit(db, user["id"], "platform_auth", "integration", {"platform": platform})
    db.commit()
    return item


@router.post("/{platform}/sync")
def sync(platform: str, user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可同步")
    try:
        return sync_now(db, platform, user["id"])
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.delete("/{platform}")
def drop(platform: str, user: dict = Depends(require_admin), db: Session = Depends(get_db)):
    if user["role"] != "ops_manager":
        raise HTTPException(403, "仅主管可断开")
    if platform not in PLATFORMS:
        raise HTTPException(404, "不支持该平台")
    item = disconnect(db, platform)
    write_audit(db, user["id"], "disconnect_platform", "integration", {"platform": platform})
    db.commit()
    return item
