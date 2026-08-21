"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

type Doc = { id: number; title: string; category: string; excerpt: string; content?: string; created_at: string };
const blank = { title: "", category: "ops", content: "" };

export default function KnowledgePage() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Doc[]>([]);
  const [picked, setPicked] = useState<Doc | null>(null);
  const [form, setForm] = useState(blank);
  const [hint, setHint] = useState("");

  function load(query = q) {
    api<{ items: Doc[] }>(`/api/knowledge?q=${encodeURIComponent(query)}`).then((d) => setItems(d.items));
  }

  useEffect(() => {
    load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function open(id: number) {
    const d = await api<Doc>(`/api/knowledge/${id}`);
    setPicked(d);
    setForm({ title: d.title, category: d.category, content: d.content || "" });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim()) return;
    if (picked) {
      await api(`/api/knowledge/${picked.id}`, { method: "PATCH", body: JSON.stringify(form) });
      setHint("已更新制度，助手检索会用新正文。");
      await open(picked.id);
    } else {
      await api("/api/knowledge", { method: "POST", body: JSON.stringify(form) });
      setHint("已新建制度。");
      setForm(blank);
    }
    load();
  }

  async function remove() {
    if (!picked) return;
    if (!window.confirm(`删除「${picked.title}」？助手将搜不到这篇。`)) return;
    await api(`/api/knowledge/${picked.id}`, { method: "DELETE" });
    setPicked(null);
    setForm(blank);
    setHint("已删除文档。");
    load();
  }

  return (
    <div className="p-6">
      <PageHeader title="知识库" subtitle="点一篇可改正文或删除。保存后助手的制度检索会跟上。" />
      {hint ? <p className="mb-3 text-sm text-emerald-700">{hint}</p> : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="mb-4 flex gap-2"
      >
        <input className="flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="搜标题或正文" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">
          检索
        </button>
      </form>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <section className="space-y-2">
          {items.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`w-full rounded-xl border p-4 text-left shadow-sm ${picked?.id === d.id ? "border-blue-300 bg-blue-50" : "bg-white"}`}
              onClick={() => open(d.id)}
            >
              <div className="font-semibold">{d.title}</div>
              <div className="text-xs text-slate-400">{d.category}</div>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{d.excerpt}</p>
            </button>
          ))}
        </section>
        <form onSubmit={save} className="space-y-2 rounded-xl border bg-white p-4 text-sm shadow-sm">
          <h2 className="font-semibold">{picked ? "改制度" : "新建制度"}</h2>
          <input className="w-full rounded-lg border px-3 py-2" placeholder="标题" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="w-full rounded-lg border px-3 py-2" placeholder="分类" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <textarea className="w-full rounded-lg border px-3 py-2" rows={8} placeholder="正文" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
              {picked ? "保存修改" : "保存"}
            </button>
            {picked ? (
              <>
                <button
                  type="button"
                  className="rounded-lg border px-3 py-2"
                  onClick={() => {
                    setPicked(null);
                    setForm(blank);
                  }}
                >
                  改为新建
                </button>
                <button type="button" className="rounded-lg border border-red-200 px-3 py-2 text-red-700" onClick={remove}>
                  删除
                </button>
              </>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
