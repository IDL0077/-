"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { field } from "@/components/ui";

type Platform = {
  id: string;
  name: string;
  vendor: string;
  docs_url: string;
  scopes: string[];
  tables: string[];
  hint: string;
  shop_name: string;
  status: string;
  app_key: string;
  secret_set: boolean;
  token_set: boolean;
  last_sync_at: string | null;
  last_error: string;
};

type Log = {
  id: number;
  platform: string;
  status: string;
  message: string;
  created_at: string | null;
};

type Data = {
  platforms: Platform[];
  logs: Log[];
  policy: string;
  can_edit: boolean;
  mcp: { manifest: string; stdio: string; public_url: string };
  langsmith: { enabled: boolean; project: string; configured: boolean };
};

type Draft = { shop_name: string; app_key: string; app_secret: string; code: string; state: string };

const STATUS: Record<string, { label: string; cls: string }> = {
  disconnected: { label: "未连接", cls: "bg-slate-100 text-slate-600" },
  pending_auth: { label: "待授权", cls: "bg-amber-100 text-amber-800" },
  connected: { label: "已授权", cls: "bg-emerald-100 text-emerald-800" },
  error: { label: "异常", cls: "bg-red-100 text-red-700" },
};

function emptyDraft(): Draft {
  return { shop_name: "", app_key: "", app_secret: "", code: "", state: "" };
}

