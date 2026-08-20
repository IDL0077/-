#!/bin/sh
set -e
python - <<'PY'
import os, subprocess, sys
import psycopg

url = os.environ.get(
    "DATABASE_URL",
    "postgresql+psycopg://copilot:copilot@postgres:5432/copilot",
).replace("postgresql+psycopg://", "postgresql://")

need_seed = True
try:
    conn = psycopg.connect(url)
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM staff_users")
    need_seed = cur.fetchone()[0] == 0
    conn.close()
except Exception as exc:
    print("db not ready or empty, will seed:", exc)
    need_seed = True

if need_seed:
    print("Seeding simulated merchant data (first boot)...")
    raise SystemExit(subprocess.call([sys.executable, "/packages/data/seed.py"]))
print("Data already present, skip seed.")
PY
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
