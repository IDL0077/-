"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { pctDelta, money } from "@/lib/format";
import { ChartCard, Donut, Sparkline, TrendChart } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";
import { WorkbenchDetail, type DetailTarget, type WorkbenchData } from "@/components/WorkbenchDetail";
import { WorkbenchInbox, type InboxData } from "@/components/WorkbenchInbox";

type Metric = {
  key: string;
  label: string;
  value: string;
  delta: number | null;
  hint: string;
  spark: number[];
};

type Workbench = WorkbenchData & {
  subtitle: string;
  metrics: Metric[];
};

export default function WorkbenchPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Workbench | null>(null);
  const [inbox, setInbox] = useState<InboxData | null>(null);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<DetailTarget | null>(null);

  useEffect(() => {
    api<Workbench>("/api/dashboard/workbench")
      .then(setData)
      .catch((e) => setError(e.message));
    api<InboxData>("/api/dashboard/rail")
      .then((d) => setInbox({ alerts: d.alerts || [], tasks: d.tasks || [], approvals: d.approvals || [] }))
      .catch(() => setInbox({ alerts: [], tasks: [], approvals: [] }));
  }, [me.role, tick]);

  useEffect(() => {
    setDetail(null);
  }, [me.role]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载看板…</div>;

  if (detail) {
    return <WorkbenchDetail target={detail} workbench={data} onBack={() => setDetail(null)} />;
  }

  return (
    <div className="space-y-5 p-6">
      <PageHeader title={data.title} subtitle={`${data.subtitle} · 业务日 ${data.business_date} · 点卡片看该指标自己的明细`} />

      <WorkbenchInbox data={inbox} />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3 2xl:grid-cols-6">
        {data.metrics.map((m) => {
          const delta = pctDelta(m.delta);
          const down = (m.delta ?? 0) < 0;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setDetail({ type: "kpi", key: m.key })}
              className="rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs text-slate-500">{m.label}</div>
                {delta ? (
                  <span className={`text-xs font-semibold ${down ? "text-red-600" : "text-emerald-600"}`}>{delta}</span>
                ) : null}
              </div>
              <div className="mt-1 text-xl font-semibold tracking-tight">{m.value}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{m.hint}</div>
              <div className="mt-2">
                <Sparkline data={m.spark} color={down ? "#dc2626" : "#2563eb"} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <ChartCard
            title="近 7 日销售趋势"
            onOpen={() => setDetail({ type: "trend" })}
            extra={
              <div className="flex gap-3 text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <i className="inline-block h-2 w-2 rounded-full bg-blue-600" /> GMV
                </span>
                <span className="flex items-center gap-1">
                  <i className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> 订单
                </span>
              </div>
            }
          >
            <div className="h-full w-full">
              <TrendChart rows={data.trend} fillHeight />
            </div>
          </ChartCard>
        </div>
        <div className="xl:col-span-2">
          <ChartCard title="今日类目构成" onOpen={() => setDetail({ type: "category" })}>
            <div className="flex h-full w-full items-center">
              <Donut
                items={data.categories.map((c) => ({ label: c.category, value: c.gmv }))}
                onItemClick={(label) => setDetail({ type: "category", label })}
              />
            </div>
          </ChartCard>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {data.product_rank.length ? (
          <section className="rounded-xl border bg-white shadow-sm">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-sm font-semibold">商品销售排行</h2>
              <button type="button" className="text-[11px] font-medium text-blue-600" onClick={() => setDetail({ type: "product" })}>
                查看明细
              </button>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">商品</th>
                  <th className="px-3 py-2 font-medium">类目</th>
                  <th className="px-3 py-2 font-medium">件数</th>
                  <th className="px-3 py-2 font-medium">GMV</th>
                </tr>
              </thead>
              <tbody>
                {data.product_rank.slice(0, 5).map((r) => (
                  <tr
                    key={r.id}
                    className="cursor-pointer border-t hover:bg-blue-50/60"
                    onClick={() => setDetail({ type: "product", id: r.id })}
                  >
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{r.id}</div>
                    </td>
                    <td className="px-3 py-2 text-slate-500">{r.category}</td>
                    <td className="px-3 py-2">{r.qty}</td>
                    <td className="px-3 py-2">¥{money(r.gmv)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        {data.campaigns.length ? (
          <section className="rounded-xl border bg-white shadow-sm">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-sm font-semibold">广告计划（近 5 日）</h2>
              <button type="button" className="text-[11px] font-medium text-blue-600" onClick={() => setDetail({ type: "campaign" })}>
                查看明细
              </button>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">计划</th>
                  <th className="px-3 py-2 font-medium">日预算</th>
                  <th className="px-3 py-2 font-medium">消耗</th>
                  <th className="px-3 py-2 font-medium">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {data.campaigns.slice(0, 5).map((c) => (
                  <tr
                    key={c.id}
                    className="cursor-pointer border-t hover:bg-blue-50/60"
                    onClick={() => setDetail({ type: "campaign", id: c.id })}
                  >
                    <td className="px-3 py-2">
                      <div className="font-mono text-[11px] text-slate-400">{c.id}</div>
                      <div>{c.name}</div>
                    </td>
                    <td className="px-3 py-2">¥{money(c.daily_budget)}</td>
                    <td className="px-3 py-2">¥{money(c.cost)}</td>
                    <td className={`px-3 py-2 font-semibold ${c.roas < 2 ? "text-red-600" : "text-emerald-700"}`}>
                      {c.roas.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
      </div>

      {data.inventory.length ? (
        <section className="rounded-xl border bg-white shadow-sm">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">库存可售天数</h2>
            <button type="button" className="text-[11px] font-medium text-blue-600" onClick={() => setDetail({ type: "inventory" })}>
              查看明细
            </button>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">SKU</th>
                <th className="px-3 py-2 font-medium">商品</th>
                <th className="px-3 py-2 font-medium">库存</th>
                <th className="px-3 py-2 font-medium">天数</th>
              </tr>
            </thead>
            <tbody>
              {data.inventory.slice(0, 5).map((r) => (
                <tr
                  key={r.id}
                  className="cursor-pointer border-t hover:bg-blue-50/60"
                  onClick={() => setDetail({ type: "inventory", id: r.id })}
                >
                  <td className="px-3 py-2 font-mono text-xs">{r.id}</td>
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2">{r.stock}</td>
                  <td className={`px-3 py-2 font-semibold ${r.days <= 5 ? "text-red-600" : ""}`}>{r.days}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
