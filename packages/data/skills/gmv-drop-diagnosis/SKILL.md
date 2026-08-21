---
name: gmv-drop-diagnosis
description: Diagnose same-day GMV vs 7-day average using orders, refunds, category mix, stockouts and ads. Use for 今日GMV下降、为什么掉了、异常归因.
agent: sales_analyst
source: original
---

# GMV 下跌归因

数字必须来自工具，禁止编造。业务日以 `query_gmv` 返回的 `business_date` 为准。

## 流程

1. 调 `query_gmv(days=1)`：今日 GMV、订单数、较 7 日均 `delta_pct`、类目结构。
2. 调 `query_refund(days=7)`：排除「退款率骤升」造成的净额错觉。
3. 若跌幅超过 8%，并行请商品子智能体看低库存 / 差评，请广告子智能体看消耗与 ROAS。
4. 结论结构：发生了什么 → 更可能的原因（转化 / 结构 / 投放 / 缺货）→ 建议动作（建任务或审批，不直接改预算）。

## 判断口径

- `|delta_pct| < 5%`：正常波动，不要过度解读。
- 类目 GMV 结构变化大于整体跌幅：优先讲结构，而不是「全店不行」。
- 点击/消耗未同步下跌而 GMV 跌：更像转化或供给问题。
- 管理层只给汇总，不列出订单或用户明细。
