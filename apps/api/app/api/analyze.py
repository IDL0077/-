from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.agent.tools import ToolContext, get_user_rfm, get_user_segments
from app.services.metrics import (
    campaign_board,
    category_gmv,
    daily_ad_trend,
    daily_trend,
    inventory_risks,
    product_rank,
    worst_profit,
)
from app.services.ops_insights import competitor_board, traffic_board, weekly_report, weekly_strategy

router = APIRouter(prefix="/api/analyze", tags=["analyze"])


@router.get("/sales")
def sales(user: dict = Depends(require_perm("orders.read")), db: Session = Depends(get_db)):
    return {
        "trend": daily_trend(db, 30),
        "categories": category_gmv(db),
    }


@router.get("/products")
def products(user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    summary = "data.summary_only" in user["permissions"]
    return {
        "rank": [] if summary else product_rank(db, 30, 500),
        "profit": [] if summary else worst_profit(db, 500),
        "inventory": [] if summary or "inventory.read" not in user["permissions"] else inventory_risks(db, 500),
    }


@router.get("/ads")
def ads(user: dict = Depends(require_perm("ads.read_summary")), db: Session = Depends(get_db)):
    camps = campaign_board(db)
    if "ads.read" not in user["permissions"] or "data.summary_only" in user["permissions"]:
        total_cost = sum(c["cost"] for c in camps)
        total_gmv = sum(c["gmv"] for c in camps)
        return {
            "summary": {
                "cost": round(total_cost, 2),
                "gmv": round(total_gmv, 2),
                "roas": round(total_gmv / total_cost, 2) if total_cost else 0,
            },
            "campaigns": [],
            "daily": daily_ad_trend(db, 30),
        }
    return {"campaigns": camps, "daily": daily_ad_trend(db, 30)}


@router.get("/users")
def users(user: dict = Depends(require_perm("customers.read")), db: Session = Depends(get_db)):
    ctx = ToolContext(db=db, user=user, run_id="analyze")
    return {
        "segments": get_user_segments(ctx),
        "rfm": get_user_rfm(ctx),
    }


@router.get("/traffic")
def traffic(user: dict = Depends(require_perm("ads.read_summary")), db: Session = Depends(get_db)):
    data = traffic_board(db)
    if "ads.read" not in user["permissions"] or "data.summary_only" in user["permissions"]:
        data["campaigns"] = []
    return data


@router.get("/competitors")
def competitors(user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    data = competitor_board(db)
    if "data.summary_only" in user["permissions"]:
        data["items"] = []
    return data


@router.get("/strategy")
def strategy(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    return weekly_strategy(db, summary_only="data.summary_only" in user["permissions"])


@router.get("/report")
def report(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    return weekly_report(db, summary_only="data.summary_only" in user["permissions"])


@router.post("/strategy/tasks")
def strategy_tasks(user: dict = Depends(require_perm("tasks.create")), db: Session = Depends(get_db)):
    data = weekly_strategy(db, summary_only=False)
    created: list[int] = []
    skipped = 0
    for action in data["actions"]:
        title = action.get("task_title")
        if not title or action.get("priority") == "low":
            continue
        exists = db.execute(
            text(
                """
                SELECT id FROM tasks
                WHERE title = :t AND created_at::date >= CURRENT_DATE - 7
                LIMIT 1
                """
            ),
            {"t": title},
        ).scalar()
        if exists:
            skipped += 1
            continue
        row = db.execute(
            text(
                """
                INSERT INTO tasks
                    (title, description, assignee_id, priority, status, source, created_by, related_product_id, updated_at)
                VALUES
                    (:title, :description, :uid, :priority, 'todo', 'strategy', :uid, :pid, now())
                RETURNING id
                """
            ),
            {
                "title": title,
                "description": f"{action['why']}\n建议：{action['action']}",
                "uid": user["id"],
                "priority": action["priority"],
                "pid": action.get("related_product_id"),
            },
        ).first()
        created.append(row[0])
    db.commit()
    return {"created": created, "skipped": skipped}
