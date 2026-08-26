# V2 范围

V1 是内部模拟工作台。V2 在同一套角色、审批、看板之上，接**商家授权的官方开放接口**、把 Tool 抽成 **MCP**、并用 **LangSmith** 观测 Agent。不做爬虫，不拆 13 个 Agent 进程。

## 本轮已落地（V2.0 底座）

1. **平台连接**（`/integrations`）  
   淘宝开放平台、京东宙斯、抖店、拼多多开放平台。只走官方 OAuth / App Key，密钥不回传前端。未授权时同步会明确失败，不会去爬页面。
2. **MCP**  
   `GET /api/mcp/manifest`、`POST /api/mcp/call` 暴露与助手相同的 Tool（仍按登录人权限过滤）。stdio：`python -m app.mcp`（需 `MCP_TOKEN` 与 API 地址）。
3. **LangSmith**  
   配置 `LANGSMITH_API_KEY` 后，LLM 编排写入 LangSmith；本地 `agent_runs` 仍保留，Trace 页显示外链。

## 下一轮（需商家应用资质）

| 顺序 | 事项 | 说明 |
| --- | --- | --- |
| 1 | 淘宝 / 抖店订单与商品拉取 | 用已保存的 access_token 写入现有 `orders` / `products` 表，幂等 upsert |
| 2 | 广告计划（千川 / 直通车） | 只读同步到 `campaigns` + `campaign_daily_stats`；改预算仍走审批 |
| 3 | 评价同步 | 写入 `reviews`，继续用现有 NLP |
| 4 | 独立 MCP 进程与 Cursor 配置样例 | 从 API 进程拆出，仅 stdio/HTTP MCP |
| 5 | LangSmith 数据集与评测 | 把五角色必走故事做成回归 |

## 明确不做

- 爬虫、非官方抓取、绕过商家授权
- 短视频 / 图片生成、多模型路由
- 把 Text-to-SQL 当主查数路径
