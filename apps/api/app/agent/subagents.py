from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

from app.agent.skills_loader import Skill, load_skills, match_skills, skills_for_agent
from app.agent.tools import TOOL_REGISTRY, ToolContext


@dataclass(frozen=True)
class SubAgentSpec:
    id: str
    label: str
    description: str
    tools: tuple[str, ...]
    keywords: tuple[str, ...]
    perms: tuple[str, ...]


SUBAGENTS: dict[str, SubAgentSpec] = {
    "sales_analyst": SubAgentSpec(
        id="sales_analyst",
        label="销售分析",
        description="看 GMV、订单、退款和类目结构，做当日异常归因。",
        tools=("query_gmv", "query_orders_summary", "query_refund"),
        keywords=("GMV", "gmv", "下降", "为什么", "今天", "订单", "退款", "异常"),
        perms=("orders.read",),
    ),
    "product_analyst": SubAgentSpec(
        id="product_analyst",
        label="商品分析",
        description="看毛利、库存可售天数、差评主题和单品表现。",
        tools=("get_product", "get_product_sales", "get_product_profit", "get_inventory", "get_review_themes"),
        keywords=("利润", "毛利", "最差", "库存", "缺货", "可售", "差评", "评价", "续航", "商品", "耳机", "P-BAT"),
        perms=("products.read", "inventory.read", "reviews.read"),
    ),
    "ads_analyst": SubAgentSpec(
        id="ads_analyst",
        label="广告分析",
        description="看计划 ROAS 与消耗，低效计划只能提交预算审批，不能直接改库。",
        tools=("get_campaign_metrics", "propose_budget_change"),
        keywords=("广告", "投放", "ROAS", "roas", "预算", "计划"),
        perms=("ads.read", "ads.read_summary", "ads.propose_budget"),
    ),
    "user_analyst": SubAgentSpec(
        id="user_analyst",
        label="用户分析",
        description="看新客/活跃/沉默/流失与 RFM 分布；管理层不下钻用户 ID。",
        tools=("get_user_segments", "get_user_rfm"),
        keywords=("用户", "RFM", "rfm", "复购", "流失", "分层"),
        perms=("customers.read",),
    ),
    "knowledge_ops": SubAgentSpec(
        id="knowledge_ops",
        label="制度问答",
        description="检索内部投放、促销、优惠券与审批规范。",
        tools=("search_ops_knowledge",),
        keywords=("满 300", "满300", "优惠券", "活动", "规范", "能不能", "审批制度", "制度"),
        perms=("knowledge.read",),
    ),
    "task_ops": SubAgentSpec(
        id="task_ops",
        label="任务与审批",
        description="创建任务、查看任务、列出待审批。写预算仍走广告子智能体提案。",
        tools=("create_task", "get_task", "list_pending_approvals"),
        keywords=("任务", "待办", "审批单", "待审批"),
        perms=("tasks.create", "tasks.read", "approvals.submit", "approvals.decide"),
    ),
    "sql_ops": SubAgentSpec(
        id="sql_ops",
        label="只读 SQL 兜底",
        description="仅在汇总工具不够时跑受控 SELECT，管理层禁用。",
        tools=("run_readonly_sql",),
        keywords=("SQL", "sql", "SELECT", "select", "自己写查询"),
        perms=("data.detail",),
    ),
}

SUPERVISOR = {
    "id": "orchestrator",
    "label": "运营编排",
    "description": "用户只面对这一个助手。它按问题委派子智能体，再汇总结论与建议。",
}


def _has_any_perm(permissions: set[str] | None, spec: SubAgentSpec) -> bool:
    if permissions is None:
        return True
    return any(p in permissions for p in spec.perms)


def _ctx_perms(ctx: ToolContext | None) -> set[str] | None:
    if ctx is None:
        return None
    return ctx.permissions


def visible_subagents(ctx: ToolContext) -> list[SubAgentSpec]:
    return [s for s in SUBAGENTS.values() if _has_any_perm(ctx.permissions, s)]


def route_subagents(message: str, ctx: ToolContext | None = None) -> list[str]:
    perms = _ctx_perms(ctx)
    hits: list[str] = []
    for spec in SUBAGENTS.values():
        if not _has_any_perm(perms, spec):
            continue
        if any(k in message for k in spec.keywords):
            hits.append(spec.id)
    if "任务" in message and ("创建" in message or "建" in message) and "task_ops" not in hits:
        if _has_any_perm(perms, SUBAGENTS["task_ops"]):
            hits.append("task_ops")
    if not hits:
        fallback = ["sales_analyst", "ads_analyst"]
        if perms is None:
            return fallback
        available = [s.id for s in SUBAGENTS.values() if _has_any_perm(perms, s)]
        return [n for n in fallback if n in available] or available[:2]
    return hits


