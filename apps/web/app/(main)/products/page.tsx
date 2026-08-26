"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { HBar } from "@/components/charts";
import { PageShell, Tabs } from "@/components/ui";

type Rank = { id: string; name: string; category: string; qty: number; gmv: number };
type Profit = { id: string; name: string; category: string; gmv: number; profit: number };
type Inv = { id: string; name: string; category: string; stock: number; days: number };
type Products = { rank: Rank[]; profit: Profit[]; inventory: Inv[] };

function ProductsInner() {
  const me = useMe();
  const { tick } = useRefresh();
  const search = useSearchParams();
  const sku = search.get("sku");
  const [data, setData] = useState<Products | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"rank" | "profit" | "inventory">("rank");
  const [showDetail, setShowDetail] = useState(Boolean(sku));

  useEffect(() => {
    api<Products>("/api/analyze/products")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  useEffect(() => {
    if (sku) setShowDetail(true);
  }, [sku]);

  const top10 = useMemo(() => {
    if (!data) return [];
    if (tab === "rank") return data.rank.slice(0, 10);
    if (tab === "profit") return data.profit.slice(0, 10);
    return data.inventory.slice(0, 10);
  }, [data, tab]);

  const allRows = useMemo(() => {
    if (!data) return [];
    if (tab === "rank") return data.rank;
    if (tab === "profit") return data.profit;
    return data.inventory;
  }, [data, tab]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载商品分析…</div>;

  return (
    <PageShell>
      <PageHeader title="商品分析" subtitle="图表展示前 10。点「查看详细数据」看全部商品。" />
      <div className="mb-3">
        <Tabs
          items={[
            { id: "rank", label: "销售排行" },
            { id: "profit", label: "毛利最差" },
            { id: "inventory", label: "库存天数" },
          ]}
          value={tab}
          onChange={(id) => {
            setTab(id as typeof tab);
            setShowDetail(false);
          }}
        />
      </div>
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <div className="mb-3 flex justify-end">
          <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => setShowDetail((v) => !v)}>
            {showDetail ? "收起详细数据" : "查看详细数据"}
          </button>
        </div>
        {showDetail ? (
          <div className="mb-3 overflow-hidden rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">商品</th>
                  {tab === "rank" ? (
                    <>
                      <th className="px-3 py-2 font-medium">件数</th>
                      <th className="px-3 py-2 font-medium">GMV</th>
                    </>
                  ) : null}
                  {tab === "profit" ? (
                    <>
                      <th className="px-3 py-2 font-medium">GMV</th>
                      <th className="px-3 py-2 font-medium">毛利</th>
                    </>
                  ) : null}
                  {tab === "inventory" ? (
                    <>
                      <th className="px-3 py-2 font-medium">库存</th>
                      <th className="px-3 py-2 font-medium">天数</th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {allRows.length ? (
                  allRows.map((r) => (
                  <tr key={r.id} className={`border-t ${r.id === sku ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                    <td className="px-3 py-2">
                      {r.name} <span className="font-mono text-[11px] text-slate-400">{r.id}</span>
                    </td>
                    {tab === "rank" && "qty" in r ? (
                      <>
                        <td className="px-3 py-2">{r.qty}</td>
                        <td className="px-3 py-2">¥{money(r.gmv)}</td>
                      </>
                    ) : null}
                    {tab === "profit" && "profit" in r ? (
                      <>
                        <td className="px-3 py-2">¥{money(r.gmv)}</td>
                        <td className={`px-3 py-2 ${r.profit < 0 ? "font-semibold text-red-600" : ""}`}>¥{money(r.profit)}</td>
                      </>
                    ) : null}
                    {tab === "inventory" && "stock" in r ? (
                      <>
                        <td className="px-3 py-2">{r.stock}</td>
                        <td className={`px-3 py-2 ${r.days <= 5 ? "font-semibold text-red-600" : ""}`}>{r.days}</td>
                      </>
                    ) : null}
                  </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-3 py-6 text-center text-sm text-slate-400" colSpan={3}>
                      当前模块没有可展示的商品行。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : null}
        {tab === "rank" ? (
          <HBar items={top10.map((r) => ({ label: r.name, value: "gmv" in r ? r.gmv : 0 }))} format={(n) => `¥${money(n)}`} />
        ) : null}
        {tab === "profit" ? (
          <HBar items={top10.map((r) => ({ label: r.name, value: "profit" in r ? r.profit : 0 }))} format={(n) => `¥${money(n)}`} />
        ) : null}
        {tab === "inventory" ? (
          <HBar items={top10.map((r) => ({ label: r.name, value: "days" in r ? r.days : 0 }))} format={(n) => `${n} 天`} />
        ) : null}
      </div>
    </PageShell>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载商品分析…</div>}>
      <ProductsInner />
    </Suspense>
  );
}
