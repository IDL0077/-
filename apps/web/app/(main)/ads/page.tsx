"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";

type Camp = { id: string; name: string; product_name: string; daily_budget: number; cost: number; gmv: number; roas: number };
type Ads = { campaigns?: Camp[]; summary?: { cost: number; gmv: number; roas: number } };

function AdsInner() {
  const me = useMe();
  const { tick } = useRefresh();
  const search = useSearchParams();
  const campaignId = search.get("campaign");
  const [data, setData] = useState<Ads | null>(null);
  const [managed, setManaged] = useState<{ id: string; name: string; status: string; product_id: string }[]>([]);
  const [error, setError] = useState("");
  const canManage = me.permissions.includes("ads.propose_budget");

  useEffect(() => {
    api<Ads>("/api/analyze/ads")
      .then(setData)
      .catch((e) => setError(e.message));
    if (canManage) {
      api<{ items: { id: string; name: string; status: string; product_id: string }[] }>("/api/campaigns")
        .then((d) => setManaged(d.items || []))
        .catch(() => setManaged([]));
    }
  }, [me.role, tick]);

  const camps = data?.campaigns || [];
  const cost = data?.summary?.cost ?? camps.reduce((s, c) => s + c.cost, 0);
  const gmv = data?.summary?.gmv ?? camps.reduce((s, c) => s + c.gmv, 0);
  const roas = data?.summary?.roas ?? (cost ? gmv / cost : 0);
  const picked = useMemo(() => camps.find((c) => c.id === campaignId), [camps, campaignId]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载广告分析…</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="广告分析"
        subtitle="近 5 日计划效率。改预算走审批。投手可暂停/启用计划，或新建计划（新计划暂无日统计）。"
      />
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">消耗</div>
          <div className="mt-1 text-xl font-semibold">¥{money(cost)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">带来 GMV</div>
          <div className="mt-1 text-xl font-semibold">¥{money(gmv)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">ROAS</div>
          <div className={`mt-1 text-xl font-semibold ${roas < 2 ? "text-red-600" : "text-emerald-700"}`}>
            {roas.toFixed(2)}
          </div>
        </div>
      </div>
      {picked ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-slate-700">
          已定位计划 <span className="font-mono font-semibold">{picked.id}</span> · {picked.name}
          {" · "}ROAS {picked.roas.toFixed(2)} · 消耗 ¥{money(picked.cost)}
        </div>
      ) : null}
      {camps.length ? (
        <section id="campaigns" className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">计划明细（ROAS 由低到高）</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">计划</th>
                <th className="px-3 py-2 font-medium">商品</th>
                <th className="px-3 py-2 font-medium">日预算</th>
                <th className="px-3 py-2 font-medium">消耗</th>
                <th className="px-3 py-2 font-medium">GMV</th>
                <th className="px-3 py-2 font-medium">ROAS</th>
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
                  <td className={`px-3 py-2 font-semibold ${c.roas < 2 ? "text-red-600" : "text-emerald-700"}`}>
                    {c.roas.toFixed(2)}
                  </td>
                  {canManage ? (
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="text-xs text-blue-700"
                        onClick={async () => {
                          const row = managed.find((m) => m.id === c.id);
                          const next = row?.status === "paused" ? "active" : "paused";
                          await api(`/api/campaigns/${c.id}`, { method: "PATCH", body: JSON.stringify({ status: next }) });
                          api<{ items: { id: string; name: string; status: string; product_id: string }[] }>("/api/campaigns").then((d) => setManaged(d.items || []));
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
        <p className="rounded-xl border bg-white p-4 text-sm text-slate-500 shadow-sm">
          当前身份只看投放汇总，不下钻计划行。需要改预算请让投手提报、主管审批。
        </p>
      )}
      {canManage && managed.length ? (
        <p className="text-xs text-slate-500">暂停只改计划状态，不改日预算；预算仍须审批。</p>
      ) : null}
    </div>
  );
}

export default function AdsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载广告分析…</div>}>
      <AdsInner />
    </Suspense>
  );
}
