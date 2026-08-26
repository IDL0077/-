from __future__ import annotations

import time
from contextvars import ContextVar
from typing import Any, Optional, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from app.agent.fallback import run_fallback
from app.agent.graph import run_llm
from app.agent.subagents import delegations_from_spans
from app.agent.tools import ToolContext, new_run_id, persist_run
from app.config import settings
from app.observability.langsmith import tracing_scope

_CTX: ContextVar[ToolContext] = ContextVar("tool_ctx")


class OrchState(TypedDict, total=False):
    message: str
    answer: str
    approval_id: Optional[int]
    decision: Optional[str]


_checkpointer = MemorySaver()


def _build():
    def run_node(state: OrchState) -> dict:
        ctx = _CTX.get()
        msg = state["message"]
        with tracing_scope(ctx.run_id) as ls_url:
            ctx.langsmith_url = ls_url
            if settings.llm_api_key:
                try:
                    answer = run_llm(ctx, msg)
                except Exception as exc:  # noqa: BLE001
                    answer = run_fallback(ctx, msg) + f"\n\n（模型调用失败，已改用规则分析：{exc}）"
            else:
                answer = run_fallback(ctx, msg)
        return {"answer": answer, "approval_id": ctx.pending_approval_id}

    def maybe_interrupt(state: OrchState) -> dict:
        if not state.get("approval_id"):
            return {}
        decision = interrupt(
            {
                "approval_id": state["approval_id"],
                "note": "预算变更已写入审批单，请主管在审批页处理。数据库为准。",
            }
        )
        return {"decision": decision}

    g = StateGraph(OrchState)
    g.add_node("load_and_run", run_node)
    g.add_node("human_approval", maybe_interrupt)
    g.add_edge(START, "load_and_run")
    g.add_edge("load_and_run", "human_approval")
    g.add_edge("human_approval", END)
    return g.compile(checkpointer=_checkpointer)


GRAPH = _build()


def run_orchestrator(db, user: dict, message: str, thread_id: str | None = None) -> dict[str, Any]:
    ctx = ToolContext(db=db, user=user, run_id=new_run_id())
    token = _CTX.set(ctx)
    t0 = time.perf_counter()
    tid = thread_id or ctx.run_id
    config = {"configurable": {"thread_id": tid}}
    try:
        try:
            result = GRAPH.invoke({"message": message}, config=config)
        except Exception as exc:
            if "Interrupt" not in type(exc).__name__:
                raise
            snap = GRAPH.get_state(config)
            result = dict(snap.values) if snap and snap.values else {}
            if not result.get("answer"):
                result["answer"] = ctx.spans and run_fallback(ctx, message) or ""
                if ctx.spans:
                    # tools already ran; keep existing answer if checkpoint has it
                    pass
                if not result.get("answer"):
                    result["answer"] = "已生成审批单，请主管在审批页处理。"
        answer = result.get("answer") if isinstance(result, dict) else str(result)
        pending = ctx.pending_approval_id
        status = "interrupted" if pending else "completed"
        latency = int((time.perf_counter() - t0) * 1000)
        persist_run(ctx, message, answer or "", status, latency)
        return {
            "run_id": ctx.run_id,
            "thread_id": tid,
            "answer": answer,
            "spans": ctx.spans,
            "pending_approval_id": pending,
            "interrupted": bool(pending),
            "latency_ms": latency,
            "mode": "llm-supervisor" if settings.llm_api_key else "rules-supervisor",
            "delegations": delegations_from_spans(ctx.spans),
            "langsmith_url": ctx.langsmith_url,
        }
    finally:
        _CTX.reset(token)
