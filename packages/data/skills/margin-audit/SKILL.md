---
name: margin-audit
description: Rank worst-profit SKUs and separate true loss-leaders from ads-driven losses. Use for 利润、毛利最差、亏本。
agent: product_analyst
source: original
---

# 毛利体检

使用 `get_product_profit(days=30)`。管理层只保留 Top N 汇总。

## 口径

- 毛利 = 实付 − 数量 × 成本（工具已算 `profit`）。
- 负毛利冲量款：默认建议停投或提价，除非主管明确批准继续冲量。
- 正毛利但广告 ROAS 低：问题在投放，不要先动商品成本。
- 负毛利且仍有广告消耗：商品 + 广告一起说，预算提案交给广告子智能体。

## 输出

最差 SKU 表（ID、毛利、GMV、成本/售价）+ 一条可执行建议（任务或审批，不直接改价）。
