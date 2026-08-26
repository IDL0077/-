"""MCP tool manifest: same registry as the in-process assistant."""

from __future__ import annotations

from typing import Any

from app.agent.graph import ARG_MODELS
from app.agent.tools import TOOL_REGISTRY

DESCRIPTIONS = {
    "get_product": "按编码查商品基础信息",
    "get_product_sales": "商品销量与 GMV",
    "get_product_profit": "毛利排行",
    "get_inventory": "库存与可售天数",
    "query_gmv": "区间 GMV 与 7 日均对比",
    "query_orders_summary": "订单量、客单价、状态分布",
    "query_refund": "退款额与退款率",
    "get_user_segments": "RFM 分层人数",
    "get_user_rfm": "RFM 分布",
    "get_campaign_metrics": "广告计划指标",
    "propose_budget_change": "提交预算调整审批，不直接改库",
    "search_ops_knowledge": "检索内部制度",
    "create_task": "新建运营任务",
    "get_task": "查询任务",
    "list_pending_approvals": "待审批列表",
    "get_review_themes": "评价主题",
    "run_readonly_sql": "受控只读 SQL 兜底",
}


def json_schema_for(name: str) -> dict[str, Any]:
    model = ARG_MODELS.get(name)
    if not model:
        return {"type": "object", "properties": {}}
    schema = model.model_json_schema()
    schema.pop("title", None)
    return schema


def mcp_tools() -> list[dict[str, Any]]:
    items = []
    for name, meta in TOOL_REGISTRY.items():
        items.append(
            {
                "name": name,
                "description": DESCRIPTIONS.get(name, name),
                "inputSchema": json_schema_for(name),
                "required_permission": meta["perm"],
            }
        )
    return items
