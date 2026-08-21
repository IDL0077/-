"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

type Sop = { id: number; title: string; stage: string; steps: string; script: string; notes: string };
const blank = { title: "", stage: "ops", steps: "", script: "", notes: "" };

export default function SopsPage() {
  const [items, setItems] = useState<Sop[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [hint, setHint] = useState("");

  function reload() {
    api<{ items: Sop[] }>("/api/sops").then((d) => setItems(d.items));
  }

  useEffect(() => {
    reload();
  }, []);

  function startEdit(s: Sop) {
    setEditing(s.id);
    setForm({ title: s.title, stage: s.stage, steps: s.steps, script: s.script, notes: s.notes });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    if (editing) {
      await api(`/api/sops/${editing}`, { method: "PATCH", body: JSON.stringify(form) });
      setHint("已更新 SOP。");
    } else {
      await api("/api/sops", { method: "POST", body: JSON.stringify(form) });
      setHint("已新建 SOP。");
    }
    setForm(blank);
    setEditing(null);
    reload();
  }

  async function remove(id: number) {
    if (!window.confirm("删除这条 SOP？")) return;
    await api(`/api/sops/${id}`, { method: "DELETE" });
    if (editing === id) {
      setEditing(null);
      setForm(blank);
    }
    setHint("已删除 SOP。");
    reload();
  }

  async function copy(s: Sop) {
    await navigator.clipboard.writeText(s.script || s.steps);
    setCopied(s.id);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="p-6">
      <PageHeader title="SOP" subtitle="补货、差评、审批、低 ROAS 的阶段模板。点卡片可改，也可删除。" />
      {hint ? <p className="mb-3 text-sm text-emerald-700">{hint}</p> : null}
      <form onSubmit={save} className="mb-5 grid gap-2 rounded-xl border bg-white p-4 text-sm shadow-sm md:grid-cols-2">
        <div className="md:col-span-2 text-sm font-semibold">{editing ? `编辑 SOP #${editing}` : "新建 SOP"}</div>
        <input className="rounded-lg border px-3 py-2" placeholder="标题" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input className="rounded-lg border px-3 py-2" placeholder="阶段，如 replenish / ads" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} />
        <textarea className="rounded-lg border px-3 py-2 md:col-span-2" rows={2} placeholder="步骤" value={form.steps} onChange={(e) => setForm({ ...form, steps: e.target.value })} />
        <textarea className="rounded-lg border px-3 py-2 md:col-span-2" rows={2} placeholder="话术" value={form.script} onChange={(e) => setForm({ ...form, script: e.target.value })} />
        <div className="flex gap-2">
          <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
            {editing ? "保存修改" : "新建"}
          </button>
          {editing ? (
            <button
              type="button"
              className="rounded-lg border px-3 py-2"
              onClick={() => {
                setEditing(null);
                setForm(blank);
              }}
            >
              取消
            </button>
          ) : null}
        </div>
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((s) => (
          <article key={s.id} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <button type="button" className="text-left" onClick={() => startEdit(s)}>
                <h2 className="font-semibold">{s.title}</h2>
                <p className="text-xs text-slate-400">{s.stage}</p>
              </button>
              <div className="flex gap-1">
                <button type="button" className="rounded-lg border px-2 py-1 text-xs" onClick={() => copy(s)}>
                  {copied === s.id ? "已复制" : "复制话术"}
                </button>
                <button type="button" className="rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700" onClick={() => remove(s.id)}>
                  删除
                </button>
              </div>
            </div>
            <pre className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{s.steps}</pre>
            {s.script ? <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{s.script}</p> : null}
            {s.notes ? <p className="mt-2 text-xs text-slate-500">{s.notes}</p> : null}
          </article>
        ))}
      </div>
    </div>
  );
}
