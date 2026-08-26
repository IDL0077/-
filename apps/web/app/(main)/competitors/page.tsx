"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { Donut } from "@/components/charts";
import { PageHeader } from "@/components/PageHeader";
import { Combo, Modal, PageShell, ScrollCard, field } from "@/components/ui";

type Offer = {
  id: number;
  product_id: string;
  product_name: string;
  brand: string;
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
  const [brand, setBrand] = useState("all");
  const [productId, setProductId] = useState("all");
  const [creating, setCreating] = useState(false);
  const [compName, setCompName] = useState("");
  const [offerPid, setOfferPid] = useState("");
  const [offerName, setOfferName] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const canImport = me.permissions.includes("data.import");

  function reload() {
    api<Data>("/api/analyze/competitors")
      .then(setData)
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    reload();
    api<{ items: { id: string; name: string }[] }>("/api/catalog/products")
      .then((d) => {
        setProducts(d.items);
        setOfferPid(d.items[0]?.id || "");
      })
      .catch(() => setProducts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.role, tick]);

  const brands = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.items.map((r) => r.brand).filter(Boolean))].sort();
  }, [data]);

  const productOptions = useMemo(() => {
    if (!data) return [];
    const seen = new Map<string, string>();
    for (const r of data.items) {
      if ((brand === "all" || r.brand === brand) && !seen.has(r.product_id)) {
        seen.set(r.product_id, r.product_name);
      }
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [data, brand]);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.items.filter((r) => {
      if (brand !== "all" && r.brand !== brand) return false;
      if (productId !== "all" && r.product_id !== productId) return false;
      if (comp !== "all" && r.competitor !== comp) return false;
      if (verdict !== "all" && r.verdict !== verdict) return false;
      return true;
    });
  }, [data, brand, productId, comp, verdict]);

  const viz = useMemo(() => {
    const points = new Map<string, number>();
    const byComp = new Map<string, { name: string; offers: number; we_dearer: number; we_cheaper: number }>();
    let we_dearer = 0;
    let we_cheaper = 0;
    let close = 0;
    for (const r of rows) {
      points.set(r.selling_point, (points.get(r.selling_point) || 0) + 1);
      const cur = byComp.get(r.competitor) || { name: r.competitor, offers: 0, we_dearer: 0, we_cheaper: 0 };
      cur.offers += 1;
      if (r.verdict === "我们更贵") {
        we_dearer += 1;
        cur.we_dearer += 1;
      } else if (r.verdict === "我们更便宜") {
        we_cheaper += 1;
        cur.we_cheaper += 1;
      } else {
        close += 1;
      }
      byComp.set(r.competitor, cur);
    }
    return {
      offers: rows.length,
      we_dearer,
      we_cheaper,
      close,
      selling_points: [...points.entries()].map(([label, value]) => ({ label, value })),
      competitors: [...byComp.values()],
    };
  }, [rows]);

  async function saveOffer(e: FormEvent) {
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
    setCreating(false);
    reload();
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载竞品分析…</div>;

  return (
    <PageShell>
      <PageHeader
        title="竞品分析"
        subtitle="手工录入用右上角按钮。"
        actions={
          canImport ? (
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
              录入对标
            </button>
          ) : null
        }
      />
      <div className="mb-3 grid shrink-0 grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">对标条数</div>
          <div className="mt-1 text-xl font-semibold">{viz.offers}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">我们更贵</div>
          <div className="mt-1 text-xl font-semibold text-red-600">{viz.we_dearer}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">我们更便宜</div>
          <div className="mt-1 text-xl font-semibold text-emerald-700">{viz.we_cheaper}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">价格接近</div>
          <div className="mt-1 text-xl font-semibold">{viz.close}</div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <ScrollCard
          maxH="60vh"
          header={
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <h2 className="mr-auto text-sm font-semibold">价格对比</h2>
            <select
              className="rounded-lg border px-2 py-1 text-xs"
              value={brand}
              onChange={(e) => {
                setBrand(e.target.value);
                setProductId("all");
              }}
            >
              <option value="all">全部品牌</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select className="rounded-lg border px-2 py-1 text-xs" value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="all">全部商品</option>
              {productOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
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
          }
        >
          {data.items.length ? (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">我方商品</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">竞品</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">我方价</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">对方价</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">差</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">评分</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">对方卖点</th>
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
        </ScrollCard>
        <div className="space-y-3">
          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold">对方主打卖点</h2>
            {viz.selling_points.length ? (
              <Donut items={viz.selling_points} centerLabel="卖点" format={(n) => `${n}`} />
            ) : (
              <p className="text-sm text-slate-400">当前筛选没有卖点数据。</p>
            )}
          </section>
          <section className="rounded-xl border bg-white p-4 text-sm shadow-sm">
            <h2 className="mb-2 text-sm font-semibold">按竞品</h2>
            {viz.competitors.length ? (
              viz.competitors.map((c) => (
                <div key={c.name} className="flex justify-between border-t py-2 first:border-t-0">
                  <span>{c.name}</span>
                  <span className="text-slate-500">
                    贵 {c.we_dearer} · 便宜 {c.we_cheaper}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-slate-400">当前筛选没有竞品数据。</p>
            )}
          </section>
        </div>
      </div>
      <Modal open={creating} title="手工录入对标" onClose={() => setCreating(false)}>
        <form className="space-y-2 text-sm" onSubmit={saveOffer}>
          <input className={field} placeholder="竞品名" value={compName} onChange={(e) => setCompName(e.target.value)} />
          <Combo options={products.map((p) => ({ id: p.id, label: `${p.name} (${p.id})` }))} value={offerPid} onChange={setOfferPid} placeholder="我方商品" />
          <input className={field} placeholder="对方商品名" value={offerName} onChange={(e) => setOfferName(e.target.value)} />
          <input className={field} placeholder="对方价" value={offerPrice} onChange={(e) => setOfferPrice(e.target.value)} />
          <button className="rounded-lg bg-blue-600 px-3 py-2 text-white">保存</button>
        </form>
      </Modal>
    </PageShell>
  );
}
