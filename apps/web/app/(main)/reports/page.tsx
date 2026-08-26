"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { Donut, HBar, TrendChart } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";
import { PageShell, Tabs } from "@/components/ui";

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
  const [tab, setTab] = useState("overview");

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
    <PageShell>
      <PageHeader
        title="报表中心"
        subtitle={`截至业务日 ${data.business_date}。点分类看对应图表。`}
        actions={
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={download}>
            导出周报
          </button>
        }
      />
      <div className="mb-3 shrink-0">
        <Tabs
          items={[
            { id: "overview", label: "总览" },
            { id: "sales", label: "销售" },
            { id: "category", label: "类目" },
            { id: "product", label: "商品" },
            { id: "inventory", label: "库存" },
            { id: "ads", label: "投放" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {tab === "overview" ? (
        <div className="space-y-3">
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
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-xl border bg-white p-4 shadow-sm">
              <h2 className="mb-2 text-sm font-semibold">近 7 日销售</h2>
              <TrendChart rows={data.trend} />
            </section>
            <section className="rounded-xl border bg-white p-4 text-sm shadow-sm">
              <h2 className="mb-2 text-sm font-semibold">本周建议</h2>
              <ul className="space-y-2">
                {data.actions.map((a, i) => (
                  <li key={i}>
                    <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] ${a.priority === "high" ? "bg-red-50 text-red-700" : a.priority === "medium" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                      {a.priority}
                    </span>
                    {a.title}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : null}
      {tab === "sales" ? (
        <section className="rounded-xl border bg-white shadow-sm">
          <div className="border-b px-4 py-3 text-sm font-semibold">近 7 日销售趋势</div>
          <div className="p-4">
            <TrendChart rows={data.trend} />
          </div>
        </section>
      ) : null}
      {tab === "category" ? (
        <section className="rounded-xl border bg-white shadow-sm">
          <div className="border-b px-4 py-3 text-sm font-semibold">今日类目构成</div>
          <div className="p-4">
            <Donut items={data.categories.map((c) => ({ label: c.category, value: c.gmv }))} />
          </div>
        </section>
      ) : null}
      {tab === "product" ? (
        <section className="rounded-xl border bg-white shadow-sm">
          <div className="border-b px-4 py-3 text-sm font-semibold">近 7 日商品贡献</div>
          <div className="p-4">
            <HBar items={data.rank.slice(0, 10).map((r) => ({ label: r.name, value: r.gmv }))} format={(n) => `¥${money(n)}`} />
          </div>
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
      {tab === "inventory" ? (
        <section className="rounded-xl border bg-white shadow-sm">
          <div className="border-b px-4 py-3 text-sm font-semibold">库存预警</div>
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
      {tab === "ads" ? (
        <section className="rounded-xl border bg-white shadow-sm">
          <div className="border-b px-4 py-3 text-sm font-semibold">投放效率</div>
          <div className="p-4">
            <HBar items={data.campaigns.map((c) => ({ label: c.name, value: c.roas }))} format={(n) => n.toFixed(2)} />
          </div>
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
    </PageShell>
  );
}
