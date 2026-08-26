"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { money, pctDelta } from "@/lib/format";
import { Donut, SeriesChart, TrendChart } from "@/components/charts";

export type DetailTarget =
  | { type: "kpi"; key: string }
  | { type: "trend" }
  | { type: "category"; label?: string }
  | { type: "product"; id?: string }
  | { type: "campaign"; id?: string }
  | { type: "inventory"; id?: string };

export type WorkbenchData = {
  title: string;
  business_date: string;
  kpis_raw?: Record<string, number | string>;
  trend: { date: string; gmv: number; orders: number; aov?: number }[];
  product_rank: { id: string; name: string; category: string; qty: number; gmv: number }[];
  categories: { category: string; gmv: number }[];
  campaigns: { id: string; name: string; product_name: string; daily_budget: number; cost: number; gmv: number; roas: number }[];
  inventory: { id: string; name: string; stock: number; days: number }[];
};

type Sales = { trend: { date: string; gmv: number; orders: number; aov: number }[]; categories: { category: string; gmv: number }[] };
type Ads = {
  campaigns?: WorkbenchData["campaigns"];
  daily?: { date: string; cost: number; gmv: number; clicks: number; orders: number; roas: number; cvr: number }[];
};
type Products = {
  rank: WorkbenchData["product_rank"];
  profit: { id: string; name: string; gmv: number; profit: number }[];
  inventory: { id: string; name: string; stock: number; days: number }[];
};

const KPI_TITLE: Record<string, string> = {
  gmv: "销售额明细",
  orders: "订单量明细",
  aov: "客单价明细",
  ad_cost: "广告花费明细",
  roas: "广告 ROAS 明细",
  cvr: "支付转化明细",
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-slate-50 px-4 py-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
      {hint ? <div className="text-[11px] text-slate-400">{hint}</div> : null}
    </div>
  );
}

