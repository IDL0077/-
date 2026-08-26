"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";
import { Modal, PageShell, field } from "@/components/ui";

type Doc = { id: number; title: string; category: string; excerpt: string; content?: string; created_at: string };
type Hit = { document_id: number; title: string; category: string; content: string };
const blank = { title: "", category: "ops", content: "" };

export default function KnowledgePage() {
  const me = useMe();
  const canWrite = me.permissions.includes("data.import");
  const [q, setQ] = useState("");
  const [ragQ, setRagQ] = useState("");
  const [items, setItems] = useState<Doc[]>([]);
  const [hits, setHits] = useState<{ mode: string; hits: Hit[] } | null>(null);
  const [picked, setPicked] = useState<Doc | null>(null);
  const [form, setForm] = useState(blank);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState(blank);
  const [hint, setHint] = useState("");
  const [ragError, setRagError] = useState("");
  const [ragBusy, setRagBusy] = useState(false);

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
    if (!picked || !form.title.trim() || !form.content.trim()) return;
    await api(`/api/knowledge/${picked.id}`, { method: "PATCH", body: JSON.stringify(form) });
    setHint("已更新制度，助手检索会用新正文。");
    await open(picked.id);
    load();
  }

  async function createDoc(e: FormEvent) {
    e.preventDefault();
    if (!createForm.title.trim() || !createForm.content.trim()) return;
    const created = await api<{ id: number }>("/api/knowledge", { method: "POST", body: JSON.stringify(createForm) });
    setHint("已新建制度。");
    setCreateForm(blank);
    setCreating(false);
    load();
    open(created.id);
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

  async function ragSearch(e: FormEvent) {
    e.preventDefault();
    if (!ragQ.trim()) return;
    setRagBusy(true);
    setRagError("");
    try {
      const data = await api<{ mode: string; hits: Hit[] }>(`/api/knowledge/search?q=${encodeURIComponent(ragQ)}`);
      if (data.hits?.length) {
        setHits(data);
        return;
      }
      const t = ragQ.trim().toLowerCase();
      const local = items
        .filter((d) => [d.title, d.category, d.excerpt].some((x) => (x || "").toLowerCase().includes(t)))
        .map((d) => ({ document_id: d.id, title: d.title, category: d.category, content: d.excerpt }));
      setHits({ mode: data.mode || "keyword", hits: local });
    } catch (err) {
      const t = ragQ.trim().toLowerCase();
      const local = items
        .filter((d) => [d.title, d.category, d.excerpt].some((x) => (x || "").toLowerCase().includes(t)))
        .map((d) => ({ document_id: d.id, title: d.title, category: d.category, content: d.excerpt }));
      if (local.length) {
        setHits({ mode: "keyword", hits: local });
        setRagError("");
      } else {
        setHits(null);
        setRagError(err instanceof Error ? err.message : "检索失败");
      }
    } finally {
      setRagBusy(false);
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="知识库"
        subtitle="点左侧文档只负责编辑。新建用按钮。上方可做语义/关键词检索。"
        actions={
          canWrite ? (
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
            新建制度
          </button>
          ) : null
        }
      />
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      <form onSubmit={ragSearch} className="mb-3 flex gap-2">
        <input className="flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="例如：差评怎么回复" value={ragQ} onChange={(e) => setRagQ(e.target.value)} />
        <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" disabled={ragBusy}>
          {ragBusy ? "检索中…" : "RAG 检索"}
        </button>
      </form>
      {ragError ? <p className="mb-3 text-sm text-red-600">{ragError}</p> : null}
      {hits ? (
        <div className="mb-3 rounded-xl border bg-white p-3 text-sm shadow-sm">
          <div className="mb-1 text-xs text-slate-400">检索方式：{hits.mode === "vector" ? "向量" : "关键词"}</div>
          {hits.hits.length ? (
            hits.hits.map((h, i) => (
              <button key={`${h.document_id}-${i}`} type="button" className="mb-2 block w-full rounded-lg bg-slate-50 px-3 py-2 text-left" onClick={() => open(h.document_id)}>
                <div className="font-medium">{h.title}</div>
                <p className="line-clamp-2 text-xs text-slate-600">{h.content}</p>
              </button>
            ))
          ) : (
            <p className="text-slate-400">没有命中，换个词再试。</p>
          )}
        </div>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="mb-3 flex gap-2"
      >
        <input className="flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="按标题或正文筛选列表" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="rounded-lg border px-3 py-2 text-sm">
          筛选列表
        </button>
      </form>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-2">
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
        </div>
        <aside className="h-fit rounded-xl border bg-white p-4 text-sm shadow-sm lg:sticky lg:top-4">
          {picked ? (
            canWrite ? (
            <form onSubmit={save} className="space-y-2">
              <h2 className="font-semibold">编辑制度</h2>
              <input className={field} placeholder="标题" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <input className={field} placeholder="分类" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              <textarea className={field} rows={12} placeholder="正文" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
                  保存修改
                </button>
                <button type="button" className="rounded-lg border border-red-200 px-3 py-2 text-red-700" onClick={remove}>
                  删除
                </button>
              </div>
            </form>
            ) : (
              <div>
                <h2 className="font-semibold">{picked.title}</h2>
                <p className="mt-1 text-xs text-slate-400">{picked.category}</p>
                <pre className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{form.content}</pre>
              </div>
            )
          ) : (
            <p className="text-slate-500">点左侧一篇查看{canWrite ? "和编辑。新建请用右上角按钮。" : "。改写制度需要主管导入权限。"}</p>
          )}
        </aside>
      </div>
      <Modal open={creating} title="新建制度" onClose={() => setCreating(false)}>
        <form onSubmit={createDoc} className="space-y-2 text-sm">
          <input className={field} placeholder="标题" value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} />
          <input className={field} placeholder="分类" value={createForm.category} onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })} />
          <textarea className={field} rows={8} placeholder="正文" value={createForm.content} onChange={(e) => setCreateForm({ ...createForm, content: e.target.value })} />
          <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
            保存
          </button>
        </form>
      </Modal>
    </PageShell>
  );
}
