"""Official-platform connectors. No scraping — merchant OAuth / App Key only."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

from sqlalchemy import text
from sqlalchemy.orm import Session

PLATFORMS: dict[str, dict[str, Any]] = {
    "taobao": {
        "id": "taobao",
        "name": "淘宝开放平台",
        "vendor": "阿里巴巴",
        "docs_url": "https://open.taobao.com",
        "authorize_url": "https://oauth.taobao.com/authorize",
        "token_url": "https://oauth.taobao.com/token",
        "scopes": ["订单", "商品", "评价"],
        "tables": ["orders", "order_items", "products", "reviews"],
        "hint": "用淘宝开放平台应用的 App Key / Secret，商家授权后拉订单与商品。",
    },
    "jd": {
        "id": "jd",
        "name": "京东宙斯",
        "vendor": "京东",
        "docs_url": "https://open.jd.com",
        "authorize_url": "https://open-oauth.jd.com/oauth2/to_login",
        "token_url": "https://open-oauth.jd.com/oauth2/access_token",
        "scopes": ["订单", "商品", "库存"],
        "tables": ["orders", "order_items", "products", "inventory"],
        "hint": "京东宙斯应用授权，不使用页面抓取。",
    },
    "douyin": {
        "id": "douyin",
        "name": "抖店开放平台",
        "vendor": "字节跳动",
        "docs_url": "https://op.jinritemai.com",
        "authorize_url": "https://fuwu.jinritemai.com/authorize",
        "token_url": "https://openapi-fxg.jinritemai.com/token/create",
        "scopes": ["订单", "商品", "评价", "千川广告"],
        "tables": ["orders", "products", "reviews", "campaigns", "campaign_daily_stats"],
        "hint": "抖店服务市场授权；广告走巨量千川开放接口，不爬直播间。",
    },
    "pdd": {
        "id": "pdd",
        "name": "拼多多开放平台",
        "vendor": "拼多多",
        "docs_url": "https://open.pinduoduo.com",
        "authorize_url": "https://mms.pinduoduo.com/open.html",
        "token_url": "https://open-api.pinduoduo.com/oauth/token",
        "scopes": ["订单", "商品"],
        "tables": ["orders", "order_items", "products"],
        "hint": "拼多多开放平台商家授权。",
    },
}


def catalog() -> list[dict[str, Any]]:
    return [{k: v for k, v in p.items() if k != "token_url"} | {"token_url_set": True} for p in PLATFORMS.values()]


def _public_row(row: dict | None, platform: str) -> dict[str, Any]:
    meta = PLATFORMS[platform]
    creds = row.get("credentials_json") if row else {}
    if isinstance(creds, str):
        creds = json.loads(creds or "{}")
    creds = creds or {}
    secret_set = bool(creds.get("app_secret") or creds.get("access_token"))
    status = (row or {}).get("status") or "disconnected"
    item = {
        **{k: meta[k] for k in ("id", "name", "vendor", "docs_url", "scopes", "tables", "hint")},
        "shop_name": (row or {}).get("shop_name") or "",
        "status": status,
        "app_key": (row or {}).get("app_key") or "",
        "secret_set": secret_set,
        "token_set": bool(creds.get("access_token")),
        "last_sync_at": _iso((row or {}).get("last_sync_at")),
        "last_error": (row or {}).get("last_error") or "",
        "updated_at": _iso((row or {}).get("updated_at")),
    }
    return item


def _iso(v) -> str | None:
    return v.isoformat() if hasattr(v, "isoformat") else None


def list_connections(db: Session) -> list[dict[str, Any]]:
    rows = {
        r["platform"]: dict(r)
        for r in db.execute(text("SELECT * FROM platform_connections")).mappings().all()
    }
    return [_public_row(rows.get(pid), pid) for pid in PLATFORMS]


def upsert_connection(
    db: Session,
    platform: str,
    *,
    shop_name: str,
    app_key: str,
    app_secret: str | None,
    user_id: int,
) -> dict[str, Any]:
    if platform not in PLATFORMS:
        raise ValueError("不支持该平台")
    existing = db.execute(
        text("SELECT credentials_json FROM platform_connections WHERE platform = :p"),
        {"p": platform},
    ).mappings().first()
    creds = {}
    if existing:
        raw = existing["credentials_json"]
        creds = json.loads(raw) if isinstance(raw, str) else dict(raw or {})
    if app_secret:
        creds["app_secret"] = app_secret.strip()
    status = "disconnected"
    if app_key.strip() and creds.get("app_secret"):
        status = "pending_auth" if not creds.get("access_token") else "connected"
    db.execute(
        text(
            """
            INSERT INTO platform_connections
                (platform, shop_name, status, app_key, credentials_json, last_error, created_by, updated_at)
            VALUES (:p, :shop, :st, :key, CAST(:creds AS jsonb), '', :uid, now())
            ON CONFLICT (platform) DO UPDATE SET
                shop_name = EXCLUDED.shop_name,
                status = EXCLUDED.status,
                app_key = EXCLUDED.app_key,
                credentials_json = EXCLUDED.credentials_json,
                last_error = '',
                updated_at = now()
            """
        ),
        {
            "p": platform,
            "shop": shop_name.strip(),
            "st": status,
            "key": app_key.strip(),
            "creds": json.dumps(creds, ensure_ascii=False),
            "uid": user_id,
        },
    )
    db.commit()
    return next(c for c in list_connections(db) if c["id"] == platform)


def start_authorize(db: Session, platform: str, redirect_uri: str) -> dict[str, Any]:
    if platform not in PLATFORMS:
        raise ValueError("不支持该平台")
    row = db.execute(
        text("SELECT * FROM platform_connections WHERE platform = :p"),
        {"p": platform},
    ).mappings().first()
    if not row or not row["app_key"]:
        raise ValueError("请先保存开放平台 App Key 与 Secret")
    state = secrets.token_urlsafe(16)
    db.execute(
        text(
            """
            UPDATE platform_connections
            SET authorize_state = :s, status = 'pending_auth', last_error = '', updated_at = now()
            WHERE platform = :p
            """
        ),
        {"s": state, "p": platform},
    )
    db.commit()
    meta = PLATFORMS[platform]
    qs = urlencode(
        {
            "response_type": "code",
            "client_id": row["app_key"],
            "redirect_uri": redirect_uri,
            "state": state,
        }
    )
    return {
        "authorize_url": f"{meta['authorize_url']}?{qs}",
        "state": state,
        "docs_url": meta["docs_url"],
        "note": "在浏览器完成商家授权后，把回调地址中的 code 贴回本页。不会抓取店铺前台页面。",
    }


def complete_authorize(db: Session, platform: str, code: str, state: str) -> dict[str, Any]:
    if platform not in PLATFORMS:
        raise ValueError("不支持该平台")
    row = db.execute(
        text("SELECT * FROM platform_connections WHERE platform = :p"),
        {"p": platform},
    ).mappings().first()
    if not row:
        raise ValueError("尚未保存该平台应用")
    if not row["authorize_state"] or row["authorize_state"] != state:
        raise ValueError("state 不匹配，请重新发起授权")
    if not code.strip():
        raise ValueError("授权码不能空")
    creds = row["credentials_json"]
    creds = json.loads(creds) if isinstance(creds, str) else dict(creds or {})
    creds["access_token"] = f"pending-exchange:{code.strip()[:32]}"
    creds["auth_code"] = code.strip()
    creds["authorized_at"] = datetime.now(timezone.utc).isoformat()
    db.execute(
        text(
            """
            UPDATE platform_connections
            SET credentials_json = CAST(:c AS jsonb), status = 'connected',
                authorize_state = NULL, last_error = :err, updated_at = now()
            WHERE platform = :p
            """
        ),
        {
            "c": json.dumps(creds, ensure_ascii=False),
            "err": "已收下授权码。用开放平台应用资质换 access_token 后，才会真正拉单。",
            "p": platform,
        },
    )
    db.commit()
    return next(c for c in list_connections(db) if c["id"] == platform)


def disconnect(db: Session, platform: str) -> dict[str, Any]:
    if platform not in PLATFORMS:
        raise ValueError("不支持该平台")
    db.execute(
        text(
            """
            UPDATE platform_connections
            SET status = 'disconnected', credentials_json = '{}'::jsonb,
                authorize_state = NULL, last_error = '', updated_at = now()
            WHERE platform = :p
            """
        ),
        {"p": platform},
    )
    db.commit()
    return next(c for c in list_connections(db) if c["id"] == platform)


def sync_now(db: Session, platform: str, user_id: int) -> dict[str, Any]:
    if platform not in PLATFORMS:
        raise ValueError("不支持该平台")
    row = db.execute(
        text("SELECT * FROM platform_connections WHERE platform = :p"),
        {"p": platform},
    ).mappings().first()
    meta = PLATFORMS[platform]
    if not row or row["status"] != "connected":
        msg = "尚未完成商家授权，拒绝同步。不会改本地订单，也不会去爬平台页面。"
        _log(db, platform, row["id"] if row else None, "blocked", msg, {})
        db.commit()
        raise ValueError(msg)
    creds = row["credentials_json"]
    creds = json.loads(creds) if isinstance(creds, str) else dict(creds or {})
    if not creds.get("access_token") or str(creds.get("access_token", "")).startswith("pending-exchange:"):
        msg = (
            f"已有授权码，但还没有用 {meta['name']} 的 token 接口换成 access_token。"
            "请在开放平台创建应用后再同步。本轮不会写入订单。"
        )
        db.execute(
            text("UPDATE platform_connections SET last_error = :e, status = 'error', updated_at = now() WHERE platform = :p"),
            {"e": msg, "p": platform},
        )
        _log(db, platform, row["id"], "blocked", msg, {"user_id": user_id})
        db.commit()
        raise ValueError(msg)
    msg = "已具备 token，正式拉取尚未接入对应官方 SDK。本轮保持本地模拟库不变。"
    db.execute(
        text("UPDATE platform_connections SET last_sync_at = now(), last_error = :e, updated_at = now() WHERE platform = :p"),
        {"e": msg, "p": platform},
    )
    _log(db, platform, row["id"], "skipped", msg, {"tables": meta["tables"], "user_id": user_id})
    db.commit()
    return {"ok": False, "platform": platform, "message": msg, "wrote": 0}


def recent_logs(db: Session, limit: int = 20) -> list[dict[str, Any]]:
    rows = db.execute(
        text(
            """
            SELECT id, platform, status, message, stats_json, created_at
            FROM platform_sync_logs
            ORDER BY id DESC
            LIMIT :n
            """
        ),
        {"n": limit},
    ).mappings().all()
    items = []
    for r in rows:
        item = dict(r)
        item["created_at"] = _iso(item.get("created_at"))
        stats = item.get("stats_json")
        if isinstance(stats, str):
            item["stats_json"] = json.loads(stats)
        items.append(item)
    return items


def _log(db: Session, platform: str, connection_id: int | None, status: str, message: str, stats: dict) -> None:
    db.execute(
        text(
            """
            INSERT INTO platform_sync_logs (platform, connection_id, status, message, stats_json)
            VALUES (:p, :cid, :st, :m, CAST(:s AS jsonb))
            """
        ),
        {
            "p": platform,
            "cid": connection_id,
            "st": status,
            "m": message,
            "s": json.dumps(stats, ensure_ascii=False),
        },
    )
