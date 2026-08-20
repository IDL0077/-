"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { Donut, TrendChart } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";

type Row = { date: string; gmv: number; orders: number };
type Sales = {
  trend: Row[];
  categories: { category: string; gmv: number }[];
};

function SalesInner() {
  const me = useMe();
  const { tick } = useRefresh();
  const search = useSearchParams();
  const focusDate = search.get("date");
  const focusCat = search.get("category");
  const [data, setData] = useState<Sales | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Row | null>(null);
  const [pickedCat, setPickedCat] = useState<string | null>(null);

  useEffect(() => {
    api<Sales>("/api/analyze/sales")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return () => window.clearTimeout(t);
  }, [data, focusDate, focusCat]);

  const day = useMemo(() => {
    if (!data) return null;
    if (picked) return picked;
    if (focusDate) return data.trend.find((r) => r.date === focusDate) || null;
    return data.trend[data.trend.length - 1] || null;
  }, [data, picked, focusDate]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载销售分析…</div>;

  const total = data.trend.reduce((s, r) => s + r.gmv, 0);
  const orders = data.trend.reduce((s, r) => s + r.orders, 0);
  const catTotal = data.categories.reduce((s, c) => s + c.gmv, 0) || 1;
  const catName = pickedCat || focusCat;
  const selectedCat = data.categories.find((c) => c.category === catName);

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="销售分析" subtitle="近 30 日 GMV / 订单，以及今日类目构成。没有独立流量表，渠道来源下一轮再补。" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">近 30 日 GMV</div>
          <div className="mt-1 text-xl font-semibold">¥{money(total)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">近 30 日订单</div>
          <div className="mt-1 text-xl font-semibold">{orders}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">日均客单</div>
          <div className="mt-1 text-xl font-semibold">¥{money(orders ? total / orders : 0)}</div>
        </div>
      </div>
      <section id="trend" className="scroll-mt-4 rounded-xl border bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">30 日趋势</h2>
          <div className="flex gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full bg-blue-600" /> GMV
            </span>
            <span className="flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> 订单
            </span>
          </div>
        </div>
        <TrendChart rows={data.trend} onPointClick={setPicked} />
        {day ? (
          <div className="mt-3 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <div>
              <div className="text-xs text-slate-500">选中日期</div>
              <div className="font-medium">{day.date}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">当日 GMV</div>
              <div className="font-medium">¥{money(day.gmv)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">当日订单</div>
              <div className="font-medium">{day.orders}</div>
            </div>
          </div>
        ) : null}
      </section>
      <section id="category" className="scroll-mt-4 rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold">今日类目 GMV</h2>
        <Donut
          items={data.categories.map((c) => ({ label: c.category, value: c.gmv }))}
          onItemClick={setPickedCat}
        />
        {selectedCat ? (
          <div className="mt-3 rounded-lg bg-blue-50 px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold">{selectedCat.category}</span>
            {" · "}¥{money(selectedCat.gmv)}
            {" · "}
            占今日 GMV {((selectedCat.gmv / catTotal) * 100).toFixed(1)}%
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">点击类目可看占比。</p>
        )}
      </section>
    </div>
  );
}

export default function SalesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载销售分析…</div>}>
      <SalesInner />
    </Suspense>
  );
}
