---
name: ads-roas-optimize
description: Audit internal campaigns vs break-even ROAS and shop policy (ROAS 2.0). Scale or cut budget via approval only. Use for ROAS、预算、计划、投放。
agent: ads_analyst
source: adapted from nexscope-ai/eCommerce-Skills ecommerce-ppc-strategy-planner (ROAS math only; no Google/Meta/TikTok briefs)
---

# 广告 ROAS 优化（店内计划）

不输出外投平台方案（Google / Meta / 抖音）。只用 `get_campaign_metrics` 与商品毛利。

## 盈亏框架

- 毛利率 = (售价 − 成本) / 售价。
- 盈亏平衡 ROAS ≈ 1 / 毛利率。实际投放还要覆盖费用，目标 ROAS 取 `max(2.0, 盈亏平衡 × 1.2)`。
- 店内规范：连续低效 ROAS < 2.0 需提交下调；ROAS > 4.0 且可售天数 > 7 才允许申请上调，单次不超过当前日预算 30%。

## 动作表

| 状态 | 条件 | 建议 |
| --- | --- | --- |
| 削减 | ROAS < 2 | 日预算 × 0.7，走 `propose_budget_change`，禁止声称已改预算 |
| 观察 | 2 ≤ ROAS < 4 | 不改预算，给创意/定向检查建议 |
| 放量 | ROAS ≥ 4 且库存 DOS > 7 | 可申请上调 ≤ 30%，仍要审批 |
| 停投倾向 | 负毛利商品仍在烧预算 | 先停投建议 + 商品子智能体，不直接关停计划 |

## 输出

计划 ID、消耗、ROAS、对照阈值、建议新预算、是否已生成审批单。缺权限时说明要投手或主管。
