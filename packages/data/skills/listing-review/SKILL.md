---
name: listing-review
description: Turn review themes and product facts into listing/ops actions. Use for 差评、评价、续航、标题、卖点。
agent: product_analyst
source: adapted from coffeehc/xagent-docs ecommerce-operations (workflow only; no marketplace copy automation)
---

# 评价与商品页体检

不做平台上架、不改商品库。用 `get_product`、`get_review_themes`、必要时 `get_inventory`。

## 流程

1. 先看差评量与主题占比（如续航、异味、尺码）。
2. 对照商品卖点：主图/标题是否承诺了做不到的点。
3. 区分客服口径 vs 内部动作：补货、改素材、建任务、停投。
4. 若主题集中且 DOS 低，说明「差评 + 缺货」会放大 GMV 下跌，交给销售/广告子智能体交叉验证。

## 输出

- 证据：评价条数、差评主题、示例 SKU。
- 对内建议：改哪类素材、是否需要质检/补货任务。
- 不编造未检索到的差评原文。
