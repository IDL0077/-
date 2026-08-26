"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";
import { Modal, PageShell, field } from "@/components/ui";

type Sop = { id: number; title: string; stage: string; steps: string; script: string; notes: string };
const blank = { title: "", stage: "ops", steps: "", script: "", notes: "" };

export default function SopsPage() {
  const me = useMe();
  const canWrite = me.permissions.includes("data.import");
  const [items, setItems] = useState<Sop[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  function reload() {
    api<{ items: Sop[] }>("/api/sops")
      .then((d) => setItems(d.items))
      .catch(() => setItems([]));
  }

  useEffect(() => {
    reload();
  }, []);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return items;
    return items.filter((s) =>
      [s.title, s.stage, s.steps, s.script, s.notes].some((x) => (x || "").toLowerCase().includes(t)),
    );
  }, [items, q]);

  function startCreate() {
    setEditing(null);
    setForm(blank);
    setOpen(true);
  }

  function startEdit(s: Sop) {
    setEditing(s.id);
    setForm({ title: s.title, stage: s.stage, steps: s.steps, script: s.script, notes: s.notes });
    setOpen(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setError("");
    setHint("");
    try {
      if (editing) {
        await api(`/api/sops/${editing}`, { method: "PATCH", body: JSON.stringify(form) });
        setHint("已更新 SOP。");
      } else {
        await api("/api/sops", { method: "POST", body: JSON.stringify(form) });
        setHint("已新建 SOP。");
      }
      setForm(blank);
      setEditing(null);
      setOpen(false);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    }
  }

  async function remove(id: number) {
    if (!window.confirm("删除这条 SOP？")) return;
    setError("");
    try {
      await api(`/api/sops/${id}`, { method: "DELETE" });
      if (editing === id) {
        setEditing(null);
        setForm(blank);
        setOpen(false);
      }
      setHint("已删除 SOP。");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  async function copy(s: Sop) {
    await navigator.clipboard.writeText(s.script || s.steps);
    setCopied(s.id);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <PageShell>
      <PageHeader
        title="SOP"
        subtitle="输入关键词即时筛选标题、阶段、步骤和话术。"
        actions={
          canWrite ? (
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={startCreate}>
              新建 SOP
            </button>
          ) : null
        }
      />
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      <input
        className="mb-4 w-full rounded-lg border px-3 py-2 text-sm"
        placeholder="搜标题 / 阶段 / 步骤 / 话术"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {!canWrite ? <p className="mb-3 text-sm text-slate-500">当前身份只读 SOP。改写需要主管导入权限。</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((s) => (
          <article key={s.id} className="flex flex-col rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <button type="button" className="text-left" onClick={() => (canWrite ? startEdit(s) : undefined)}>
                <h2 className="font-semibold">{s.title}</h2>
                <p className="text-xs text-slate-400">{s.stage}</p>
              </button>
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                <button type="button" className="rounded-lg border px-2 py-1 text-xs" onClick={() => copy(s)}>
                  {copied === s.id ? "已复制" : "复制话术"}
                </button>
                {canWrite ? (
                  <button type="button" className="rounded-lg border px-2 py-1 text-xs" onClick={() => startEdit(s)}>
                    编辑
                  </button>
                ) : null}
                {canWrite ? (
                  <button type="button" className="rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700" onClick={() => remove(s.id)}>
                    删除
                  </button>
                ) : null}
              </div>
            </div>
            <pre className="mt-3 flex-1 whitespace-pre-wrap text-sm text-slate-700">{s.steps || "暂无步骤"}</pre>
            {s.script ? <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{s.script}</p> : null}
            {s.notes ? <p className="mt-2 text-xs text-slate-500">{s.notes}</p> : null}
          </article>
        ))}
        {shown.length === 0 ? <p className="p-3 text-sm text-slate-400 sm:col-span-2 xl:col-span-3">没有匹配的 SOP。</p> : null}
      </div>
      <Modal open={open} title={editing ? `编辑 SOP #${editing}` : "新建 SOP"} onClose={() => setOpen(false)} wide>
        <form onSubmit={save} className="space-y-2 text-sm">
          <input className={field} placeholder="标题" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className={field} placeholder="阶段，如 replenish / ads" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} />
          <textarea className={field} rows={6} placeholder="步骤" value={form.steps} onChange={(e) => setForm({ ...form, steps: e.target.value })} />
          <textarea className={field} rows={4} placeholder="话术" value={form.script} onChange={(e) => setForm({ ...form, script: e.target.value })} />
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
              {editing ? "保存修改" : "创建"}
            </button>
            <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setOpen(false)}>
              取消
            </button>
          </div>
        </form>
      </Modal>
    </PageShell>
  );
}
