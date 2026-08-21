"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { Donut, NamedTrend } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";

type Point = {
  date: string;
  impressions: number;
  visits: number;
  ad_orders: number;
  organic_orders: number;
  store_orders: number;
  ctr: number;
  cvr: number;
  cpc: number;
};
type Channel = {
  channel: string;
  source: string;
  impressions: number;
  visits: number;
  orders: number;
  cost: number;
  gmv: number;
};
type Camp = {
  id: string;
  name: string;
  category: string;
  product_name: string;
  impressions: number;
  visits: number;
  orders: number;
  cost: number;
  gmv: number;
  ctr: number;
  cvr: number;
  cpc: number;
  roas: number;
};
type Traffic = {
  note: string;
  kpis: {
    visits: number;
    impressions: number;
    ctr: number;
    cvr: number;
    cpc: number;
    visits_delta: number;
    organic_orders: number;
    ad_orders: number;
  };
  trend: Point[];
  channels: Channel[];
  campaigns: Camp[];
};

export default function TrafficPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Traffic | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Point | null>(null);
  const [channel, setChannel] = useState<string | null>(null);

  useEffect(() => {
    api<Traffic>("/api/analyze/traffic")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  const day = useMemo(() => {
    if (!data) return null;
    return picked || data.trend[data.trend.length - 1] || null;
  }, [data, picked]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载流量分析…</div>;

  const delta = data.kpis.visits_delta * 100;
  const selected = data.channels.find((c) => c.channel === channel);
  const visitTotal = data.channels.reduce((s, c) => s + c.visits, 0) || 1;

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="流量分析" subtitle={data.note} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">今日访问（广告点击）</div>
          <div className="mt-1 text-xl font-semibold">{data.kpis.visits.toLocaleString()}</div>
          <div className={`text-xs ${delta < 0 ? "text-red-600" : "text-emerald-600"}`}>
            {delta > 0 ? "+" : ""}
            {delta.toFixed(1)}% vs 7 日均
          </div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">曝光</div>
          <div className="mt-1 text-xl font-semibold">{data.kpis.impressions.toLocaleString()}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">CTR</div>
          <div className="mt-1 text-xl font-semibold">{(data.kpis.ctr * 100).toFixed(2)}%</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">广告转化</div>
          <div className="mt-1 text-xl font-semibold">{(data.kpis.cvr * 100).toFixed(2)}%</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">CPC</div>
          <div className="mt-1 text-xl font-semibold">¥{data.kpis.cpc.toFixed(2)}</div>
        </div>
      </div>

      <section className="rounded-xl border bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">30 日访问 / 广告订单</h2>
          <div className="flex gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full bg-blue-600" /> 访问
            </span>
            <span className="flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> 广告订单
            </span>
          </div>
        </div>
        <NamedTrend
          dates={data.trend.map((r) => r.date)}
          lines={[
            { label: "访问", color: "#2563eb", values: data.trend.map((r) => r.visits) },
            { label: "广告订单", color: "#10b981", values: data.trend.map((r) => r.ad_orders) },
          ]}
          onIndexClick={(i) => setPicked(data.trend[i])}
        />
        {day ? (
          <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 px-4 py-3 text-sm md:grid-cols-5">
            <div>
              <div className="text-xs text-slate-500">日期</div>
              <div className="font-medium">{day.date}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">访问</div>
              <div className="font-medium">{day.visits}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">广告单 / 自然单</div>
              <div className="font-medium">
                {day.ad_orders} / {day.organic_orders}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">CTR</div>
              <div className="font-medium">{(day.ctr * 100).toFixed(2)}%</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">CVR</div>
              <div className="font-medium">{(day.cvr * 100).toFixed(2)}%</div>
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold">近 30 日渠道来源</h2>
        <Donut
          items={data.channels
            .filter((c) => c.visits + c.orders > 0)
            .map((c) => ({ label: c.channel, value: c.visits || c.orders }))}
          onItemClick={setChannel}
        />
        {selected ? (
          <div className="mt-3 rounded-lg bg-blue-50 px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold">{selected.channel}</span>
            {" · "}访问 {selected.visits}
            {" · "}订单 {selected.orders}
            {" · "}GMV ¥{money(selected.gmv)}
            {selected.source === "paid"
              ? ` · 占付费访问 ${((selected.visits / visitTotal) * 100).toFixed(1)}%`
              : " · 无独立访问，用支付单减广告单近似"}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">点击渠道看构成。付费按投放商品类目拆分。</p>
        )}
      </section>

      {data.campaigns.length ? (
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">计划流量（近 30 日）</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">计划</th>
                <th className="px-3 py-2 font-medium">类目</th>
                <th className="px-3 py-2 font-medium">访问</th>
                <th className="px-3 py-2 font-medium">CTR</th>
                <th className="px-3 py-2 font-medium">CVR</th>
                <th className="px-3 py-2 font-medium">CPC</th>
                <th className="px-3 py-2 font-medium">ROAS</th>
              </tr>
            </thead>
            <tbody>
              {data.campaigns.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="px-3 py-2">
                    <div className="font-mono text-[11px] text-slate-400">{c.id}</div>
                    <div>{c.name}</div>
                  </td>
                  <td className="px-3 py-2 text-slate-500">{c.category}</td>
                  <td className="px-3 py-2">{c.visits}</td>
                  <td className="px-3 py-2">{(c.ctr * 100).toFixed(2)}%</td>
                  <td className="px-3 py-2">{(c.cvr * 100).toFixed(2)}%</td>
                  <td className="px-3 py-2">¥{c.cpc.toFixed(2)}</td>
                  <td className={`px-3 py-2 font-semibold ${c.roas < 2 ? "text-red-600" : "text-emerald-700"}`}>
                    {c.roas.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <p className="rounded-xl border bg-white p-4 text-sm text-slate-500 shadow-sm">
          当前身份只看流量汇总，不下钻计划行。
        </p>
      )}
    </div>
  );
}
