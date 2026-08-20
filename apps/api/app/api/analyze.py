from fastapi import APIRouter, Depends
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

router = APIRouter(prefix="/api/analyze", tags=["analyze"])


@router.get("/sales")
def sales(user: dict = Depends(require_perm("orders.read")), db: Session = Depends(get_db)):
    return {
        "trend": daily_trend(db, 30),
        "categories": category_gmv(db),
    }


@router.get("/products")
def products(user: dict = Depends(require_perm("products.read")), db: Session = Depends(get_db)):
    return {
        "rank": product_rank(db, 30, 15),
        "profit": worst_profit(db, 15) if "data.summary_only" not in user["permissions"] else [],
        "inventory": inventory_risks(db, 15) if "inventory.read" in user["permissions"] else [],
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
