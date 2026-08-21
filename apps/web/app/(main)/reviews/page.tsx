"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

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

export default function ReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [q, setQ] = useState("");
  const [rating, setRating] = useState("");
  const [reply, setReply] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  function load() {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (rating) p.set("rating", rating);
    api<{ items: Review[] }>(`/api/reviews?${p}`)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(id: number) {
    const text = (reply[id] || "").trim();
    if (!text) return;
    await api(`/api/reviews/${id}`, { method: "PATCH", body: JSON.stringify({ reply: text }) });
    setHint("已回复。");
    load();
  }

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="评价管理" subtitle="看评分、搜差评、写回复。管理层看不到买家编号。" />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="text-sm text-emerald-700">{hint}</p> : null}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          load();
        }}
      >
        <input className="rounded-lg border px-3 py-2 text-sm" placeholder="商品或内容" value={q} onChange={(e) => setQ(e.target.value)} />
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
      <div className="space-y-3">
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
            <div className="mt-3 flex gap-2">
              <input
                className="flex-1 rounded-lg border px-3 py-1.5 text-sm"
                placeholder="店铺回复"
                value={reply[r.id] || ""}
                onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })}
              />
              <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => send(r.id)}>
                回复
              </button>
            </div>
          </div>
        ))}
        {items.length === 0 ? <p className="text-sm text-slate-400">没有评价。</p> : null}
      </div>
    </div>
  );
}
