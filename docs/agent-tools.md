# Orchestrator、子智能体、Skill 与审批流

用户只面对一个运营助手。底层是 **Supervisor（编排）+ 子智能体当工具**（LangChain 2026 推荐模式），不是 13 个独立进程。

## 节点

1. `load_context`：写入员工、角色、权限列表
2. Supervisor 按问题委派子智能体（无 LLM 时用关键词路由）
3. 子智能体只绑定本域 Tool，并加载对应 Skill
4. Tool 执行记 span；子智能体调用记 `span_type=subagent`
5. Supervisor 综合：结论 + 建议 + 数据依据
6. 若存在写操作提案 → `interrupt` 等人审
7. `execute`：仅审批通过后跑执行 Tool
8. 结束：落 `agent_runs` / `agent_spans`

```text
用户 → Orchestrator（Supervisor）
          ├─ sales_analyst
          ├─ product_analyst
          ├─ ads_analyst
          ├─ user_analyst
          ├─ knowledge_ops
          └─ sql_ops（只读 SELECT 兜底）
                ↓
         AnalyzeAndRecommend
                ↓
    只读 ──────────────→ End
    需写入 → InterruptForApproval
```

子智能体与 Skill 目录见前端 `/agents`，或 `GET /api/agent/team`。Skill 文件在 `packages/data/skills/*/SKILL.md`。

公开电商 Skill 多为 Amazon / Shopify / Google Ads 绑定，本仓库只吸收其中的通用算法（ABC、安全库存、盈亏平衡 ROAS），改写成内部店铺口径。来源：

- [LangChain subagents-as-tools](https://docs.langchain.com/oss/python/langchain/multi-agent/subagents)
- [nexscope-ai/eCommerce-Skills](https://github.com/nexscope-ai/eCommerce-Skills)（warehouse-optimization、ecommerce-ppc-strategy-planner）
- [ecommerce-operations SKILL](https://github.com/coffeehc/xagent-docs/blob/main/skills/ecommerce-operations/SKILL.md)

## V1 Tool 清单

每个 Tool 声明 `required_permission`。无权限则返回错误文案，不执行 SQL。

### 商品

| name | 权限 | 作用 |
| --- | --- | --- |
| get_product | products.read | 商品基础信息 |
| get_product_sales | products.read | 销量 / GMV 按日或汇总 |
| get_product_profit | products.read | 毛利排行 |
| get_inventory | inventory.read | 库存与可售天数 |

### 订单

| name | 权限 | 作用 |
| --- | --- | --- |
| query_gmv | orders.read | 今日 / 区间 GMV、对比 7 日均 |
| query_orders_summary | orders.read | 订单量、客单价、状态分布 |
| query_refund | orders.read | 退款额与退款率 |

管理层仅 `data.summary_only` 时，以上 Tool 只返回汇总，不下钻 `product_id` 列表超过 Top N。

### 用户

| name | 权限 | 作用 |
| --- | --- | --- |
| get_user_segments | customers.read | 新/活/沉默/流失/高价值人数 |
| get_user_rfm | customers.read | RFM 分布；管理层不返回 customer_id |

### 广告

| name | 权限 | 作用 |
| --- | --- | --- |
| get_campaign_metrics | ads.read 或 ads.read_summary | 计划指标；summary 只给合计 |
| propose_budget_change | ads.propose_budget | 生成审批单，不改 `daily_budget` |

### 知识 / 任务 / 审批

| name | 权限 | 作用 |
| --- | --- | --- |
| search_ops_knowledge | knowledge.read | 有 embedding 时用向量检索，否则关键词 |
| create_task | tasks.create | 建任务 |
| get_task | tasks.read | 查任务 |
| list_pending_approvals | approvals.decide 或 submit | 投手看自己的，主管看全部 pending |
| run_readonly_sql | data.detail | 受控 SELECT，管理层禁用 |

执行层（禁止模型直接绑定）：

- `apply_campaign_budget`：由审批通过回调调用（主管 `approvals.decide`），模型不能直接改预算

## Text-to-SQL 兜底（非主路径）

`run_readonly_sql`：

- 仅 `SELECT`
- 禁止多语句、禁止系统表
- 行数上限 200
- 仍校验角色权限（管理层禁用）
- 记录 SQL 到 span

## Human-in-the-loop

1. `propose_budget_change` 插入 `approvals(status=pending, action_type=campaign_budget)`。
2. Graph 对「需要写入」的轮次 `interrupt`，前端展示方案并跳转审批页。
3. 主管在审批中心批准 → 执行 `apply_campaign_budget` → `audit_logs`。
4. 驳回 → 不改库，写 `decision_note`。

审批单以数据库为准。LangGraph interrupt 仍是进程内 MemorySaver；重启后未处理的审批继续在审批中心处理。
