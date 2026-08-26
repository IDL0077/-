"use client";

import { FormEvent, Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { Modal, PageShell, field } from "@/components/ui";

type Camp = { id: string; name: string; product_name: string; daily_budget: number; cost: number; gmv: number; roas: number };
type Ads = { campaigns?: Camp[]; summary?: { cost: number; gmv: number; roas: number } };
type SortKey = "daily_budget" | "cost" | "gmv" | "roas" | "name";

function AdsInner() {
  const me = useMe();
  const { tick } = useRefresh();
  const search = useSearchParams();
  const campaignId = search.get("campaign");
  const [data, setData] = useState<Ads | null>(null);
  const [managed, setManaged] = useState<{ id: string; name: string; status: string; product_id: string; product_name?: string; daily_budget?: number; cost?: number; gmv?: number; roas?: number }[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("roas");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", product_id: "", daily_budget: "" });
  const [createError, setCreateError] = useState("");
  const canCreate = me.permissions.includes("ads.propose_budget") && !me.permissions.includes("data.summary_only");
  const canManage = canCreate;

  function reload() {
    api<Ads>("/api/analyze/ads")
      .then(setData)
      .catch((e) => setError(e.message));
    api<{ items: { id: string; name: string; status: string; product_id: string; product_name?: string; daily_budget?: number; cost?: number; gmv?: number; roas?: number }[] }>("/api/campaigns")
      .then((d) => setManaged(d.items || []))
      .catch(() => setManaged([]));
  }

  useEffect(() => {
    reload();
    api<{ items: { id: string; name: string }[] }>("/api/catalog/products")
      .then((d) => {
        setProducts(d.items);
        setForm((f) => ({ ...f, product_id: f.product_id || d.items[0]?.id || "" }));
      })
      .catch(() => setProducts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.role, tick]);

  const camps = useMemo(() => {
    const byId = new Map<string, Camp>();
    for (const c of data?.campaigns || []) byId.set(c.id, c);
    for (const m of managed) {
      if (!byId.has(m.id)) {
        byId.set(m.id, {
          id: m.id,
          name: m.name,
          product_name: m.product_name || "",
          daily_budget: Number(m.daily_budget || 0),
          cost: Number(m.cost || 0),
          gmv: Number(m.gmv || 0),
          roas: Number(m.roas || 0),
        });
      }
    }
    const list = [...byId.values()];
    list.sort((a, b) => {
      const av = sortKey === "name" ? a.name : Number(a[sortKey] || 0);
      const bv = sortKey === "name" ? b.name : Number(b[sortKey] || 0);
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return list;
  }, [data, managed, sortKey, sortDir]);

  const picked = useMemo(() => camps.find((c) => c.id === campaignId), [camps, campaignId]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  function sortMark(key: SortKey) {
    if (sortKey !== key) return "";
    return sortDir === "asc" ? " ↑" : " ↓";
  }

  async function createCamp(e: FormEvent) {
    e.preventDefault();
    setCreateError("");
    try {
      await api("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          id: form.id.trim(),
          name: form.name.trim(),
          product_id: form.product_id,
          daily_budget: Number(form.daily_budget) || 1,
          status: "active",
        }),
      });
      setCreating(false);
      setForm({ id: "", name: "", product_id: products[0]?.id || "", daily_budget: "" });
      reload();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "创建失败");
    }
  }

  if (error && !data && managed.length === 0) return <div className="p-6 text-red-600">{error}</div>;

  const th = (key: SortKey, label: string) => (
    <th className="cursor-pointer px-3 py-2 font-medium hover:text-blue-700" onClick={() => toggleSort(key)}>
      {label}
      {sortMark(key)}
    </th>
  );

  return (
    <PageShell>
      <PageHeader
        title="广告分析"
        subtitle="点表头对日预算、消耗、GMV、ROAS 升降排序。"
        actions={
          canCreate ? (
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
              新建计划
            </button>
          ) : null
        }
      />
      {picked ? (
        <div className="mb-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-slate-700">
          已定位计划 <span className="font-mono font-semibold">{picked.id}</span> · {picked.name}
        </div>
      ) : null}
      {camps.length ? (
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">计划明细</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                {th("name", "计划")}
                <th className="px-3 py-2 font-medium">商品</th>
                {th("daily_budget", "日预算")}
                {th("cost", "消耗")}
                {th("gmv", "GMV")}
                {th("roas", "ROAS")}
                {canManage ? <th className="px-3 py-2 font-medium"></th> : null}
              </tr>
            </thead>
            <tbody>
              {camps.map((c) => (
                <tr key={c.id} className={`border-t ${c.id === campaignId ? "bg-blue-50" : ""}`}>
                  <td className="px-3 py-2">
                    <div className="font-mono text-[11px] text-slate-400">{c.id}</div>
                    <div>{c.name}</div>
                  </td>
                  <td className="px-3 py-2 text-slate-500">{c.product_name}</td>
                  <td className="px-3 py-2">¥{money(c.daily_budget)}</td>
                  <td className="px-3 py-2">¥{money(c.cost)}</td>
                  <td className="px-3 py-2">¥{money(c.gmv)}</td>
                  <td className={`px-3 py-2 font-semibold ${c.roas < 2 ? "text-red-600" : "text-emerald-700"}`}>{c.roas.toFixed(2)}</td>
                  {canManage ? (
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="text-xs text-blue-700"
                        onClick={async () => {
                          const row = managed.find((m) => m.id === c.id);
                          const next = row?.status === "paused" ? "active" : "paused";
                          try {
                            await api(`/api/campaigns/${c.id}`, { method: "PATCH", body: JSON.stringify({ status: next }) });
                            reload();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "更新失败");
                          }
                        }}
                      >
                        {managed.find((m) => m.id === c.id)?.status === "paused" ? "启用" : "暂停"}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <p className="rounded-xl border bg-white p-4 text-sm text-slate-500 shadow-sm">暂无计划。投手可用右上角新建。</p>
      )}
      <Modal open={creating} title="新建广告计划" onClose={() => setCreating(false)}>
        <form onSubmit={createCamp} className="space-y-2 text-sm">
          <input className={field} placeholder="计划编码（可空，自动生成）" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
          <input className={field} placeholder="计划名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className={field} value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.id})
              </option>
            ))}
          </select>
          <input className={field} placeholder="日预算" value={form.daily_budget} onChange={(e) => setForm({ ...form, daily_budget: e.target.value })} />
          {createError ? <p className="text-red-600">{createError}</p> : null}
          <button className="rounded-lg bg-blue-600 px-3 py-2 text-white">创建</button>
        </form>
      </Modal>
    </PageShell>
  );
}

export default function AdsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载广告分析…</div>}>
      <AdsInner />
    </Suspense>
  );
}
