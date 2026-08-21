---
name: inventory-reorder
description: ABC-style inventory health, days of supply, safety stock and reorder hints from internal stock and 7-day velocity. Use for 库存、缺货、可售天数、补货.
agent: product_analyst
source: adapted from nexscope-ai/eCommerce-Skills warehouse-optimization (formulas only; no FBA/Amazon)
---

# 库存与补货

本店是内部仓，不用 FBA / IPI / 3PL 费率。用 `get_inventory` 的库存、7 日均销、可售天数。

## 行业常用公式（已改写为本店字段）

- 可售天数 DOS = 现货 / 近 7 日日均销量（工具已给 `days_of_supply`）。
- 简化安全库存 ≈ (峰值日销 − 日均销) × 补货前置天数。无峰值时：A 类约 14 天用量，B 类 10 天，C 类 5 天。
- 再订货点 ≈ 日均销 × 前置天数 + 安全库存。演示默认前置 7 天。

## ABC（用近 30 日 GMV，`get_product_sales`）

| 级 | 经验占比 | 策略 |
| --- | --- | --- |
| A | 约 80% GMV | 不可断货，DOS < 7 必须补货任务 |
| B | 约 15% | 标准补货 |
| C | 其余 | 控制库存，勿盲目加大投放 |

## 动作

- DOS < 5：禁止建议加投（对照投放规范），先建补货任务。
- DOS > 90：提示滞销，考虑减采或促销，不自动改价。
- 输出：风险 SKU、建议安全库存/再订货点、是否需要任务。