function IntegrationsInner() {
  const search = useSearchParams();
  const [data, setData] = useState<Data | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  function load() {
    api<Data>("/api/integrations")
      .then((d) => {
        setData(d);
        setDrafts((prev) => {
          const next = { ...prev };
          for (const p of d.platforms) {
            const cur = next[p.id] || emptyDraft();
            next[p.id] = {
              ...cur,
              shop_name: cur.shop_name || p.shop_name,
              app_key: cur.app_key || p.app_key,
            };
          }
          const pid = search.get("platform") || "";
          const code = search.get("code") || "";
          const state = search.get("state") || "";
          if (pid && next[pid] && (code || state)) {
            next[pid] = { ...next[pid], code: code || next[pid].code, state: state || next[pid].state };
          }
          return next;
        });
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : "加载失败";
        setError(
          msg === "Not Found"
            ? "后端还没有平台连接接口。请重启 API：uvicorn app.main:app --reload --app-dir apps/api --port 8000"
            : msg,
        );
      });
  }

  useEffect(() => {
    load();
  }, []);

  function patch(id: string, part: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || emptyDraft()), ...part } }));
  }

  async function save(e: FormEvent, id: string) {
    e.preventDefault();
    const d = drafts[id] || emptyDraft();
    setHint("");
    try {
      await api(`/api/integrations/${id}`, {
        method: "PUT",
        body: JSON.stringify({ shop_name: d.shop_name, app_key: d.app_key, app_secret: d.app_secret }),
      });
      patch(id, { app_secret: "" });
      setHint("已保存应用凭证，密钥不会回传到浏览器。");
      load();
    } catch (err) {
      setHint(err instanceof Error ? err.message : "保存失败");
    }
  }

  async function authorize(id: string) {
    setHint("");
    try {
      const out = await api<{ authorize_url: string; state: string; note: string }>(`/api/integrations/${id}/authorize`, {
        method: "POST",
      });
      patch(id, { state: out.state });
      window.open(out.authorize_url, "_blank", "noopener,noreferrer");
      setHint(out.note);
      load();
    } catch (err) {
      setHint(err instanceof Error ? err.message : "发起授权失败");
    }
  }

  async function callback(id: string) {
    const d = drafts[id] || emptyDraft();
    setHint("");
    try {
      await api(`/api/integrations/${id}/callback`, {
        method: "POST",
        body: JSON.stringify({ code: d.code, state: d.state }),
      });
      patch(id, { code: "" });
      setHint("已收下授权码。用开放平台应用换 token 后才能真正拉单。");
      load();
    } catch (err) {
      setHint(err instanceof Error ? err.message : "回写授权码失败");
    }
  }

  async function sync(id: string) {
    setHint("");
    try {
      const out = await api<{ message: string }>(`/api/integrations/${id}/sync`, { method: "POST" });
      setHint(out.message);
      load();
    } catch (err) {
      setHint(err instanceof Error ? err.message : "同步失败");
      load();
    }
  }

  async function disconnect(id: string, name: string) {
    if (!window.confirm(`断开「${name}」？将清除本地保存的密钥与授权码。`)) return;
    setHint("");
    try {
      await api(`/api/integrations/${id}`, { method: "DELETE" });
      patch(id, emptyDraft());
      setHint("已断开。");
      load();
    } catch (err) {
      setHint(err instanceof Error ? err.message : "断开失败");
    }
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载平台连接…</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="平台连接"
        subtitle="只接商家授权的官方开放接口。没有应用资质时可以先登记 App Key，同步会明确拒绝，不会去爬店铺页面。"
      />
      {hint ? <p className="text-sm text-blue-700">{hint}</p> : null}
      <p className="text-sm text-slate-500">{data.policy}</p>
      <div className="grid gap-4 xl:grid-cols-2">
        {data.platforms.map((p) => {
          const d = drafts[p.id] || emptyDraft();
          const st = STATUS[p.status] || STATUS.disconnected;
          return (
            <section key={p.id} className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{p.name}</h2>
                  <p className="text-xs text-slate-400">
                    {p.vendor} · 写入 {p.tables.join(" / ")}
                  </p>
                </div>
                <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{p.hint}</p>
              <p className="mt-1 text-xs text-slate-400">授权范围：{p.scopes.join("、")}</p>
              <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={(e) => save(e, p.id)}>
                <input
                  className={field}
                  placeholder="店铺名称"
                  value={d.shop_name}
                  disabled={!data.can_edit}
                  onChange={(e) => patch(p.id, { shop_name: e.target.value })}
                />
                <input
                  className={field}
                  placeholder="App Key"
                  value={d.app_key}
                  disabled={!data.can_edit}
                  onChange={(e) => patch(p.id, { app_key: e.target.value })}
                />
                <input
                  className={`${field} sm:col-span-2`}
                  type="password"
                  placeholder={p.secret_set ? "已保存 Secret，留空则不改" : "App Secret"}
                  value={d.app_secret}
                  disabled={!data.can_edit}
                  onChange={(e) => patch(p.id, { app_secret: e.target.value })}
                />
                {data.can_edit ? (
                  <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white sm:col-span-2">保存应用</button>
                ) : (
                  <p className="text-xs text-slate-400 sm:col-span-2">管理层只读，改连接请让运营主管操作。</p>
                )}
              </form>
              {p.last_error ? <p className="mt-2 text-xs text-amber-800">{p.last_error}</p> : null}
              {p.last_sync_at ? <p className="mt-1 text-xs text-slate-400">上次同步 {p.last_sync_at}</p> : null}
              {data.can_edit ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => authorize(p.id)}>
                    发起授权
                  </button>
                  <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => sync(p.id)}>
                    同步
                  </button>
                  <button type="button" className="rounded-lg border px-3 py-1.5 text-sm text-red-700" onClick={() => disconnect(p.id, p.name)}>
                    断开
                  </button>
                  <a className="ml-auto self-center text-xs text-blue-700" href={p.docs_url} target="_blank" rel="noreferrer">
                    开放平台文档
                  </a>
                </div>
              ) : (
                <a className="mt-3 inline-block text-xs text-blue-700" href={p.docs_url} target="_blank" rel="noreferrer">
                  开放平台文档
                </a>
              )}
              {data.can_edit ? (
                <div className="mt-3 grid gap-2 border-t pt-3 sm:grid-cols-[1fr_1fr_auto]">
                  <input
                    className={field}
                    placeholder="回调 code"
                    value={d.code}
                    onChange={(e) => patch(p.id, { code: e.target.value })}
                  />
                  <input
                    className={field}
                    placeholder="state"
                    value={d.state}
                    onChange={(e) => patch(p.id, { state: e.target.value })}
                  />
                  <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => callback(p.id)}>
                    回写授权码
                  </button>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
      <section className="rounded-xl border bg-white p-4 text-sm shadow-sm">
        <h2 className="font-semibold">观测与 MCP</h2>
        <p className="mt-1 text-slate-600">
          LangSmith：{data.langsmith.enabled ? `已启用（${data.langsmith.project}）` : data.langsmith.configured ? "已配置密钥，未打开追踪" : "未配置，Trace 只写本地"}
        </p>
        <p className="mt-1 text-slate-600">
          MCP：<code className="text-xs">{data.mcp.stdio}</code>，清单 {data.mcp.manifest}，API {data.mcp.public_url}
        </p>
      </section>
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">同步记录</h2>
        {data.logs.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-400">还没有同步尝试。</p>
        ) : (
          <ul className="divide-y text-sm">
            {data.logs.map((log) => (
              <li key={log.id} className="px-4 py-2">
                <span className="font-medium">{log.platform}</span>
                <span className="mx-2 text-xs text-slate-400">{log.status}</span>
                <span className="text-slate-600">{log.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载平台连接…</div>}>
      <IntegrationsInner />
    </Suspense>
  );
}
