from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.orchestrator import run_orchestrator
from app.agent.subagents import team_catalog
from app.security import get_db, require_perm

router = APIRouter(prefix="/api/agent", tags=["agent"])


class ChatIn(BaseModel):
    message: str
    thread_id: str | None = None


@router.get("/team")
def team(user: dict = Depends(require_perm("agent.chat"))):
    return team_catalog(set(user["permissions"]))


@router.post("/chat")
def chat(body: ChatIn, user: dict = Depends(require_perm("agent.chat")), db: Session = Depends(get_db)):
    return run_orchestrator(db, user, body.message, body.thread_id)
