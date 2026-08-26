from datetime import date, datetime, timedelta
from decimal import Decimal
from html import escape

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import forbid_summary, get_db, is_summary_only, require_perm

router = APIRouter(tags=["quotes"])


class PreviewIn(BaseModel):
    product_id: str
    qty: int = 1
    unit_price: float | None = None


class QuoteIn(BaseModel):
    product_id: str
    qty: int = 1
    unit_price: float | None = None
    lead_id: int | None = None
    terms: str = "人民币报价，含税。大促价需主管确认。"
    status: str = "draft"


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, date) and not isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = float(v)
    return d


def _calc(db: Session, product_id: str, qty: int, unit_price: float | None) -> dict:
    p = db.execute(
        text("SELECT id, name, price, cost FROM products WHERE id = :id"),
        {"id": product_id},
    ).mappings().first()
    if not p:
        raise HTTPException(404, "商品不存在")
    qty = max(1, qty)
    price = float(unit_price) if unit_price is not None else float(p["price"])
    cost = float(p["cost"])
    total = round(price * qty, 2)
    margin = round((price - cost) / price, 4) if price else 0
    return {
        "product_id": p["id"],
        "product_name": p["name"],
        "list_price": round(float(p["price"]), 2),
        "qty": qty,
        "unit_price": round(price, 2),
        "cost": round(cost, 2),
        "total": total,
        "margin_pct": margin,
        "currency": "CNY",
    }


def _esc(v) -> str:
    return escape("" if v is None else str(v), quote=True)


@router.post("/api/quotes/preview")
def preview(body: PreviewIn, user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        raise HTTPException(403, "管理层不下钻报价成本")
    return _calc(db, body.product_id, body.qty, body.unit_price)


@router.get("/api/quotes")
def list_quotes(q: str = "", user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        return {"items": [], "note": "管理层不下钻报价单。"}
    like = f"%{q.strip()}%" if q.strip() else None
    rows = db.execute(
        text(
            """
            SELECT q.*, p.name AS product_name, p.price AS list_price,
                   l.name AS lead_name, l.company AS lead_company
            FROM quotes q
            JOIN products p ON p.id = q.product_id
            LEFT JOIN crm_leads l ON l.id = q.lead_id
            WHERE CAST(:q AS TEXT) IS NULL
               OR CAST(q.id AS TEXT) ILIKE :q
               OR q.product_id ILIKE :q
               OR p.name ILIKE :q
               OR COALESCE(l.name, '') ILIKE :q
               OR COALESCE(l.company, '') ILIKE :q
            ORDER BY q.id DESC
            LIMIT 80
            """
        ),
        {"q": like},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.post("/api/quotes")
def create_quote(body: QuoteIn, user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "新建报价")
    if body.status not in {"draft", "sent", "won", "lost"}:
        raise HTTPException(400, "状态无效")
    calc = _calc(db, body.product_id, body.qty, body.unit_price)
    row = db.execute(
        text(
            """
            INSERT INTO quotes (lead_id, product_id, qty, unit_price, total, margin_pct, status, valid_until, terms, created_by)
            VALUES (:lid, :pid, :qty, :price, :total, :m, :st, :until, :terms, :uid)
            RETURNING id
            """
        ),
        {
            "lid": body.lead_id,
            "pid": calc["product_id"],
            "qty": calc["qty"],
            "price": calc["unit_price"],
            "total": calc["total"],
            "m": calc["margin_pct"],
            "st": body.status,
            "until": date.today() + timedelta(days=14),
            "terms": body.terms,
            "uid": user["id"],
        },
    ).first()
    db.commit()
    return {"id": row[0], **calc}


class QuotePatch(BaseModel):
    status: str | None = None
    lead_id: int | None = None
    terms: str | None = None


@router.patch("/api/quotes/{quote_id}")
def patch_quote(quote_id: int, body: QuotePatch, user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "改报价")
    row = db.execute(text("SELECT * FROM quotes WHERE id = :id"), {"id": quote_id}).mappings().first()
    if not row:
        raise HTTPException(404, "报价单不存在")
    status = body.status if body.status is not None else row["status"]
    if status not in {"draft", "sent", "won", "lost"}:
        raise HTTPException(400, "状态无效")
    lead_id = row["lead_id"] if body.lead_id is None else body.lead_id
    terms = row["terms"] if body.terms is None else body.terms
    db.execute(
        text("UPDATE quotes SET status = :st, lead_id = :lid, terms = :terms WHERE id = :id"),
        {"st": status, "lid": lead_id, "terms": terms, "id": quote_id},
    )
    if status == "won" and lead_id:
        db.execute(
            text("UPDATE crm_leads SET stage = 'converted', updated_at = now() WHERE id = :id"),
            {"id": lead_id},
        )
    db.commit()
    return {"ok": True, "id": quote_id, "status": status}


@router.delete("/api/quotes/{quote_id}")
def delete_quote(quote_id: int, user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    forbid_summary(user, "删除报价")
    row = db.execute(text("SELECT id FROM quotes WHERE id = :id"), {"id": quote_id}).first()
    if not row:
        raise HTTPException(404, "报价单不存在")
    db.execute(text("DELETE FROM quotes WHERE id = :id"), {"id": quote_id})
    db.commit()
    return {"ok": True}


@router.get("/api/quotes/{quote_id}/export")
def export_quote(quote_id: int, user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        raise HTTPException(403, "管理层不下钻报价单")
    row = db.execute(
        text(
            """
            SELECT q.*, p.name AS product_name, l.name AS lead_name, l.company AS lead_company, u.name AS author
            FROM quotes q
            JOIN products p ON p.id = q.product_id
            LEFT JOIN crm_leads l ON l.id = q.lead_id
            LEFT JOIN staff_users u ON u.id = q.created_by
            WHERE q.id = :id
            """
        ),
        {"id": quote_id},
    ).mappings().first()
    if not row:
        raise HTTPException(404, "报价单不存在")
    q = _row(row)
    html = f"""<!doctype html><html><head><meta charset="utf-8"><title>报价单 #{_esc(q['id'])}</title>
    <style>body{{font-family:sans-serif;padding:32px;}} table{{border-collapse:collapse;width:100%;}} td,th{{border:1px solid #ddd;padding:8px;text-align:left;}}</style></head>
    <body>
    <h1>内部报价单 #{_esc(q['id'])}</h1>
    <p>状态 {_esc(q['status'])} · 有效期 {_esc(q.get('valid_until') or '—')} · 制单 {_esc(q.get('author') or '—')}</p>
    <p>客户 {_esc(q.get('lead_name') or '—')} {_esc(q.get('lead_company') or '')}</p>
    <table><tr><th>商品</th><th>数量</th><th>单价</th><th>合计</th><th>毛利率</th></tr>
    <tr><td>{_esc(q['product_name'])} ({_esc(q['product_id'])})</td><td>{_esc(q['qty'])}</td>
    <td>¥{float(q['unit_price']):.2f}</td><td>¥{float(q['total']):.2f}</td>
    <td>{float(q.get('margin_pct') or 0)*100:.1f}%</td></tr></table>
    <p>条款：{_esc(q.get('terms') or '')}</p>
    <p style="color:#888;font-size:12px">内部工作台导出，非平台对账单。可在浏览器中打印为 PDF。</p>
    <script>window.onload=function(){{window.print()}}</script>
    </body></html>"""
    return HTMLResponse(html)
