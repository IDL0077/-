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

SYSTEM = """你是品牌内部电商运营 Copilot 的编排助手（Supervisor）。
用户只面对你。把具体查数与分析委派给子智能体，不要自己编造数字。
可以并行调用多个子智能体，再综合：结论、原因、建议。
写操作只能通过广告子智能体提交预算审批，或通过任务子智能体建任务。禁止声称已经改了预算。
若子智能体返回缺少权限，直接告诉用户需要哪个角色。
回答使用简体中文。管理层只给汇总。
"""

SPECIALIST_SYSTEM = """你是品牌内部电商运营 Copilot 的子智能体「{label}」。
只使用你被授予的工具。数字必须来自工具。
写操作只能调用 propose_budget_change 或 create_task，禁止声称已经改了预算。
回答使用简体中文，简洁，给结论、依据、建议。
当前角色：{role_name} ({role})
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


class SqlArgs(BaseModel):
    sql: str


class DelegateArgs(BaseModel):
    task: str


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
    "run_readonly_sql": SqlArgs,
}


def _has_perm(ctx: ToolContext, name: str, perm: str) -> bool:
    if name == "get_campaign_metrics":
        return ctx.allow("ads.read", "ads.read_summary")
    if name == "list_pending_approvals":
        return ctx.allow("approvals.submit", "approvals.decide")
    return perm in ctx.permissions


def _tool_from_registry(ctx: ToolContext, name: str) -> StructuredTool | None:
    meta = TOOL_REGISTRY.get(name)
    if not meta or not _has_perm(ctx, name, meta["perm"]):
        return None
    model = ARG_MODELS[name]

    def _make(n: str):
        def _inner(**kwargs: Any) -> str:
            fn = TOOL_REGISTRY[n]["fn"]
            result = wrap(ctx, n, fn, **kwargs)
            return json.dumps(result, ensure_ascii=False, default=str)

        return _inner

    return StructuredTool.from_function(
        name=name,
        description=f"运营数据工具 {name}",
        args_schema=model,
        func=_make(name),
    )


def _allowed_tools(ctx: ToolContext, names: list[str] | None = None) -> list[StructuredTool]:
    wanted = names or list(TOOL_REGISTRY)
    tools = []
    for name in wanted:
        tool = _tool_from_registry(ctx, name)
        if tool:
            tools.append(tool)
    return tools


def _llm() -> ChatOpenAI:
    return ChatOpenAI(
        api_key=settings.llm_api_key,
        base_url=settings.llm_base_url,
        model=settings.llm_model,
        temperature=0.1,
    )


def _last_text(result: dict) -> str:
    messages = result.get("messages") or []
    last = messages[-1]
    content = getattr(last, "content", None) or str(last)
    return content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)


def run_specialist_llm(ctx: ToolContext, spec, task: str) -> str:
    from app.agent.subagents import skill_prompt_for

    tools = _allowed_tools(ctx, list(spec.tools))
    if not tools:
        return f"「{spec.label}」当前没有可用工具（权限不足）。"
    prompt = SPECIALIST_SYSTEM.format(
        label=spec.label,
        role_name=ctx.user.get("role_name", ""),
        role=ctx.user.get("role", ""),
    )
    extra = skill_prompt_for(spec, task)
    if extra:
        prompt += "\n\n按以下 Skill 执行：\n" + extra
    agent = create_react_agent(_llm(), tools)
    result = agent.invoke({"messages": [SystemMessage(content=prompt), HumanMessage(content=task)]})
    return _last_text(result)


def _supervisor_tools(ctx: ToolContext) -> list[StructuredTool]:
    from app.agent.subagents import invoke_subagent, visible_subagents

    tools: list[StructuredTool] = []
    for spec in visible_subagents(ctx):

        def _make(n: str, label: str, desc: str):
            def _inner(task: str) -> str:
                return invoke_subagent(ctx, n, task)

            _inner.__name__ = f"call_{n}"
            return _inner

        tools.append(
            StructuredTool.from_function(
                name=f"call_{spec.id}",
                description=f"委派给子智能体「{spec.label}」。{spec.description}",
                args_schema=DelegateArgs,
                func=_make(spec.id, spec.label, spec.description),
            )
        )
    return tools


def run_llm(ctx: ToolContext, message: str) -> str:
    tools = _supervisor_tools(ctx)
    if not tools:
        tools = _allowed_tools(ctx)
    agent = create_react_agent(_llm(), tools)
    result = agent.invoke(
        {
            "messages": [
                SystemMessage(content=SYSTEM + f"\n当前角色：{ctx.user['role_name']} ({ctx.user['role']})"),
                HumanMessage(content=message),
            ]
        }
    )
    return _last_text(result)
