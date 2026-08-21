from __future__ import annotations

from app.agent.tools import ToolContext, wrap


def _call(ctx: ToolContext, name: str, **kwargs):
    from app.agent import tools as T

    return wrap(ctx, name, getattr(T, name), **kwargs)


def role_note(ctx: ToolContext) -> str:
    if "data.summary_only" in ctx.permissions:
        return "（管理层视角：以上为汇总口径，未展开订单/用户明细。）"
    return "建议：需要改预算时由投手提交审批，主管确认后才会写入模拟库。"


def run_fallback(ctx: ToolContext, message: str) -> str:
    from app.agent.subagents import run_team_rules

    return run_team_rules(ctx, message)


def run_specialist_rules(ctx: ToolContext, spec, message: str) -> str:
    q = message.strip()
    parts: list[str] = []
    name = spec.id

    if name == "sales_analyst":
        gmv = _call(ctx, "query_gmv", days=1)
        refund = _call(ctx, "query_refund", days=7)
        parts.append(_fmt_gmv(gmv, refund))
        if any(k in q for k in ("订单", "客单")):
            parts.append(_fmt_orders(_call(ctx, "query_orders_summary", days=1)))
    elif name == "product_analyst":
        if any(k in q for k in ("利润", "最差", "毛利", "亏")) or "商品" in q:
            parts.append(_fmt_profit(_call(ctx, "get_product_profit", days=30, limit=10)))
        if any(k in q for k in ("库存", "缺货", "可售", "P-BAT")) or "补货" in q:
            parts.append(_fmt_inv(_call(ctx, "get_inventory", product_id=None, low_days=7)))
        if any(k in q for k in ("差评", "评价", "续航", "耳机")):
            pid = "P-BAT-01" if any(k in q for k in ("耳机", "P-BAT", "续航")) else None
            parts.append(_fmt_reviews(_call(ctx, "get_review_themes", product_id=pid, days=30), pid))
        if not parts:
            parts.append(_fmt_profit(_call(ctx, "get_product_profit", days=30, limit=5)))
            parts.append(_fmt_inv(_call(ctx, "get_inventory", product_id=None, low_days=7)))
    elif name == "ads_analyst":
        ads = _call(ctx, "get_campaign_metrics", days=5, campaign_id=None)
        parts.append(_fmt_ads(ads))
        low = [c for c in ads.get("campaigns", []) if float(c.get("roas") or 0) < 2]
        propose = any(k in q for k in ("下调", "调预算", "提交", "低于", "预算", "怎么调"))
        if propose and low and ctx.allow("ads.propose_budget"):
            c0 = low[0]
            new_b = round(float(c0["daily_budget"]) * 0.7, 2)
            parts.append(
                _fmt_propose(
                    _call(
                        ctx,
                        "propose_budget_change",
                        campaign_id=c0["id"],
                        new_daily_budget=new_b,
                        reason=q[:200],
                    )
                )
            )
        elif low:
            ids = "、".join(c["id"] for c in low[:5])
            parts.append(f"ROAS 低于 2 的计划：{ids}。按投放规范应提交预算下调，需运营主管审批。")
    elif name == "user_analyst":
        parts.append(_fmt_seg(_call(ctx, "get_user_segments")))
        parts.append(_fmt_rfm(_call(ctx, "get_user_rfm")))
    elif name == "knowledge_ops":
        parts.append(_fmt_rag(_call(ctx, "search_ops_knowledge", query=q)))
    elif name == "task_ops":
        if "任务" in q and ("创建" in q or "建" in q) and "审批" not in q:
            t = _call(ctx, "create_task", title=q[:80], description="由助手根据对话创建", priority="high")
            parts.append(f"已创建任务 #{t.get('task_id')}。")
        else:
            parts.append(_fmt_tasks(_call(ctx, "get_task")))
            parts.append(_fmt_approvals(_call(ctx, "list_pending_approvals")))
    elif name == "sql_ops":
        parts.append("只读 SQL 兜底已接入。请给出单条 SELECT，例如：SELECT id, name FROM products LIMIT 10")
    return "\n\n".join(p for p in parts if p)


