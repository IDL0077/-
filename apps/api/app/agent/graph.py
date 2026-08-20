from __future__ import annotations

import json
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.tools import StructuredTool
from langchain_openai import ChatOpenAI
from langgraph.prebuilt import create_react_agent
from pydantic import BaseModel

from app.agent.tools import TOOL_REGISTRY, ToolContext, wrap
from app.config import settings

SYSTEM = """你是品牌内部电商运营 Copilot，不是客服机器人。
根据工具返回的数据给出：结论、原因、建议。数字必须来自工具，禁止编造。
写操作只能调用 propose_budget_change 或 create_task，禁止声称已经改了预算。
若工具返回缺少权限，直接告诉用户需要哪个角色/审批。
回答使用简体中文，条理清晰。管理层只给汇总，不列出用户或订单明细。
"""


class EmptyArgs(BaseModel):
    pass


class ProductId(BaseModel):
    product_id: str


class SalesArgs(BaseModel):
    days: int = 30
    product_id: str | None = None
    limit: int = 10


class ProfitArgs(BaseModel):
    days: int = 30
    limit: int = 10


class InvArgs(BaseModel):
    product_id: str | None = None
    low_days: int = 7


class DaysArgs(BaseModel):
    days: int = 1


class CampArgs(BaseModel):
    days: int = 7
    campaign_id: str | None = None


class BudgetArgs(BaseModel):
    campaign_id: str
    new_daily_budget: float
    reason: str


class KnowledgeArgs(BaseModel):
    query: str


class TaskArgs(BaseModel):
    title: str
    description: str = ""
    priority: str = "medium"
    related_product_id: str | None = None


class TaskGetArgs(BaseModel):
    task_id: int | None = None


class ReviewArgs(BaseModel):
    product_id: str | None = None
    days: int = 30


ARG_MODELS: dict[str, type[BaseModel]] = {
    "get_product": ProductId,
    "get_product_sales": SalesArgs,
    "get_product_profit": ProfitArgs,
    "get_inventory": InvArgs,
    "query_gmv": DaysArgs,
    "query_orders_summary": DaysArgs,
    "query_refund": DaysArgs,
    "get_user_segments": EmptyArgs,
    "get_user_rfm": EmptyArgs,
    "get_campaign_metrics": CampArgs,
    "propose_budget_change": BudgetArgs,
    "search_ops_knowledge": KnowledgeArgs,
    "create_task": TaskArgs,
    "get_task": TaskGetArgs,
    "list_pending_approvals": EmptyArgs,
    "get_review_themes": ReviewArgs,
}


def _has_perm(ctx: ToolContext, name: str, perm: str) -> bool:
    if name == "get_campaign_metrics":
        return ctx.allow("ads.read", "ads.read_summary")
    if name == "list_pending_approvals":
        return ctx.allow("approvals.submit", "approvals.decide")
    return perm in ctx.permissions


def _allowed_tools(ctx: ToolContext) -> list[StructuredTool]:
    tools = []
    for name, meta in TOOL_REGISTRY.items():
        if not _has_perm(ctx, name, meta["perm"]):
            continue
        model = ARG_MODELS[name]

        def _make(n: str):
            def _inner(**kwargs: Any) -> str:
                fn = TOOL_REGISTRY[n]["fn"]
                result = wrap(ctx, n, fn, **kwargs)
                return json.dumps(result, ensure_ascii=False, default=str)

            return _inner

        tools.append(
            StructuredTool.from_function(
                name=name,
                description=f"运营数据工具 {name}",
                args_schema=model,
                func=_make(name),
            )
        )
    return tools


def run_llm(ctx: ToolContext, message: str) -> str:
    llm = ChatOpenAI(
        api_key=settings.llm_api_key,
        base_url=settings.llm_base_url,
        model=settings.llm_model,
        temperature=0.1,
    )
    tools = _allowed_tools(ctx)
    agent = create_react_agent(llm, tools)
    result = agent.invoke(
        {
            "messages": [
                SystemMessage(content=SYSTEM + f"\n当前角色：{ctx.user['role_name']} ({ctx.user['role']})"),
                HumanMessage(content=message),
            ]
        }
    )
    messages = result.get("messages") or []
    last = messages[-1]
    content = getattr(last, "content", None) or str(last)
    return content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)
