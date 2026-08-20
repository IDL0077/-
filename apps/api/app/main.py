from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.agent import router as agent_router
from app.api.analyze import router as analyze_router
from app.api.approvals import router as approvals_router
from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.tasks import router as tasks_router
from app.api.traces import router as traces_router

app = FastAPI(title="E-Commerce Copilot API", version="0.1.0")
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
app.include_router(agent_router)


@app.get("/api/health")
def health():
    return {"ok": True}
