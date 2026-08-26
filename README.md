# E-Commerce Copilot

品牌内部电商运营 AI 工作台。V1 用模拟仓店数据跑通五角色权限下的「看板 → 追问 → 建议 → 任务 / 审批 → 模拟执行」。

前期决策见 `docs/`（V1：[docs/v1-scope.md](docs/v1-scope.md)，V2：[docs/v2-scope.md](docs/v2-scope.md)）。

## 本地启动

```bash
cp .env.example .env
docker compose up --build postgres redis -d
```

等 Postgres 健康后：

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r apps/api/requirements.txt
set DATABASE_URL=postgresql+psycopg://copilot:copilot@localhost:5432/copilot
python packages/data/seed.py
```

再起后端与前端：

```bash
# api
uvicorn app.main:app --reload --app-dir apps/api --port 8000

# web
cd apps/web
npm install
npm run dev
```

或一键：`docker compose up --build`，然后在 api 容器里跑一次 seed：

```bash
docker compose run --rm api python /packages/data/seed.py
```

打开 http://localhost:3000 。账号见 [docs/v1-scope.md](docs/v1-scope.md)，密码 `demo123`。

主管 `manager@shop.local` 可在左侧「产品库 → 导入」上传 CSV 或手工录入（商品 / 库存 / 订单 / 订单行 / 广告日统计）。先下载模板，预览通过后再写入。手工保存的 SKU 在产品库商品 Tab 按编码查找。

未配置 `LLM_API_KEY` 时，助手走规则编排 + 子智能体 + Tool，看板与审批仍可用。配置 `LANGSMITH_API_KEY` 后，模型编排会同步到 LangSmith。主管可在「平台连接」登记淘宝/京东/抖店/拼多多开放平台应用（需商家授权，不爬虫）。把助手 Tool 接到 Cursor 可用 `python -m app.mcp`（`MCP_TOKEN` 为登录 JWT）。

侧边栏里的流量分析、竞品分析、AI 策略建议、报表中心、操作日志、权限与系统已接上模拟库：流量用广告点击近似访问；策略按库存/毛利/ROAS 规则出一周动作；周报可导出 Markdown；主管可启停账号、改角色。
