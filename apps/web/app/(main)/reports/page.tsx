"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { Donut, TrendChart } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";

type Report = {
  business_date: string;
  narrative: string;
  markdown: string;
  kpis: {
    gmv_today: number;
    gmv_mtd: number;
    profit_mtd: number;
    gmv_delta_pct: number;
    ad_roas: number;
    ad_cost_today: number;
    refund_rate: number;
    orders_today?: number;
  };
  trend: { date: string; gmv: number; orders: number }[];
  categories: { category: string; gmv: number }[];
  rank: { id: string; name: string; gmv: number }[];
  inventory: { id: string; name: string; stock: number; days: number }[];
  campaigns: { id: string; name: string; roas: number; cost: number }[];
  actions: { priority: string; title: string; action: string }[];
};

export default function ReportsPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Report>("/api/analyze/report")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  function download() {
    if (!data) return;
    const blob = new Blob([data.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `经营周报-${data.business_date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载报表…</div>;

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="报表中心" subtitle={`截至业务日 ${data.business_date} 的经营周报，可导出 Markdown。`} />
        <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={download}>
          导出周报
        </button>
      </div>
      <p className="rounded-xl border bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">{data.narrative}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">本月 GMV</div>
          <div className="mt-1 text-xl font-semibold">¥{money(data.kpis.gmv_mtd)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">本月毛利</div>
          <div className="mt-1 text-xl font-semibold">¥{money(data.kpis.profit_mtd)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">广告 ROAS</div>
          <div className="mt-1 text-xl font-semibold">{data.kpis.ad_roas.toFixed(2)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">退款率</div>
          <div className="mt-1 text-xl font-semibold">{(data.kpis.refund_rate * 100).toFixed(2)}%</div>
        </div>
      </div>
      <section className="rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold">近 7 日销售</h2>
        <TrendChart rows={data.trend} />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold">今日类目</h2>
          <Donut items={data.categories.map((c) => ({ label: c.category, value: c.gmv }))} />
        </section>
        <section className="rounded-xl border bg-white p-4 text-sm shadow-sm">
          <h2 className="mb-2 text-sm font-semibold">本周建议</h2>
          <ul className="space-y-2">
            {data.actions.map((a, i) => (
              <li key={i}>
                <span className="mr-2 text-xs text-slate-400">{a.priority}</span>
                {a.title}
              </li>
            ))}
          </ul>
        </section>
      </div>
      {data.rank.length ? (
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">近 7 日商品贡献</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">商品</th>
                <th className="px-3 py-2 font-medium">GMV</th>
              </tr>
            </thead>
            <tbody>
              {data.rank.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2">¥{money(r.gmv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {data.inventory.length ? (
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">库存预警</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">SKU</th>
                <th className="px-3 py-2 font-medium">库存</th>
                <th className="px-3 py-2 font-medium">可售天数</th>
              </tr>
            </thead>
            <tbody>
              {data.inventory.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-2">
                    {r.name} <span className="font-mono text-[11px] text-slate-400">{r.id}</span>
                  </td>
                  <td className="px-3 py-2">{r.stock}</td>
                  <td className={`px-3 py-2 ${r.days <= 5 ? "font-semibold text-red-600" : ""}`}>{r.days}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {data.campaigns.length ? (
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">投放效率</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">计划</th>
                <th className="px-3 py-2 font-medium">消耗</th>
                <th className="px-3 py-2 font-medium">ROAS</th>
              </tr>
            </thead>
            <tbody>
              {data.campaigns.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="px-3 py-2">
                    {c.name} <span className="font-mono text-[11px] text-slate-400">{c.id}</span>
                  </td>
                  <td className="px-3 py-2">¥{money(c.cost)}</td>
                  <td className={`px-3 py-2 ${c.roas < 2 ? "font-semibold text-red-600" : ""}`}>{c.roas.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
