# Orchestrator、Tool 与审批流

V1 用户只面对一个 LangGraph Orchestrator。商品/用户/广告分析都是 Tool，不是独立 Agent。

## 节点

1. `load_context`：写入员工、角色、权限列表
2. `intent`：只读分析 / 建任务 / 要写数据 / 制度问答（可与 planner 合并）
3. `agent_loop`：模型绑定当前角色允许的 Tool，循环调用
4. `tools`：执行 Tool，记 span（name、输入、输出、耗时、SQL）
5. `synthesize`：结论 + 建议 + 数据依据
6. 若存在写操作提案 → `interrupt` 等人审
7. `execute`：仅审批通过后跑执行 Tool
8. 结束：落 `agent_runs` / `agent_spans`

```text
Start → LoadRoleAndPermissions → AgentLoop ⇄ Tools
                                      ↓
                              AnalyzeAndRecommend
                                      ↓
                         只读 ──────────────→ End
                         需写入 → InterruptForApproval
                                      ↓ 批准
                                 ExecutionTools → End
                                      ↓ 驳回
                                     End
```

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
| search_ops_knowledge | knowledge.read | RAG / 关键词检索制度 |
| create_task | tasks.create | 建任务 |
| get_task | tasks.read | 查任务 |
| submit_approval | approvals.submit | 显式提交（预算提案也可内部调用） |
| list_pending_approvals | approvals.decide 或 submit | 投手看自己的，主管看全部 pending |

执行层（禁止模型直接绑定）：

- `apply_campaign_budget`：要求 `ads.execute_budget`，只由审批通过回调调用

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
3. 主管批准 → API `resume` → 执行 `apply_campaign_budget` → `audit_logs`。
4. 驳回 → 不改库，写 `decision_note`。

会话状态存 Redis（LangGraph checkpointer），审批单以数据库为准，避免只靠内存 interrupt。
