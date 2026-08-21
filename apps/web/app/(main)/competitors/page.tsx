"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { Donut } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";

type Offer = {
  id: number;
  product_id: string;
  product_name: string;
  category: string;
  our_price: number;
  our_rating: number | null;
  competitor: string;
  offer_name: string;
  rival_price: number;
  rival_rating: number;
  price_gap_pct: number;
  verdict: string;
  selling_point: string;
};
type Comp = { name: string; offers: number; we_dearer: number; we_cheaper: number };
type Data = {
  competitors: Comp[];
  summary: {
    offers: number;
    we_cheaper: number;
    we_dearer: number;
    close: number;
    selling_points: { label: string; value: number }[];
  };
  items: Offer[];
};

export default function CompetitorsPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [comp, setComp] = useState("all");
  const [verdict, setVerdict] = useState("all");
  const [compName, setCompName] = useState("");
  const [offerPid, setOfferPid] = useState("");
  const [offerName, setOfferName] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const canImport = me.permissions.includes("data.import");

  useEffect(() => {
    api<Data>("/api/analyze/competitors")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.items.filter((r) => {
      if (comp !== "all" && r.competitor !== comp) return false;
      if (verdict !== "all" && r.verdict !== verdict) return false;
      return true;
    });
  }, [data, comp, verdict]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载竞品分析…</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="竞品分析"
        subtitle="对标价来自库表，可手工录入或 CSV 导入，不是爬虫实时价。"
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">对标条数</div>
          <div className="mt-1 text-xl font-semibold">{data.summary.offers}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">我们更贵</div>
          <div className="mt-1 text-xl font-semibold text-red-600">{data.summary.we_dearer}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">我们更便宜</div>
          <div className="mt-1 text-xl font-semibold text-emerald-700">{data.summary.we_cheaper}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">价格接近</div>
          <div className="mt-1 text-xl font-semibold">{data.summary.close}</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <h2 className="mr-auto text-sm font-semibold">价格对比</h2>
            <select className="rounded-lg border px-2 py-1 text-xs" value={comp} onChange={(e) => setComp(e.target.value)}>
              <option value="all">全部竞品</option>
              {data.competitors.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select className="rounded-lg border px-2 py-1 text-xs" value={verdict} onChange={(e) => setVerdict(e.target.value)}>
              <option value="all">全部结论</option>
              <option value="我们更贵">我们更贵</option>
              <option value="我们更便宜">我们更便宜</option>
              <option value="价格接近">价格接近</option>
            </select>
          </div>
          {data.items.length ? (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">我方商品</th>
                  <th className="px-3 py-2 font-medium">竞品</th>
                  <th className="px-3 py-2 font-medium">我方价</th>
                  <th className="px-3 py-2 font-medium">对方价</th>
                  <th className="px-3 py-2 font-medium">差</th>
                  <th className="px-3 py-2 font-medium">评分</th>
                  <th className="px-3 py-2 font-medium">对方卖点</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.product_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{r.product_id}</div>
                    </td>
                    <td className="px-3 py-2 text-slate-500">{r.competitor}</td>
                    <td className="px-3 py-2">¥{money(r.our_price)}</td>
                    <td className="px-3 py-2">¥{money(r.rival_price)}</td>
                    <td className={`px-3 py-2 font-semibold ${r.verdict === "我们更贵" ? "text-red-600" : r.verdict === "我们更便宜" ? "text-emerald-700" : ""}`}>
                      {r.price_gap_pct > 0 ? "+" : ""}
                      {(r.price_gap_pct * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {r.our_rating ?? "—"} / {r.rival_rating}
                    </td>
                    <td className="px-3 py-2">{r.selling_point}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="p-4 text-sm text-slate-500">管理层只看汇总，不下钻 SKU 对标行。</p>
          )}
        </section>
        <aside className="space-y-4">
          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold">对方主打卖点</h2>
            <Donut items={data.summary.selling_points} />
          </section>
          <section className="rounded-xl border bg-white p-4 text-sm shadow-sm">
            <h2 className="mb-2 text-sm font-semibold">按竞品</h2>
            {data.competitors.map((c) => (
              <div key={c.name} className="flex justify-between border-t py-2 first:border-t-0">
                <span>{c.name}</span>
                <span className="text-slate-500">
                  贵 {c.we_dearer} · 便宜 {c.we_cheaper}
                </span>
              </div>
            ))}
          </section>
          {canImport ? (
            <section className="rounded-xl border bg-white p-4 text-sm shadow-sm">
              <h2 className="mb-2 text-sm font-semibold">手工录入对标</h2>
              <form
                className="space-y-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  let list = await api<{ items: { id: number; name: string }[] }>("/api/competitors");
                  let found = list.items.find((c) => c.name === compName.trim());
                  if (!found) {
                    const created = await api<{ id: number }>("/api/competitors", { method: "POST", body: JSON.stringify({ name: compName.trim() }) });
                    found = { id: created.id, name: compName.trim() };
                  }
                  await api("/api/competitors/offers", {
                    method: "POST",
                    body: JSON.stringify({
                      competitor_id: found.id,
                      product_id: offerPid,
                      offer_name: offerName,
                      price: Number(offerPrice),
                    }),
                  });
                  setOfferName("");
                  api<Data>("/api/analyze/competitors").then(setData);
                }}
              >
                <input className="w-full rounded-lg border px-2 py-1" placeholder="竞品名" value={compName} onChange={(e) => setCompName(e.target.value)} />
                <input className="w-full rounded-lg border px-2 py-1" placeholder="我方 SKU" value={offerPid} onChange={(e) => setOfferPid(e.target.value)} />
                <input className="w-full rounded-lg border px-2 py-1" placeholder="对方商品名" value={offerName} onChange={(e) => setOfferName(e.target.value)} />
                <input className="w-full rounded-lg border px-2 py-1" placeholder="对方价" value={offerPrice} onChange={(e) => setOfferPrice(e.target.value)} />
                <button className="rounded-lg bg-blue-600 px-3 py-1.5 text-white">保存</button>
              </form>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
