from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.audit import write_audit
from app.services.metrics import campaign_board, inventory_risks, kpi_bundle

router = APIRouter(prefix="/api/alerts", tags=["alerts"])

METRICS = {"gmv_delta_pct", "inventory_days", "roas"}
OPS = {"lt", "gt", "lte", "gte"}


class RuleIn(BaseModel):
    name: str
    metric: str
    op: str = "lt"
    threshold: float
    enabled: bool = True


def _cmp(op: str, left: float, right: float) -> bool:
    if op == "lt":
        return left < right
    if op == "gt":
        return left > right
    if op == "lte":
        return left <= right
    return left >= right


def evaluate_rules(db: Session) -> list[dict]:
    rules = db.execute(text("SELECT * FROM alert_rules WHERE enabled = TRUE ORDER BY id")).mappings().all()
    kpis = kpi_bundle(db)
    inv = inventory_risks(db, 20)
    camps = campaign_board(db)
    fired: list[dict] = []
    for rule in rules:
        metric = rule["metric"]
        op = rule["op"]
        th = float(rule["threshold"])
        if metric == "gmv_delta_pct":
            val = float(kpis["gmv_delta_pct"])
            if _cmp(op, val, th):
                fired.append(
                    {
                        "rule_id": rule["id"],
                        "name": rule["name"],
                        "metric": metric,
                        "topic": "gmv",
                        "level": "warn",
                        "detail": f"今日 GMV 较 7 日均 {val*100:.1f}%（阈值 {th*100:.0f}%）",
                    }
                )
        elif metric == "inventory_days":
            hits = [r for r in inv if _cmp(op, float(r["days"]), th)]
            if hits:
                fired.append(
                    {
                        "rule_id": rule["id"],
                        "name": rule["name"],
                        "metric": metric,
                        "topic": "inventory",
                        "level": "crit",
                        "detail": f"{len(hits)} 个 SKU 可售天数触及阈值，如 {hits[0]['id']}",
                    }
                )
        elif metric == "roas":
            hits = [c for c in camps if _cmp(op, float(c["roas"]), th)]
            if hits:
                fired.append(
                    {
                        "rule_id": rule["id"],
                        "name": rule["name"],
                        "metric": metric,
                        "topic": "ads",
                        "level": "crit",
                        "detail": f"{len(hits)} 条计划 ROAS 触及阈值，如 {hits[0]['id']}",
                    }
                )
    return fired


@router.get("")
def list_rules(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT * FROM alert_rules ORDER BY id")).mappings().all()
    items = []
    for r in rows:
        item = dict(r)
        item["threshold"] = float(item["threshold"])
        if hasattr(item.get("created_at"), "isoformat"):
            item["created_at"] = item["created_at"].isoformat()
        items.append(item)
    return {"items": items, "fired": evaluate_rules(db)}


@router.post("")
def create_rule(body: RuleIn, user: dict = Depends(require_perm("approvals.decide")), db: Session = Depends(get_db)):
    if body.metric not in METRICS or body.op not in OPS or not body.name.strip():
        raise HTTPException(400, "规则不完整或指标无效")
    row = db.execute(
        text(
            """
            INSERT INTO alert_rules (name, metric, op, threshold, enabled)
            VALUES (:n, :m, :op, :th, :en) RETURNING id
            """
        ),
        {"n": body.name.strip(), "m": body.metric, "op": body.op, "th": body.threshold, "en": body.enabled},
    ).first()
    write_audit(db, user["id"], "create_alert", "alert_rule", {"id": row[0]})
    db.commit()
    return {"id": row[0]}


@router.patch("/{rule_id}")
def patch_rule(rule_id: int, body: RuleIn, user: dict = Depends(require_perm("approvals.decide")), db: Session = Depends(get_db)):
    exists = db.execute(text("SELECT id FROM alert_rules WHERE id = :id"), {"id": rule_id}).first()
    if not exists:
        raise HTTPException(404, "规则不存在")
    if body.metric not in METRICS or body.op not in OPS:
        raise HTTPException(400, "指标或比较符无效")
    db.execute(
        text(
            """
            UPDATE alert_rules SET name=:n, metric=:m, op=:op, threshold=:th, enabled=:en
            WHERE id=:id
            """
        ),
        {"n": body.name.strip(), "m": body.metric, "op": body.op, "th": body.threshold, "en": body.enabled, "id": rule_id},
    )
    write_audit(db, user["id"], "update_alert", "alert_rule", {"id": rule_id})
    db.commit()
    return {"ok": True}


@router.delete("/{rule_id}")
def delete_rule(rule_id: int, user: dict = Depends(require_perm("approvals.decide")), db: Session = Depends(get_db)):
    n = db.execute(text("DELETE FROM alert_rules WHERE id = :id"), {"id": rule_id}).rowcount
    if not n:
        raise HTTPException(404, "规则不存在")
    write_audit(db, user["id"], "delete_alert", "alert_rule", {"id": rule_id})
    db.commit()
    return {"ok": True}
