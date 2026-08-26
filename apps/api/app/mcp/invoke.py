from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ValidationError

from app.agent.graph import ARG_MODELS, _has_perm
from app.agent.tools import TOOL_REGISTRY, ToolContext, wrap


class CallIn(BaseModel):
    name: str
    arguments: dict[str, Any] = {}


def invoke_mcp_tool(ctx: ToolContext, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
    meta = TOOL_REGISTRY.get(name)
    if not meta:
        return {"error": f"未知工具 {name}"}
    if not _has_perm(ctx, name, meta["perm"]):
        return ctx.deny(meta["perm"])
    args = dict(arguments or {})
    model = ARG_MODELS.get(name)
    if model:
        try:
            parsed = model.model_validate(args)
        except ValidationError as exc:
            return {"error": "参数无效", "detail": exc.errors()}
        args = parsed.model_dump()
    return wrap(ctx, name, meta["fn"], **args)