function DayTable({
  heads,
  rows,
}: {
  heads: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="max-h-72 overflow-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            {heads.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-1.5">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WorkbenchDetail({
  target,
  workbench,
  onBack,
}: {
  target: DetailTarget;
  workbench: WorkbenchData;
  onBack: () => void;
}) {
  const [sales, setSales] = useState<Sales | null>(null);
  const [ads, setAds] = useState<Ads | null>(null);
  const [products, setProducts] = useState<Products | null>(null);
  const [pickedCat, setPickedCat] = useState<string | null>(target.type === "category" ? target.label || null : null);
  const [pickedDay, setPickedDay] = useState<string | null>(null);

  const needSales =
    target.type === "trend" ||
    target.type === "category" ||
    (target.type === "kpi" && ["gmv", "orders", "aov"].includes(target.key));
  const needAds =
    target.type === "campaign" || (target.type === "kpi" && ["ad_cost", "roas", "cvr"].includes(target.key));
  const needProducts = target.type === "product" || target.type === "inventory";

  useEffect(() => {
    const go = () => document.getElementById("main-scroll")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    go();
    const frame = requestAnimationFrame(go);
    const timer = window.setTimeout(go, 50);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [target]);

  useEffect(() => {
    if (needSales) api<Sales>("/api/analyze/sales").then(setSales).catch(() => setSales({ trend: [], categories: [] }));
    if (needAds) api<Ads>("/api/analyze/ads").then(setAds).catch(() => setAds({ campaigns: [], daily: [] }));
    if (needProducts) api<Products>("/api/analyze/products").then(setProducts).catch(() => setProducts({ rank: [], profit: [], inventory: [] }));
  }, [needSales, needAds, needProducts]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  const kpis = workbench.kpis_raw || {};
  const title =
    target.type === "kpi"
      ? KPI_TITLE[target.key] || "明细"
      : target.type === "trend"
        ? "销售趋势明细"
        : target.type === "category"
          ? "类目构成明细"
          : target.type === "product"
            ? "商品销售明细"
            : target.type === "campaign"
              ? "广告计划明细"
              : "库存明细";

  const salesTrend = sales?.trend || [];
  const adDaily = ads?.daily || [];
  const camps = ads?.campaigns?.length ? ads.campaigns : workbench.campaigns;
  const catTotal = workbench.categories.reduce((s, c) => s + c.gmv, 0) || 1;
  const catName = pickedCat;
  const selectedCat = workbench.categories.find((c) => c.category === catName);

  return (
    <div className="space-y-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <button type="button" className="text-sm font-medium text-blue-700 hover:underline" onClick={onBack}>
            ← 返回工作台
          </button>
          <h1 className="mt-1 text-xl font-semibold">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">业务日 {workbench.business_date} · 当前模块的明细，不是跳转到别的分析页</p>
        </div>
      </div>

      {target.type === "kpi" && target.key === "gmv" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="今日销售额" value={`¥${money(Number(kpis.gmv_today || 0))}`} />
            <Stat label="7 日均" value={`¥${money(Number(kpis.gmv_7d_avg || 0))}`} hint={pctDelta(Number(kpis.gmv_delta_pct)) || undefined} />
            <Stat label="本月累计" value={`¥${money(Number(kpis.gmv_mtd || 0))}`} />
            <Stat label="本月毛利" value={`¥${money(Number(kpis.profit_mtd || 0))}`} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">近 30 日销售额</h2>
            {sales ? (
              <SeriesChart
                label="GMV"
                rows={salesTrend.map((r) => ({ date: r.date, value: r.gmv }))}
                format={(n) => `¥${money(n)}`}
                onPointClick={(r) => setPickedDay(r.date)}
              />
            ) : (
              <p className="text-sm text-slate-400">加载趋势…</p>
            )}
          </section>
          <DayTable
            heads={["日期", "销售额", "订单", "客单价"]}
            rows={[...salesTrend].reverse().map((r) => [r.date, `¥${money(r.gmv)}`, r.orders, `¥${money(r.aov)}`])}
          />
        </>
      ) : null}

      {target.type === "kpi" && target.key === "orders" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="今日订单" value={String(kpis.orders_today ?? "—")} />
            <Stat label="今日客单价" value={`¥${money(Number(kpis.aov || 0))}`} />
            <Stat label="今日销售额" value={`¥${money(Number(kpis.gmv_today || 0))}`} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">近 30 日订单量</h2>
            {sales ? (
              <SeriesChart
                label="订单"
                color="#10b981"
                rows={salesTrend.map((r) => ({ date: r.date, value: r.orders }))}
                format={(n) => String(n)}
                onPointClick={(r) => setPickedDay(r.date)}
              />
            ) : (
              <p className="text-sm text-slate-400">加载趋势…</p>
            )}
          </section>
          <DayTable
            heads={["日期", "订单", "销售额", "客单价"]}
            rows={[...salesTrend].reverse().map((r) => [r.date, r.orders, `¥${money(r.gmv)}`, `¥${money(r.aov)}`])}
          />
        </>
      ) : null}

      {target.type === "kpi" && target.key === "aov" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="今日客单价" value={`¥${money(Number(kpis.aov || 0))}`} />
            <Stat label="今日销售额" value={`¥${money(Number(kpis.gmv_today || 0))}`} />
            <Stat label="今日订单" value={String(kpis.orders_today ?? "—")} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">近 30 日客单价</h2>
            {sales ? (
              <SeriesChart
                label="客单价"
                color="#f59e0b"
                rows={salesTrend.map((r) => ({ date: r.date, value: r.aov }))}
                format={(n) => `¥${money(n)}`}
              />
            ) : (
              <p className="text-sm text-slate-400">加载趋势…</p>
            )}
          </section>
          <DayTable
            heads={["日期", "客单价", "销售额", "订单"]}
            rows={[...salesTrend].reverse().map((r) => [r.date, `¥${money(r.aov)}`, `¥${money(r.gmv)}`, r.orders])}
          />
        </>
      ) : null}

      {target.type === "kpi" && target.key === "ad_cost" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="今日花费" value={`¥${money(Number(kpis.ad_cost_today || 0))}`} />
            <Stat label="带来 GMV" value={`¥${money(Number(kpis.ad_gmv_today || 0))}`} />
            <Stat label="今日 ROAS" value={Number(kpis.ad_roas || 0).toFixed(2)} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">近 30 日广告花费</h2>
            {ads ? (
              <SeriesChart
                label="花费"
                color="#7c3aed"
                rows={adDaily.map((r) => ({ date: r.date, value: r.cost }))}
                format={(n) => `¥${money(n)}`}
              />
            ) : (
              <p className="text-sm text-slate-400">加载趋势…</p>
            )}
          </section>
          <DayTable
            heads={["日期", "花费", "广告 GMV", "ROAS"]}
            rows={[...adDaily].reverse().map((r) => [r.date, `¥${money(r.cost)}`, `¥${money(r.gmv)}`, r.roas.toFixed(2)])}
          />
        </>
      ) : null}

      {target.type === "kpi" && target.key === "roas" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="今日 ROAS" value={Number(kpis.ad_roas || 0).toFixed(2)} hint={Number(kpis.ad_roas || 0) < 2 ? "低于 2，效率偏差" : "达标"} />
            <Stat label="今日 ROI" value={Number(kpis.ad_roi || 0).toFixed(2)} />
            <Stat label="今日花费" value={`¥${money(Number(kpis.ad_cost_today || 0))}`} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">近 30 日 ROAS</h2>
            {ads ? (
              <SeriesChart
                label="ROAS"
                color="#dc2626"
                rows={adDaily.map((r) => ({ date: r.date, value: r.roas }))}
                format={(n) => n.toFixed(2)}
              />
            ) : (
              <p className="text-sm text-slate-400">加载趋势…</p>
            )}
          </section>
          <div className="overflow-hidden rounded-xl border">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">计划 ROAS（低到高）</h2>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">计划</th>
                  <th className="px-3 py-2">花费</th>
                  <th className="px-3 py-2">GMV</th>
                  <th className="px-3 py-2">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {camps.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="px-3 py-2">
                      <div className="font-mono text-[11px] text-slate-400">{c.id}</div>
                      {c.name}
                    </td>
                    <td className="px-3 py-2">¥{money(c.cost)}</td>
                    <td className="px-3 py-2">¥{money(c.gmv)}</td>
                    <td className={`px-3 py-2 font-semibold ${c.roas < 2 ? "text-red-600" : "text-emerald-700"}`}>
                      {c.roas.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {!camps.length ? (
                  <tr>
                    <td className="px-3 py-3 text-slate-400" colSpan={4}>
                      当前身份只看汇总，没有计划行。
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {target.type === "kpi" && target.key === "cvr" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="支付转化" value={`${(Number(kpis.conversion || 0) * 100).toFixed(2)}%`} hint="订单 / 广告点击" />
            <Stat label="广告点击" value={String(kpis.ad_clicks_today ?? "—")} />
            <Stat label="今日订单" value={String(kpis.orders_today ?? "—")} />
            <Stat label="退款率" value={`${(Number(kpis.refund_rate || 0) * 100).toFixed(2)}%`} hint={`退款 ¥${money(Number(kpis.refund_today || 0))}`} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">近 30 日广告转化率</h2>
            {ads ? (
              <SeriesChart
                label="转化率"
                color="#0ea5e9"
                rows={adDaily.map((r) => ({ date: r.date, value: r.cvr * 100 }))}
                format={(n) => `${n.toFixed(2)}%`}
              />
            ) : (
              <p className="text-sm text-slate-400">加载趋势…</p>
            )}
          </section>
          <DayTable
            heads={["日期", "点击", "广告订单", "转化率"]}
            rows={[...adDaily].reverse().map((r) => [r.date, r.clicks, r.orders, `${(r.cvr * 100).toFixed(2)}%`])}
          />
        </>
      ) : null}

      {target.type === "trend" ? (
        <>
          <section className="rounded-xl border bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">近 30 日 GMV / 订单</h2>
              <div className="flex gap-3 text-[11px] text-slate-500">
                <span>蓝线 GMV</span>
                <span>绿线 订单</span>
              </div>
            </div>
            {sales ? <TrendChart rows={salesTrend} onPointClick={(r) => setPickedDay(r.date)} /> : <p className="text-sm text-slate-400">加载趋势…</p>}
            {pickedDay ? (
              <p className="mt-2 text-sm text-slate-600">
                选中 {pickedDay}：GMV ¥{money(salesTrend.find((r) => r.date === pickedDay)?.gmv || 0)} · 订单{" "}
                {salesTrend.find((r) => r.date === pickedDay)?.orders ?? "—"}
              </p>
            ) : null}
          </section>
          <DayTable
            heads={["日期", "GMV", "订单", "客单价"]}
            rows={[...salesTrend].reverse().map((r) => [r.date, `¥${money(r.gmv)}`, r.orders, `¥${money(r.aov)}`])}
          />
        </>
      ) : null}

      {target.type === "category" ? (
        <>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold">今日各类目销售额</h2>
            <Donut
              items={workbench.categories.map((c) => ({ label: c.category, value: c.gmv }))}
              onItemClick={setPickedCat}
            />
            {selectedCat ? (
              <div className="mt-3 rounded-lg bg-blue-50 px-4 py-3 text-sm">
                {selectedCat.category} · ¥{money(selectedCat.gmv)} · 占 {(selectedCat.gmv / catTotal * 100).toFixed(1)}%
              </div>
            ) : null}
          </section>
          <DayTable
            heads={["类目", "今日 GMV", "占比"]}
            rows={workbench.categories.map((c) => [
              c.category,
              `¥${money(c.gmv)}`,
              `${((c.gmv / catTotal) * 100).toFixed(1)}%`,
            ])}
          />
        </>
      ) : null}

      {target.type === "product" ? (
        <>
          {target.id ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
              当前查看 SKU <span className="font-mono font-semibold">{target.id}</span>
              {workbench.product_rank.find((r) => r.id === target.id)?.name
                ? ` · ${workbench.product_rank.find((r) => r.id === target.id)?.name}`
                : ""}
            </div>
          ) : null}
          <div className="overflow-hidden rounded-xl border bg-white">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">近 30 日销售排行</h2>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">商品</th>
                  <th className="px-3 py-2">类目</th>
                  <th className="px-3 py-2">件数</th>
                  <th className="px-3 py-2">GMV</th>
                </tr>
              </thead>
              <tbody>
                {(products?.rank || workbench.product_rank).map((r) => (
                  <tr key={r.id} className={`border-t ${r.id === target.id ? "bg-blue-50" : ""}`}>
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{r.id}</div>
                    </td>
                    <td className="px-3 py-2">{r.category}</td>
                    <td className="px-3 py-2">{r.qty}</td>
                    <td className="px-3 py-2">¥{money(r.gmv)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {products?.profit?.length ? (
            <div className="overflow-hidden rounded-xl border bg-white">
              <h2 className="border-b px-4 py-3 text-sm font-semibold">毛利最差商品</h2>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2">商品</th>
                    <th className="px-3 py-2">GMV</th>
                    <th className="px-3 py-2">毛利</th>
                  </tr>
                </thead>
                <tbody>
                  {products.profit.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="px-3 py-2">{r.name}</td>
                      <td className="px-3 py-2">¥{money(r.gmv)}</td>
                      <td className={`px-3 py-2 ${r.profit < 0 ? "text-red-600" : ""}`}>¥{money(r.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      {target.type === "campaign" ? (
        <>
          {target.id ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
              当前计划 <span className="font-mono font-semibold">{target.id}</span>
              {camps.find((c) => c.id === target.id)
                ? ` · ${camps.find((c) => c.id === target.id)?.name} · ROAS ${camps.find((c) => c.id === target.id)?.roas.toFixed(2)}`
                : ""}
            </div>
          ) : null}
          <div className="overflow-hidden rounded-xl border bg-white">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">近 5 日计划效率</h2>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">计划</th>
                  <th className="px-3 py-2">商品</th>
                  <th className="px-3 py-2">日预算</th>
                  <th className="px-3 py-2">消耗</th>
                  <th className="px-3 py-2">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {camps.map((c) => (
                  <tr key={c.id} className={`border-t ${c.id === target.id ? "bg-blue-50" : ""}`}>
                    <td className="px-3 py-2">
                      <div className="font-mono text-[11px] text-slate-400">{c.id}</div>
                      {c.name}
                    </td>
                    <td className="px-3 py-2">{c.product_name}</td>
                    <td className="px-3 py-2">¥{money(c.daily_budget)}</td>
                    <td className="px-3 py-2">¥{money(c.cost)}</td>
                    <td className={`px-3 py-2 font-semibold ${c.roas < 2 ? "text-red-600" : ""}`}>{c.roas.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {target.type === "inventory" ? (
        <>
          {target.id ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
              当前 SKU <span className="font-mono font-semibold">{target.id}</span>
              {workbench.inventory.find((r) => r.id === target.id)
                ? ` · 可售 ${workbench.inventory.find((r) => r.id === target.id)?.days} 天 · 库存 ${workbench.inventory.find((r) => r.id === target.id)?.stock}`
                : ""}
            </div>
          ) : null}
          <div className="overflow-hidden rounded-xl border bg-white">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">库存可售天数</h2>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">商品</th>
                  <th className="px-3 py-2">库存</th>
                  <th className="px-3 py-2">天数</th>
                </tr>
              </thead>
              <tbody>
                {(products?.inventory || workbench.inventory).map((r) => (
                  <tr key={r.id} className={`border-t ${r.id === target.id ? "bg-blue-50" : ""}`}>
                    <td className="px-3 py-2 font-mono text-xs">{r.id}</td>
                    <td className="px-3 py-2">{r.name}</td>
                    <td className="px-3 py-2">{r.stock}</td>
                    <td className={`px-3 py-2 font-semibold ${r.days <= 5 ? "text-red-600" : ""}`}>{r.days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
