from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agent.tools import ToolContext, new_run_id
from app.config import settings
from app.mcp.invoke import invoke_mcp_tool
from app.mcp.manifest import mcp_tools
from app.observability.langsmith import langsmith_status
from app.security import get_db, require_perm

router = APIRouter(prefix="/api/mcp", tags=["mcp"])


class CallIn(BaseModel):
    name: str
    arguments: dict = {}


@router.get("/manifest")
def manifest(user: dict = Depends(require_perm("agent.chat"))):
    tools = []
    perms = set(user["permissions"])
    for t in mcp_tools():
        item = dict(t)
        item["allowed"] = t["required_permission"] in perms or (
            t["name"] == "get_campaign_metrics" and ("ads.read" in perms or "ads.read_summary" in perms)
        ) or (t["name"] == "list_pending_approvals" and ("approvals.submit" in perms or "approvals.decide" in perms))
        tools.append(item)
    return {
        "name": "dian-duo-copilot",
        "version": "0.2.0",
        "protocol": "mcp",
        "stdio": "python -m app.mcp",
        "public_url": settings.mcp_public_url,
        "tools": tools,
        "observability": langsmith_status(),
    }


@router.post("/call")
def call_tool(body: CallIn, user: dict = Depends(require_perm("agent.chat")), db: Session = Depends(get_db)):
    ctx = ToolContext(db=db, user=user, run_id=new_run_id())
    result = invoke_mcp_tool(ctx, body.name, body.arguments)
    return {"name": body.name, "result": result, "run_id": ctx.run_id}
