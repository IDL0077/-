from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.api.alerts import evaluate_rules
from app.services.metrics import SUGGESTED, TOPIC_BY_ROLE, insights, kpi_bundle, rail, workbench, workspace_home

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/home")
def home(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    return workspace_home(db, user)


@router.get("/workbench")
def workbench_view(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    return workbench(db, user)


@router.get("/rail")
def rail_view(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    return rail(db, user)


@router.get("/kpis")
def kpis(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    data = kpi_bundle(db)
    if "data.detail" not in user["permissions"]:
        data.pop("orders_today", None)
    return data


@router.get("/insights")
def dash_insights(user: dict = Depends(require_perm("dashboard.view")), db: Session = Depends(get_db)):
    items = insights(db)
    for fired in evaluate_rules(db):
        items.append(
            {
                "level": fired.get("level") or "warn",
                "topic": fired.get("topic") or "gmv",
                "title": fired["name"],
                "hint": fired["detail"],
            }
        )
    topics = TOPIC_BY_ROLE.get(user["role"], TOPIC_BY_ROLE["operator"])
    return {"items": [i for i in items if i.get("topic") in topics]}


@router.get("/suggested")
def suggested(user: dict = Depends(require_perm("agent.chat"))):
    return {"questions": SUGGESTED.get(user["role"], SUGGESTED["operator"])}
