from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.importer import (
    DATASETS,
    apply_manual_order,
    apply_manual_records,
    apply_rows,
    audit,
    import_context,
    list_recent,
    lookup_product,
    parse_csv,
    preview_payload,
    template_csv,
)

router = APIRouter(prefix="/api/import", tags=["import"])


class RecordsIn(BaseModel):
    kind: str
    rows: list[dict[str, Any]] = Field(min_length=1)


class OrderIn(BaseModel):
    order: dict[str, Any]
    items: list[dict[str, Any]] = Field(min_length=1)


@router.get("/datasets")
def datasets(user: dict = Depends(require_perm("data.import"))):
    return {"items": DATASETS, "modes": [{"key": "upsert", "label": "按主键覆盖"}, {"key": "replace", "label": "清空本表再导入"}]}


@router.get("/templates/{kind}")
def download_template(kind: str, user: dict = Depends(require_perm("data.import"))):
    if kind not in {d["key"] for d in DATASETS}:
        raise HTTPException(404, "没有这种模板")
    return Response(
        content=template_csv(kind),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{kind}.csv"'},
    )


@router.post("/preview")
async def preview(
    kind: str = Form(...),
    file: UploadFile = File(...),
    user: dict = Depends(require_perm("data.import")),
):
    raw = await file.read()
    parsed = parse_csv(kind, raw)
    return preview_payload(parsed)


@router.post("/commit")
async def commit(
    kind: str = Form(...),
    mode: str = Form("upsert"),
    file: UploadFile = File(...),
    user: dict = Depends(require_perm("data.import")),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    parsed = parse_csv(kind, raw)
    if not parsed["ok"]:
        raise HTTPException(400, parsed["errors"][0]["message"] if parsed["errors"] else "校验失败")
    try:
        result = apply_rows(db, kind, parsed["rows"], mode)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(400, str(exc)) from exc
    except Exception:
        db.rollback()
        raise
    audit(db, user["id"], kind, {"mode": mode, "filename": file.filename, "written": result["written"]})
    return result


@router.post("/records")
def save_records(
    body: RecordsIn,
    user: dict = Depends(require_perm("data.import")),
    db: Session = Depends(get_db),
):
    try:
        result = apply_manual_records(db, body.kind, body.rows)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(400, str(exc)) from exc
    except Exception:
        db.rollback()
        raise
    audit(db, user["id"], body.kind, {"mode": "upsert", "source": "manual", "written": result["written"], "records": result.get("records")})
    return result


@router.post("/order")
def save_order(
    body: OrderIn,
    user: dict = Depends(require_perm("data.import")),
    db: Session = Depends(get_db),
):
    try:
        result = apply_manual_order(db, body.order, body.items)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(400, str(exc)) from exc
    except Exception:
        db.rollback()
        raise
    audit(
        db,
        user["id"],
        "order",
        {
            "mode": "upsert",
            "source": "manual",
            "written": result["written"],
            "items": result.get("items"),
            "order_id": (result.get("records") or {}).get("order", {}).get("id"),
        },
    )
    return result


@router.get("/recent")
def recent(user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    return list_recent(db)


@router.get("/context")
def context(user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    return import_context(db)


@router.get("/lookup/{product_id}")
def lookup(product_id: str, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    data = lookup_product(db, product_id.strip())
    if not data.get("product"):
        raise HTTPException(404, f"库里没有商品 {product_id}")
    return data
