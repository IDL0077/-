# 数据模型、指标口径与模拟数据

## ER 概览

员工与买家分表。业务日以 seed 最后一天为「今天」。

### 身份

- `roles(id, code, name)`
- `permissions(id, code, name)`
- `role_permissions(role_id, permission_id)`
- `staff_users(id, email, name, password_hash, role_id, is_active, created_at)`
- `customers(id, gender, age, city, register_date, last_login_at, created_at)`

### 商品与交易

- `products(id, name, category, brand, price, cost, status, created_at)`
- `inventory(product_id PK, stock, reserved_stock, updated_at)`
- `orders(id, customer_id, status, payment_amount, discount_amount, refund_amount, created_at)`
- `order_items(id, order_id, product_id, quantity, unit_price, discount_amount, payment_amount, refund_amount)`
- `reviews(id, customer_id, product_id, rating, content, created_at)`

### 广告与竞品

- `campaigns(id, name, product_id, daily_budget, status, created_at)`
- `campaign_daily_stats(campaign_id, stat_date, impressions, clicks, cost, orders_count, gmv)` 主键 `(campaign_id, stat_date)`
- `competitors(id, name)`
- `competitor_offers(id, competitor_id, product_id, offer_name, price, rating, selling_point, updated_at)`

### 运营闭环

- `tasks(id, title, description, assignee_id, priority, status, source, due_date, created_by, related_product_id, created_at, updated_at)`
- `approvals(id, action_type, payload_json, requester_id, reviewer_id, status, agent_run_id, created_at, reviewed_at, decision_note)`
- `knowledge_documents(id, title, category, content, created_at)`
- `knowledge_chunks(id, document_id, chunk_index, content, embedding vector(1536))`
- `agent_runs(id, user_id, query, status, answer, token_in, token_out, latency_ms, created_at)`
- `agent_spans(id, run_id, name, span_type, input_json, output_json, duration_ms, created_at)`
- `audit_logs(id, user_id, action, resource, detail_json, created_at)`

`orders.status`：`paid` | `shipped` | `completed` | `cancelled` | `refunded`。GMV 计已支付及后续履约状态（`paid` / `shipped` / `completed`）的 `payment_amount`（部分退记在 `refund_amount`，不从 GMV 剔除，退款率单独算）。取消或退款会把占用库存加回。

CSV / 手工导入的订单只写流水，不扣减 `inventory`，避免对账单重导把库存扣两次。履约路径是「订单管理」建单或改状态。库存本身用库存导入或产品库改库存。

## 指标口径

| 指标 | 公式 | 备注 |
| --- | --- | --- |
| GMV | `sum(orders.payment_amount) where status in (paid, shipped, completed)` | 按 `created_at` 的业务日 |
| 订单量 | 上述状态的订单数 | |
| 客单价 | GMV / 订单量 | |
| 退款率 | `sum(refund_amount) / GMV` | 含部分退 |
| 毛利 | `sum(item.payment_amount - item.quantity * product.cost) - 对应退款` | V1 用实付减成本 |
| CTR | clicks / impressions | 广告日表 |
| CPC | cost / clicks | |
| CVR | orders_count / clicks | |
| CPA | cost / orders_count | |
| ROAS | gmv / cost | |
| ROI | (gmv - cost) / cost | 广告口径，非全店毛利 |
| 库存可售天数 | stock / 近 7 日日均销量 | 分母为 0 则视为充足 |
| RFM | R=距最近一次支付天数，F=90 日支付次数，M=90 日实付 | 分层见 seed |

转化率（全店）：当日 paid 订单 / 当日广告点击合计。无独立流量表时用广告点击近似。

## 模拟数据规格

固定随机种子 `42`，可重复生成。

| 实体 | 规模 |
| --- | --- |
| 员工 | 5（每角色 1 人） |
| 商品 | 120，5 个类目：数码、家居、个护、食品、服饰 |
| 买家 | 2500 |
| 时间窗 | 90 个业务日，最后一天 = 今天 |
| 订单 | 约 80～180 / 日，周末略高 |
| 广告计划 | 18 条，绑定高销商品 |
| 评价 | 约 8% 的订单有评价 |
| 竞品 | 3 家，覆盖约 40 个对标商品 |

### 必须写入的异常（Agent 要能归因）

1. **GMV 异常日**：今天（最后一天）全店转化下跌。曝光/点击仍按趋势，但 paid 订单量约为 7 日均的 72%，导致 GMV 低于 7 日均约 18%～25%。
2. **缺货**：`P-BAT-01`（长续航耳机）近 7 日销量高，`stock` 只够 2～3 天。
3. **广告崩盘**：计划 `CAMP-ROAS-LOW` 最近 5 日 ROAS 跌到 1.2～1.8，其余计划多数 > 3。
4. **差评主题**：数码类近 30 日差评里「续航」占比明显高于物流/包装。
5. **利润拖累**：3 个低价冲量商品近 30 日毛利为负或接近 0。

### 用户分层（RFM）

- 高价值：R≤14 且 F≥4 且 M≥800
- 活跃：R≤30 且 F≥2
- 沉默：30 < R ≤ 60
- 流失：R > 60
- 新用户：注册 ≤ 14 天

### 制度文档（RAG）

至少 4 篇：广告投放规范、商品上下架、促销审批、优惠券规则。chunk 按段落切，无 embedding key 时用关键词检索兜底。
