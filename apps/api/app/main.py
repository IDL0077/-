from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.db import SessionLocal
from app.integrations.platforms import PLATFORMS
from app.observability.langsmith import configure_langsmith, langsmith_status
from app.services.importer import ensure_import_permission
from app.services.ops_tables import ensure_ops_tables
from app.api.alerts import router as alerts_router
from app.api.agent import router as agent_router
from app.api.campaigns import router as campaigns_router
from app.api.competitors import router as competitors_router
from app.api.customers import router as customers_router
from app.api.reviews import router as reviews_router
from app.api.analyze import router as analyze_router
from app.api.approvals import router as approvals_router
from app.api.auth import router as auth_router
from app.api.catalog import router as catalog_router
from app.api.crm import router as crm_router
from app.api.dashboard import router as dashboard_router
from app.api.import_csv import router as import_router
from app.api.integrations import router as integrations_router
from app.api.knowledge import router as knowledge_router
from app.api.logs import router as logs_router
from app.api.mcp import router as mcp_router
from app.api.orders_admin import router as orders_admin_router
from app.api.quotes import router as quotes_router
from app.api.settings import router as settings_router
from app.api.sops import router as sops_router
from app.api.tasks import router as tasks_router
from app.api.traces import router as traces_router

app = FastAPI(title="E-Commerce Copilot API", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(dashboard_router)
app.include_router(tasks_router)
app.include_router(approvals_router)
app.include_router(traces_router)
app.include_router(analyze_router)
app.include_router(import_router)
app.include_router(catalog_router)
app.include_router(crm_router)
app.include_router(orders_admin_router)
app.include_router(quotes_router)
app.include_router(sops_router)
app.include_router(knowledge_router)
app.include_router(logs_router)
app.include_router(settings_router)
app.include_router(integrations_router)
app.include_router(mcp_router)
app.include_router(reviews_router)
app.include_router(campaigns_router)
app.include_router(customers_router)
app.include_router(alerts_router)
app.include_router(competitors_router)
app.include_router(agent_router)


@app.on_event("startup")
def _ensure_perms():
    configure_langsmith()
    db = SessionLocal()
    try:
        ensure_import_permission(db)
        ensure_ops_tables(db)
    except Exception as exc:
        db.rollback()
        print("startup ensure failed:", exc)
    finally:
        db.close()


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "version": "0.2.0",
        "langsmith": langsmith_status(),
        "mcp": {"manifest": "/api/mcp/manifest", "stdio": "python -m app.mcp"},
        "platforms": list(PLATFORMS),
    }
