# E-Commerce Copilot

品牌内部电商运营 AI 工作台。V1 用模拟仓店数据跑通五角色权限下的「看板 → 追问 → 建议 → 任务 / 审批 → 模拟执行」。

前期决策见 `docs/`。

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

未配置 `LLM_API_KEY` 时，助手走规则路由 + Tool，看板与审批仍可用。
