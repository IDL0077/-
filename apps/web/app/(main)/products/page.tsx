"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";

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

  useEffect(() => {
    api<Products>("/api/analyze/products")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return () => window.clearTimeout(t);
  }, [data, sku]);

  const picked = useMemo(() => {
    if (!data || !sku) return null;
    return (
      data.rank.find((r) => r.id === sku) ||
      data.profit.find((r) => r.id === sku) ||
      data.inventory.find((r) => r.id === sku) ||
      null
    );
  }, [data, sku]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载商品分析…</div>;

  const rowCls = (id: string) =>
    `border-t ${id === sku ? "bg-blue-50" : "hover:bg-slate-50"}`;

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="商品分析" subtitle="排行看贡献，毛利榜看亏损，库存天数看断货风险。" />
      {picked ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-slate-700">
          已定位 SKU <span className="font-mono font-semibold">{sku}</span>
          {" · "}
          {"name" in picked ? picked.name : sku}
        </div>
      ) : null}
      <section id="rank" className="scroll-mt-4 overflow-hidden rounded-xl border bg-white shadow-sm">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">近 30 日销售排行</h2>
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
            {data.rank.map((r) => (
              <tr key={r.id} className={rowCls(r.id)}>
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

      {data.profit.length ? (
        <section id="profit" className="scroll-mt-4 overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">近 30 日毛利最差</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">商品</th>
                <th className="px-3 py-2 font-medium">GMV</th>
                <th className="px-3 py-2 font-medium">毛利</th>
              </tr>
            </thead>
            <tbody>
              {data.profit.map((r) => (
                <tr key={r.id} className={rowCls(r.id)}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">{r.id}</div>
                  </td>
                  <td className="px-3 py-2">¥{money(r.gmv)}</td>
                  <td className={`px-3 py-2 font-semibold ${r.profit < 0 ? "text-red-600" : ""}`}>¥{money(r.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {data.inventory.length ? (
        <section id="inventory" className="scroll-mt-4 overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">库存可售天数（由低到高）</h2>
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
              {data.inventory.map((r) => (
                <tr key={r.id} className={rowCls(r.id)}>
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

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载商品分析…</div>}>
      <ProductsInner />
    </Suspense>
  );
}
