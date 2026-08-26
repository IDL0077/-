"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";

type Rule = { id: number; name: string; metric: string; op: string; threshold: number; enabled: boolean };
type Fired = { rule_id: number; name: string; detail: string; level?: string };
type Data = { items: Rule[]; fired: Fired[] };

const METRICS = [
  { id: "gmv_delta_pct", label: "GMV 较 7 日均（小数，如 -0.1）" },
  { id: "inventory_days", label: "库存可售天数" },
  { id: "roas", label: "计划 ROAS" },
];

export default function AlertsPage() {
  const me = useMe();
  const canEdit = me.permissions.includes("approvals.decide");
  const [data, setData] = useState<Data | null>(null);
  const [name, setName] = useState("");
  const [metric, setMetric] = useState("inventory_days");
  const [op, setOp] = useState("lt");
  const [threshold, setThreshold] = useState("5");
  const [error, setError] = useState("");

  function load() {
    api<Data>("/api/alerts")
      .then(setData)
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await api("/api/alerts", {
      method: "POST",
      body: JSON.stringify({ name, metric, op, threshold: Number(threshold), enabled: true }),
    });
    setName("");
    load();
  }

  async function toggle(r: Rule) {
    await api(`/api/alerts/${r.id}`, {
      method: "PATCH",
      body: JSON.stringify({ ...r, enabled: !r.enabled }),
    });
    load();
  }

  async function remove(r: Rule) {
    if (!window.confirm(`删除规则「${r.name}」？`)) return;
    await api(`/api/alerts/${r.id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="预警规则" subtitle="规则命中会出现在工作台洞察。默认三条：GMV 下跌、可售天数、低 ROAS。" />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {data?.fired.length ? (
        <section className="rounded-xl border p-4 text-sm">
          <h2 className="font-semibold">当前命中</h2>
          <ul className="mt-2 space-y-1">
            {data.fired.map((f) => (
              <li key={f.rule_id} className={f.level === "crit" ? "text-red-700" : "text-amber-800"}>
                <span className={`mr-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${f.level === "crit" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                  {f.level === "crit" ? "紧急" : "警告"}
                </span>
                {f.name}：{f.detail}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-sm text-slate-500">当前没有命中的规则。</p>
      )}
      {canEdit ? (
        <form onSubmit={create} className="grid gap-2 rounded-xl border bg-white p-4 text-sm shadow-sm md:grid-cols-5">
          <input className="rounded-lg border px-3 py-2 md:col-span-2" placeholder="规则名称" value={name} onChange={(e) => setName(e.target.value)} />
          <select className="rounded-lg border px-3 py-2" value={metric} onChange={(e) => setMetric(e.target.value)}>
            {METRICS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <select className="rounded-lg border px-3 py-2" value={op} onChange={(e) => setOp(e.target.value)}>
            <option value="lt">小于</option>
            <option value="gt">大于</option>
            <option value="lte">小于等于</option>
            <option value="gte">大于等于</option>
          </select>
          <div className="flex gap-2">
            <input className="w-full rounded-lg border px-3 py-2" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            <button className="rounded-lg bg-blue-600 px-3 py-2 text-white">添加</button>
          </div>
        </form>
      ) : null}
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">规则</th>
              <th className="px-3 py-2 font-medium">指标</th>
              <th className="px-3 py-2 font-medium">阈值</th>
              <th className="px-3 py-2 font-medium">状态</th>
              <th className="px-3 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">{r.name}</td>
                <td className="px-3 py-2 font-mono text-xs">
                  {r.metric} {r.op} {r.threshold}
                </td>
                <td className="px-3 py-2">{r.threshold}</td>
                <td className="px-3 py-2">
                  {canEdit ? (
                    <button type="button" className="text-xs text-blue-700" onClick={() => toggle(r)}>
                      {r.enabled ? "已启用" : "已停用"}
                    </button>
                  ) : r.enabled ? (
                    "启用"
                  ) : (
                    "停用"
                  )}
                </td>
                <td className="px-3 py-2 text-right">
                  {canEdit ? (
                    <button type="button" className="text-xs text-red-700" onClick={() => remove(r)}>
                      删除
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