def _fmt_gmv(gmv: dict, refund: dict) -> str:
    if gmv.get("error"):
        return gmv["error"]
    delta = float(gmv.get("delta_pct") or 0)
    direction = "下降" if delta < 0 else "上升"
    extra = ""
    if gmv.get("by_category"):
        cats = "、".join(f"{c['category']} {float(c['gmv']):.0f}" for c in gmv["by_category"][:4])
        extra = f"\n今日类目 GMV：{cats}"
    rr = refund.get("refund_rate")
    refund_line = f"\n近 7 日退款率：{float(rr)*100:.2f}%。" if rr is not None else ""
    return (
        f"业务日 {gmv['business_date']}：GMV {float(gmv['gmv']):.0f}，"
        f"较 7 日均 {float(gmv['gmv_7d_avg']):.0f} {direction} {abs(delta)*100:.1f}% "
        f"（订单 {gmv['orders']}）。"
        f"{refund_line}{extra}\n"
        "若流量侧点击未同比例下跌，更可能是转化或结构问题，建议结合库存、差评和低效计划一起看。"
    )


def _fmt_orders(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    return f"订单摘要：{data}"


def _fmt_profit(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    lines = ["近 30 日毛利最差商品："]
    for r in data.get("items", [])[:8]:
        lines.append(
            f"- {r['id']} {r['name']}：毛利 {float(r['profit']):.0f}，GMV {float(r['gmv']):.0f}，"
            f"成本 {float(r['cost']):.2f} / 售价 {float(r['price']):.2f}"
        )
    lines.append("负毛利或接近 0 的冲量款应停投或提价，除非主管批准继续冲量。")
    return "\n".join(lines)


def _fmt_inv(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    if not data.get("items"):
        return "未发现 7 日内明显缺货风险。"
    lines = ["库存风险："]
    for r in data["items"][:6]:
        lines.append(
            f"- {r['id']} {r['name']}：库存 {r['stock']}，约可售 {float(r['days_of_supply']):.1f} 天"
        )
    lines.append("按投放规范，可售天数低于 5 天的商品不应加大投放，应先补货。")
    return "\n".join(lines)


def _fmt_reviews(data: dict, pid: str | None) -> str:
    if data.get("error"):
        return data["error"]
    themes = data.get("themes", {})
    top = sorted(themes.items(), key=lambda kv: kv[1]["count"], reverse=True)
    head = f"评价 {data.get('review_count')} 条，差评 {data.get('negative_count')}。"
    if pid:
        head = f"{pid} " + head
    if top and top[0][1]["count"]:
        k, v = top[0]
        head += f" 差评主题最集中在「{k}」（{v['count']} 条，占差评 {v['share']*100:.0f}%）。"
    return head


def _fmt_ads(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    s = data.get("summary") or {}
    lines = [
        f"广告近窗：消耗 {float(s.get('cost') or 0):.0f}，GMV {float(s.get('gmv') or 0):.0f}，"
        f"ROAS {float(s.get('roas') or 0):.2f}。"
    ]
    for c in data.get("campaigns", [])[:6]:
        lines.append(
            f"- {c['id']} {c['name']}：日预算 {float(c['daily_budget']):.0f}，ROAS {float(c['roas']):.2f}"
        )
    return "\n".join(lines)


def _fmt_propose(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    p = data.get("payload") or {}
    return (
        f"已提交审批单 #{data.get('approval_id')}：{p.get('campaign_id')} "
        f"日预算 {p.get('old_budget')} → {p.get('new_budget')}。"
        f"{data.get('message','')}"
    )


def _fmt_seg(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    return (
        "用户分层人数："
        f"新用户 {data.get('new_users')}，高价值 {data.get('high_value')}，"
        f"活跃 {data.get('active')}，沉默 {data.get('silent')}，流失/无单 {data.get('churned')}。"
    )


def _fmt_rfm(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    bits = [f"{s['segment']} {s['users']} 人" for s in data.get("segments", [])]
    return "RFM 分布：" + "，".join(bits)


def _fmt_rag(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    hits = data.get("hits") or []
    if not hits:
        return "知识库未检索到直接条款，建议对照促销审批与优惠券规则原文。"
    lines = ["制度检索："]
    for h in hits[:3]:
        lines.append(f"《{h['title']}》{h['content'][:180]}")
    return "\n".join(lines)


def _fmt_tasks(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    items = data.get("items") or data.get("tasks") or []
    if isinstance(data, dict) and data.get("task"):
        items = [data["task"]]
    if not items:
        return "暂无任务记录。"
    return "任务：" + "；".join(str(t.get("title") or t.get("id")) for t in items[:5])


def _fmt_approvals(data: dict) -> str:
    if data.get("error"):
        return data["error"]
    items = data.get("items") or data.get("approvals") or []
    if not items:
        return "暂无待审批。"
    return f"待审批 {len(items)} 条。"
