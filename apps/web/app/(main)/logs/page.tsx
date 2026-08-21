"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { PageHeader } from "@/components/PageHeader";

type Log = {
  id: number;
  action: string;
  resource: string;
  detail_json: unknown;
  created_at: string;
  user_name: string | null;
  user_email: string | null;
};
type Payload = { items: Log[]; actions: string[]; resources: string[]; scope: string };

const ACTION_LABEL: Record<string, string> = {
  approve: "批准审批",
  reject: "驳回审批",
  csv_import: "CSV 导入",
  update_staff: "改员工账号",
};

export default function LogsPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [resource, setResource] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Log | null>(null);

  function load(next = { action, resource, q }) {
    const params = new URLSearchParams();
    if (next.action) params.set("action", next.action);
    if (next.resource) params.set("resource", next.resource);
    if (next.q.trim()) params.set("q", next.q.trim());
    const qs = params.toString();
    api<Payload>(`/api/logs${qs ? `?${qs}` : ""}`)
      .then((d) => {
        setData(d);
        setPicked((cur) => (cur ? d.items.find((x) => x.id === cur.id) || null : null));
      })
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.role, tick]);

  function search(e: FormEvent) {
    e.preventDefault();
    load();
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载操作日志…</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="操作日志"
        subtitle={
          data.scope === "all"
            ? "审批、导入、账号变更写入 audit_logs，可按动作和资源筛选。"
            : "当前身份只能看自己相关的流水。主管可看全部。"
        }
      />
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <select className="rounded-lg border bg-white px-3 py-2 text-sm" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">全部动作</option>
          {data.actions.map((a) => (
            <option key={a} value={a}>
              {ACTION_LABEL[a] || a}
            </option>
          ))}
        </select>
        <select className="rounded-lg border bg-white px-3 py-2 text-sm" value={resource} onChange={(e) => setResource(e.target.value)}>
          <option value="">全部资源</option>
          {data.resources.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <input className="rounded-lg border bg-white px-3 py-2 text-sm" placeholder="搜索动作 / 人 / 详情" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">筛选</button>
      </form>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">时间</th>
                <th className="px-3 py-2 font-medium">操作人</th>
                <th className="px-3 py-2 font-medium">动作</th>
                <th className="px-3 py-2 font-medium">资源</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr
                  key={r.id}
                  className={`cursor-pointer border-t ${picked?.id === r.id ? "bg-blue-50" : "hover:bg-slate-50"}`}
                  onClick={() => setPicked(r)}
                >
                  <td className="px-3 py-2 text-slate-500">{String(r.created_at).replace("T", " ").slice(0, 19)}</td>
                  <td className="px-3 py-2">{r.user_name || "系统"}</td>
                  <td className="px-3 py-2">{ACTION_LABEL[r.action] || r.action}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.resource}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.items.length === 0 ? <p className="p-4 text-sm text-slate-400">还没有流水。审批或导入之后会出现。</p> : null}
        </section>
        <aside className="rounded-xl border bg-white p-4 text-sm shadow-sm">
          {picked ? (
            <>
              <div className="font-semibold">#{picked.id} {ACTION_LABEL[picked.action] || picked.action}</div>
              <p className="mt-1 text-xs text-slate-500">
                {picked.user_name} · {picked.resource} · {String(picked.created_at).replace("T", " ").slice(0, 19)}
              </p>
              <pre className="mt-3 max-h-[420px] overflow-auto rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
                {JSON.stringify(picked.detail_json, null, 2)}
              </pre>
            </>
          ) : (
            <p className="text-slate-500">点一行看详情 JSON。</p>
          )}
        </aside>
      </div>
    </div>
  );
}
