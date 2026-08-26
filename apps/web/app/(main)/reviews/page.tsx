"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";
import { Donut, HBar } from "@/components/charts";
import { PageShell, ScrollCard } from "@/components/ui";

type Review = {
  id: number;
  product_id: string;
  product_name: string;
  rating: number;
  content: string;
  reply: string;
  created_at: string;
  customer_id: number | null;
};
type ProductStat = {
  product_id: string;
  product_name: string;
  count: number;
  avg: number;
  stars: { label: string; value: number }[];
  keywords: { word: string; count: number }[];
};
type Stats = {
  total: number;
  stars: { label: string; value: number }[];
  keywords: { word: string; count: number }[];
  high: ProductStat[];
  low: ProductStat[];
  products: ProductStat[];
};

export default function ReviewsPage() {
  const me = useMe();
  const canReply = me.permissions.includes("reviews.read") && !me.permissions.includes("data.summary_only");
  const [items, setItems] = useState<Review[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [q, setQ] = useState("");
  const [prodQ, setProdQ] = useState("");
  const [rating, setRating] = useState("");
  const [picked, setPicked] = useState<string>("");
  const [reply, setReply] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [note, setNote] = useState("");

  function load(pid = picked) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (rating) p.set("rating", rating);
    if (pid) p.set("product_id", pid);
    api<{ items: Review[]; note?: string }>(`/api/reviews?${p}`)
      .then((d) => {
        setItems(d.items);
        setNote(d.note || "");
      })
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load("");
    api<Stats>("/api/reviews/stats")
      .then(setStats)
      .catch(() => setStats(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(id: number) {
    const text = (reply[id] || "").trim();
    if (!text) return;
    setError("");
    try {
      await api(`/api/reviews/${id}`, { method: "PATCH", body: JSON.stringify({ reply: text }) });
      setHint("已回复。");
      setReply((cur) => ({ ...cur, [id]: "" }));
      load();
      api<Stats>("/api/reviews/stats").then(setStats);
    } catch (e) {
      setError(e instanceof Error ? e.message : "回复失败");
    }
  }

  function onReplyKey(e: KeyboardEvent<HTMLInputElement>, id: number) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(id);
    }
  }

  const current = stats?.products.find((p) => p.product_id === picked) || null;
  const chartStars = current?.stars || stats?.stars || [];
  const chartWords = current?.keywords || stats?.keywords || [];
  const products = useMemo(() => {
    const list = stats?.products || [];
    const t = prodQ.trim();
    if (!t) return list;
    return list.filter((p) => p.product_name.includes(t) || p.product_id.toLowerCase().includes(t.toLowerCase()));
  }, [stats, prodQ]);

  return (
    <PageShell>
      <PageHeader title="评价管理" subtitle="先看星级和高频词，再按商品定位。回复框按回车即可发送。" />
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      {note ? <p className="mb-2 text-sm text-slate-500">{note}</p> : null}
      <div className="mb-3 grid shrink-0 gap-3 lg:grid-cols-3">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold">{current ? `${current.product_name} 星级` : "全店星级分布"}</h2>
          <Donut items={chartStars} centerLabel="评价数" format={(n) => `${n} 条`} />
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold">评分高低</h2>
          <HBar
            items={(stats?.high || []).slice(0, 5).map((p) => ({ label: p.product_name, value: p.avg }))}
            format={(n) => n.toFixed(2)}
            onItemClick={(label) => {
              const hit = stats?.high.find((p) => p.product_name === label);
              if (hit) {
                setPicked(hit.product_id);
                load(hit.product_id);
              }
            }}
          />
          <p className="mt-2 text-[11px] text-slate-400">低分</p>
          <HBar
            items={(stats?.low || []).slice(0, 4).map((p) => ({ label: p.product_name, value: p.avg }))}
            format={(n) => n.toFixed(2)}
            onItemClick={(label) => {
              const hit = stats?.low.find((p) => p.product_name === label);
              if (hit) {
                setPicked(hit.product_id);
                load(hit.product_id);
              }
            }}
          />
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold">{current ? "该商品高频词" : "评价高频词"}</h2>
          <div className="flex flex-wrap gap-2">
            {chartWords.length ? (
              chartWords.map((w) => (
                <span key={w.word} className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700">
                  {w.word} · {w.count}
                </span>
              ))
            ) : (
              <span className="text-sm text-slate-400">暂无足够文本</span>
            )}
          </div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <ScrollCard
          maxH="70vh"
          header={
            <div className="p-3">
              <input className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="搜商品" value={prodQ} onChange={(e) => setProdQ(e.target.value)} />
            </div>
          }
        >
          <button
            type="button"
            className={`w-full border-b px-3 py-2 text-left text-sm ${picked === "" ? "bg-blue-50" : "hover:bg-slate-50"}`}
            onClick={() => {
              setPicked("");
              load("");
            }}
          >
            全部商品
          </button>
          {products.map((p) => (
            <button
              key={p.product_id}
              type="button"
              className={`w-full border-b px-3 py-2 text-left text-sm ${picked === p.product_id ? "bg-blue-50" : "hover:bg-slate-50"}`}
              onClick={() => {
                setPicked(p.product_id);
                load(p.product_id);
              }}
            >
              <div className="font-medium">{p.product_name}</div>
              <div className="text-[11px] text-slate-400">
                {p.avg.toFixed(1)} 分 · {p.count} 条
              </div>
            </button>
          ))}
        </ScrollCard>
        <section className="rounded-xl border bg-white shadow-sm">
          <form
            className="flex flex-wrap gap-2 border-b p-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              load();
            }}
          >
            <input className="flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="搜评价内容" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="rounded-lg border px-3 py-2 text-sm" value={rating} onChange={(e) => setRating(e.target.value)}>
              <option value="">全部评分</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} 星
                </option>
              ))}
            </select>
            <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">筛选</button>
          </form>
          <div className="space-y-3 p-3">
            {items.map((r) => (
              <div key={r.id} className="rounded-xl border bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-sm">
                  <div className="font-medium">
                    {r.product_name} <span className="font-mono text-xs text-slate-400">{r.product_id}</span>
                  </div>
                  <span className={r.rating <= 3 ? "text-red-600" : "text-emerald-700"}>{r.rating} 星</span>
                </div>
                <p className="mt-2 text-sm text-slate-700">{r.content}</p>
                {r.reply ? <p className="mt-2 text-xs text-slate-500">已回复：{r.reply}</p> : null}
                {canReply ? (
                <div className="mt-3 flex gap-2">
                  <input
                    className="flex-1 rounded-lg border px-3 py-1.5 text-sm"
                    placeholder="店铺回复，回车发送"
                    value={reply[r.id] || ""}
                    onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })}
                    onKeyDown={(e) => onReplyKey(e, r.id)}
                  />
                  <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => send(r.id)}>
                    回复
                  </button>
                </div>
                ) : null}
              </div>
            ))}
            {items.length === 0 ? <p className="text-sm text-slate-400">{note || "没有评价。"}</p> : null}
          </div>
        </section>
      </div>
    </PageShell>
  );
}