def team_catalog(permissions: set[str] | None = None) -> dict[str, Any]:
    skills = load_skills()
    agents = []
    for spec in SUBAGENTS.values():
        agents.append(
            {
                "id": spec.id,
                "label": spec.label,
                "description": spec.description,
                "tools": [t for t in spec.tools if t in TOOL_REGISTRY],
                "skills": [s.name for s in skills_for_agent(spec.id)],
                "available": _has_any_perm(permissions, spec),
            }
        )
    return {
        "pattern": "supervisor_subagents_as_tools",
        "supervisor": SUPERVISOR,
        "subagents": agents,
        "skills": [
            {
                "name": s.name,
                "description": s.description,
                "agent": s.agent,
                "source": s.source,
            }
            for s in skills
        ],
        "sources": [
            {
                "name": "LangChain subagents-as-tools",
                "url": "https://docs.langchain.com/oss/python/langchain/multi-agent/subagents",
                "used_for": "主管把子智能体当成工具调用，而不是再开 13 个进程。",
            },
            {
                "name": "nexscope-ai/eCommerce-Skills",
                "url": "https://github.com/nexscope-ai/eCommerce-Skills",
                "used_for": "库存 ABC / 安全库存、ROAS 盈亏平衡的算法骨架；已去掉 Amazon/Google/Meta 绑定。",
            },
            {
                "name": "xagent ecommerce-operations",
                "url": "https://github.com/coffeehc/xagent-docs/blob/main/skills/ecommerce-operations/SKILL.md",
                "used_for": "评价与商品页体检的步骤，不自动改上架。",
            },
        ],
    }


def invoke_subagent(ctx: ToolContext, name: str, task: str) -> str:
    spec = SUBAGENTS.get(name)
    if spec is None:
        return f"未知子智能体 {name}"
    if not _has_any_perm(ctx.permissions, spec):
        return f"当前角色不能使用「{spec.label}」。"
    t0 = time.perf_counter()
    from app.config import settings

    if settings.llm_api_key:
        try:
            from app.agent.graph import run_specialist_llm

            answer = run_specialist_llm(ctx, spec, task)
        except Exception as exc:  # noqa: BLE001
            from app.agent.fallback import run_specialist_rules

            answer = run_specialist_rules(ctx, spec, task) + f"\n\n（{spec.label}模型失败，已改规则分析：{exc}）"
    else:
        from app.agent.fallback import run_specialist_rules

        answer = run_specialist_rules(ctx, spec, task)
    ms = int((time.perf_counter() - t0) * 1000)
    attached = [s.name for s in match_skills(spec.id, task)]
    ctx.record(
        spec.id,
        "subagent",
        {"task": task, "skills": attached},
        {"answer": answer, "label": spec.label, "skills": attached},
        ms,
    )
    return answer


def run_team_rules(ctx: ToolContext, message: str) -> str:
    from app.agent.fallback import role_note

    names = route_subagents(message, ctx)
    parts: list[str] = []
    for name in names:
        spec = SUBAGENTS[name]
        text = invoke_subagent(ctx, name, message)
        if text:
            parts.append(f"【{spec.label}】\n{text}")
    if not parts:
        parts.append("当前角色没有可调用的子智能体。")
    parts.append(role_note(ctx))
    return "\n\n".join(parts)


def delegations_from_spans(spans: list[dict]) -> list[dict[str, Any]]:
    out = []
    for sp in spans:
        if sp.get("span_type") != "subagent":
            continue
        payload = sp.get("output_json") or {}
        inputs = sp.get("input_json") or {}
        out.append(
            {
                "id": sp.get("name"),
                "label": payload.get("label") or sp.get("name"),
                "skills": payload.get("skills") or inputs.get("skills") or [],
                "duration_ms": sp.get("duration_ms"),
            }
        )
    return out


def skill_prompt_for(spec: SubAgentSpec, task: str) -> str:
    skills: list[Skill] = match_skills(spec.id, task)
    if not skills:
        return ""
    return "\n\n".join(s.prompt_block() for s in skills)
