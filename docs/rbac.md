# 五角色 RBAC 矩阵

角色是人的权限和默认视角，不是五个 Agent。全员共用一个 Orchestrator，Tool 按权限过滤。

## 角色

| code | 名称 | 默认视角 |
| --- | --- | --- |
| operator | 运营专员 | 商品 / 订单 / 活动，提问与建任务 |
| product_manager | 商品经理 | 销量、毛利、库存可售天数、评价 |
| ads_specialist | 广告投手 | 消耗与 ROAS，提交预算方案 |
| ops_manager | 运营主管 | GMV / 毛利 / ROI / 团队任务与审批 |
| executive | 管理层 | 只读汇总，「为什么 / 投哪个」 |

## 权限码

| code | 含义 |
| --- | --- |
| dashboard.view | 看看板 |
| products.read | 商品与毛利 |
| orders.read | 订单与 GMV |
| customers.read | 用户分群 / RFM；客户开发线索 |
| inventory.read | 库存 |
| reviews.read | 评价 |
| ads.read | 广告指标 |
| ads.read_summary | 广告汇总（无计划明细） |
| ads.propose_budget | 提交预算调整 |
| ads.execute_budget | 审批通过后改预算 |
| tasks.create | 建任务 |
| tasks.read | 看任务 |
| approvals.submit | 提交审批 |
| approvals.decide | 批准 / 驳回 |
| agent.chat | 使用助手 |
| knowledge.read | RAG 制度 |
| traces.read | 看自己的 Trace |
| traces.read_all | 看全部 Trace |
| data.detail | 允许下钻 SKU / 订单明细 |
| data.summary_only | 只允许汇总口径 |
| data.import | 产品库内手工 / CSV 导入 |

主管与管理层可打开「权限与系统」看角色矩阵；仅主管能启停账号或改角色（不能停用自己或最后一名主管）。

## 矩阵

- `Y`：有
- `-`：无

| 权限 | 专员 | 商品经理 | 投手 | 主管 | 管理层 |
| --- | --- | --- | --- | --- | --- |
| dashboard.view | Y | Y | Y | Y | Y |
| products.read | Y | Y | Y | Y | Y |
| orders.read | Y | Y | Y | Y | Y |
| customers.read | Y | Y | - | Y | Y |
| inventory.read | Y | Y | - | Y | Y |
| reviews.read | Y | Y | - | Y | Y |
| ads.read | Y | - | Y | Y | - |
| ads.read_summary | Y | Y | Y | Y | Y |
| ads.propose_budget | - | - | Y | Y | - |
| ads.execute_budget | - | - | - | Y | - |
| tasks.create | Y | Y | Y | Y | - |
| tasks.read | Y | Y | Y | Y | Y |
| approvals.submit | - | - | Y | Y | - |
| approvals.decide | - | - | - | Y | - |
| agent.chat | Y | Y | Y | Y | Y |
| knowledge.read | Y | Y | Y | Y | Y |
| traces.read | Y | Y | Y | Y | Y |
| traces.read_all | - | - | - | Y | - |
| data.detail | Y | Y | Y | Y | - |
| data.summary_only | - | - | - | - | Y |
| data.import | - | - | - | Y | - |

## 行为约定

- 权限不足时 Agent 必须明确说明「需要主管审批 / 当前角色不能下钻」，禁止静默失败。
- 管理层问题一律走汇总 Tool，不返回订单行或用户 PII。
- REST 列表对 `data.summary_only` 返回空 `items`（订单、产品库成本、CRM、报价、评论文本）；看板 / 销售 / 广告汇总仍可用。
- 预算调整只能由 `propose_budget_change` 生成待审批单；`execute` 仅在主管批准后由系统调用，模型不能直接改库。工作台「新建计划」由投手/主管直接写入，暂停/启用同样需要 `ads.propose_budget`。
