from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, is_summary_only, require_perm
from app.services.audit import write_audit

router = APIRouter(prefix="/api/catalog", tags=["catalog"])


class ProductCreate(BaseModel):
    id: str
    name: str
    category: str = "未分类"
    brand: str = ""
    price: float
    cost: float = 0
    status: str = "on_sale"
    stock: int | None = None
    reserved_stock: int = 0
    specs: str = ""


class ProductPatch(BaseModel):
    name: str
    category: str
    brand: str
    price: float
    cost: float
    status: str = "on_sale"
    stock: int | None = None
    reserved_stock: int | None = None
    specs: str | None = None


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = float(v)
    return d


def _norm_status(raw: str) -> str:
    key = (raw or "").strip().lower().replace("-", "_")
    if key in {"on_sale", "onsale", "active", "listed"}:
        return "on_sale"
    if key in {"off_sale", "offsale", "inactive", "unlisted"}:
        return "off_sale"
    raise HTTPException(400, "状态须为在售或下架")


@router.get("/products")
def list_products(
    q: str = "",
    user: dict = Depends(require_perm("products.read")),
    db: Session = Depends(get_db),
):
    if is_summary_only(user):
        return {"items": [], "note": "管理层只看商品汇总，请用看板与商品分析。"}
    like = f"%{q.strip()}%" if q.strip() else None
    rows = db.execute(
        text(
            """
            SELECT p.id, p.name, p.category, p.brand, p.price, p.cost, p.status, p.specs, p.created_at,
                   i.stock, i.reserved_stock
            FROM products p
            LEFT JOIN inventory i ON i.product_id = p.id
            WHERE CAST(:q AS TEXT) IS NULL
               OR p.id ILIKE :q OR p.name ILIKE :q OR p.brand ILIKE :q
            ORDER BY p.created_at DESC
            LIMIT 200
            """
        ),
        {"q": like},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.post("/new-product")
@router.post("/products")
def create_product(body: ProductCreate, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    pid = body.id.strip()
    if not pid or not body.name.strip():
        raise HTTPException(400, "编码和名称不能空")
    status = _norm_status(body.status)
    if body.price < 0 or body.cost < 0:
        raise HTTPException(400, "售价/成本不能为负")
    exists = db.execute(text("SELECT 1 FROM products WHERE id = :id"), {"id": pid}).first()
    if exists:
        raise HTTPException(409, "商品编码已存在")
    db.execute(
        text(
            """
            INSERT INTO products (id, name, category, brand, price, cost, status, specs)
            VALUES (:id, :name, :category, :brand, :price, :cost, :status, :specs)
            """
        ),
        {
            "id": pid,
            "name": body.name.strip(),
            "category": body.category.strip() or "未分类",
            "brand": body.brand.strip(),
            "price": body.price,
            "cost": body.cost,
            "status": status,
            "specs": body.specs.strip(),
        },
    )
    if body.stock is not None:
        db.execute(
            text(
                """
                INSERT INTO inventory (product_id, stock, reserved_stock, updated_at)
                VALUES (:id, :stock, :reserved, now())
                ON CONFLICT (product_id) DO UPDATE
                SET stock = EXCLUDED.stock, reserved_stock = EXCLUDED.reserved_stock, updated_at = now()
                """
            ),
            {"id": pid, "stock": body.stock, "reserved": max(0, body.reserved_stock)},
        )
    write_audit(db, user["id"], "create_product", "product", {"id": pid})
    db.commit()
    return _load(db, pid)


@router.get("/products/{product_id}")
def get_product(product_id: str, user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    if is_summary_only(user):
        raise HTTPException(403, "管理层不下钻商品成本与库存明细")
    return _load(db, product_id)


def _load(db: Session, product_id: str):
    row = db.execute(
        text(
            """
            SELECT p.id, p.name, p.category, p.brand, p.price, p.cost, p.status, p.specs, p.created_at,
                   i.stock, i.reserved_stock
            FROM products p
            LEFT JOIN inventory i ON i.product_id = p.id
            WHERE p.id = :id
            """
        ),
        {"id": product_id},
    ).mappings().first()
    if not row:
        raise HTTPException(404, "商品不存在")
    return _row(row)


@router.patch("/products/{product_id}")
def update_product(
    product_id: str,
    body: ProductPatch,
    user: dict = Depends(require_perm("data.import")),
    db: Session = Depends(get_db),
):
    if not body.name.strip():
        raise HTTPException(400, "名称不能空")
    status = _norm_status(body.status)
    if body.price < 0 or body.cost < 0:
        raise HTTPException(400, "售价/成本不能为负")
    exists = db.execute(text("SELECT specs FROM products WHERE id = :id"), {"id": product_id}).mappings().first()
    if not exists:
        raise HTTPException(404, "商品不存在")
    specs = exists["specs"] if body.specs is None else body.specs.strip()
    db.execute(
        text(
            """
            UPDATE products
            SET name = :name, category = :category, brand = :brand,
                price = :price, cost = :cost, status = :status, specs = :specs
            WHERE id = :id
            """
        ),
        {
            "id": product_id,
            "name": body.name.strip(),
            "category": body.category.strip() or "未分类",
            "brand": body.brand.strip(),
            "price": body.price,
            "cost": body.cost,
            "status": status,
            "specs": specs,
        },
    )
    if body.stock is not None:
        if body.reserved_stock is not None:
            db.execute(
                text(
                    """
                    INSERT INTO inventory (product_id, stock, reserved_stock, updated_at)
                    VALUES (:id, :stock, :reserved, now())
                    ON CONFLICT (product_id) DO UPDATE
                    SET stock = EXCLUDED.stock, reserved_stock = EXCLUDED.reserved_stock, updated_at = now()
                    """
                ),
                {"id": product_id, "stock": body.stock, "reserved": max(0, body.reserved_stock)},
            )
        else:
            db.execute(
                text(
                    """
                    INSERT INTO inventory (product_id, stock, reserved_stock, updated_at)
                    VALUES (:id, :stock, 0, now())
                    ON CONFLICT (product_id) DO UPDATE
                    SET stock = EXCLUDED.stock, updated_at = now()
                    """
                ),
                {"id": product_id, "stock": body.stock},
            )
    write_audit(db, user["id"], "update_product", "product", {"id": product_id})
    db.commit()
    return _load(db, product_id)


@router.delete("/products/{product_id}")
def delete_product(
    product_id: str,
    user: dict = Depends(require_perm("data.import")),
    db: Session = Depends(get_db),
):
    exists = db.execute(text("SELECT 1 FROM products WHERE id = :id"), {"id": product_id}).first()
    if not exists:
        raise HTTPException(404, "商品不存在")

    def n(sql: str) -> int:
        return int(db.execute(text(sql), {"id": product_id}).scalar() or 0)

    blockers = []
    orders = n("SELECT COUNT(*) FROM order_items WHERE product_id = :id")
    reviews = n("SELECT COUNT(*) FROM reviews WHERE product_id = :id")
    campaigns = n("SELECT COUNT(*) FROM campaigns WHERE product_id = :id")
    quotes = n("SELECT COUNT(*) FROM quotes WHERE product_id = :id")
    if orders:
        blockers.append(f"{orders} 条订单行")
    if reviews:
        blockers.append(f"{reviews} 条评价")
    if campaigns:
        blockers.append(f"{campaigns} 条广告计划")
    if quotes:
        blockers.append(f"{quotes} 张报价单")
    if blockers:
        raise HTTPException(
            409,
            f"不能删除：已有{'、'.join(blockers)}。写错名称/价格请直接改；若不要再卖，改为下架。",
        )
    db.execute(text("UPDATE tasks SET related_product_id = NULL WHERE related_product_id = :id"), {"id": product_id})
    db.execute(text("DELETE FROM competitor_offers WHERE product_id = :id"), {"id": product_id})
    db.execute(text("DELETE FROM inventory WHERE product_id = :id"), {"id": product_id})
    db.execute(text("DELETE FROM products WHERE id = :id"), {"id": product_id})
    write_audit(db, user["id"], "delete_product", "product", {"id": product_id})
    db.commit()
    return {"ok": True, "id": product_id}
