"use client";

import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";
import { Modal, PageShell, field } from "@/components/ui";

type Task = {
  id: number;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  source: string;
  due_date: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
};
type Staff = { id: number; name: string; role_name: string };

const PRIORITIES = [
  { id: "high", label: "高" },
  { id: "medium", label: "中" },
  { id: "low", label: "低" },
];

const STATUS_ORDER: Record<string, number> = { in_progress: 0, todo: 1, done: 2 };
const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

function rowCls(status: string) {
  if (status === "done") return "bg-emerald-50/80 text-slate-500";
  if (status === "in_progress") return "bg-blue-50";
  return "bg-white";
}

function priorityCls(priority: string) {
  if (priority === "high") return "border-red-200 bg-red-50 text-red-700";
  if (priority === "medium") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-slate-200 bg-slate-50 text-slate-600";
}

export default function TasksPage() {
  const me = useMe();
  const canWrite = me.permissions.includes("tasks.create");
  const [items, setItems] = useState<Task[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("medium");
  const [creating, setCreating] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  function reload() {
    api<{ items: Task[] }>("/api/tasks").then((d) => setItems(d.items));
    api<{ items: Staff[] }>("/api/tasks/staff")
      .then((d) => setStaff(d.items))
      .catch(() => setStaff([]));
  }

  useEffect(() => {
    reload();
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !canWrite) return;
    setError("");
    setHint("");
    try {
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          priority,
          assignee_id: assignee ? Number(assignee) : undefined,
        }),
      });
      setTitle("");
      setDescription("");
      setPriority("medium");
      setCreating(false);
      setHint("已创建任务。");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
    }
  }

  async function patch(id: number, body: Record<string, unknown>) {
    if (!canWrite) return;
    setError("");
    try {
      await api(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失败");
    }
  }

  async function setStatus(id: number, status: string) {
    await patch(id, { status });
  }

  async function remove(id: number, title: string) {
    if (!canWrite) return;
    if (!window.confirm(`删除任务「${title}」？`)) return;
    setError("");
    setHint("");
    try {
      await api(`/api/tasks/${id}`, { method: "DELETE" });
      setHint("已删除。");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  async function clearDone() {
    if (!canWrite) return;
    if (!window.confirm("清空全部已完成任务？此操作不能撤销。")) return;
    setError("");
    setHint("");
    try {
      const data = await api<{ deleted: number }>("/api/tasks/completed", { method: "DELETE" });
      setHint(`已清理 ${data.deleted} 条完成任务。`);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "清理失败");
    }
  }

  const shown = useMemo(() => {
    const filtered = items.filter((t) => {
      if (filterStatus === "todo" && (t.status === "in_progress" || t.status === "done")) return false;
      if (filterStatus !== "all" && filterStatus !== "todo" && t.status !== filterStatus) return false;
      if (filterAssignee !== "all" && String(t.assignee_id || "") !== filterAssignee) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const sa = STATUS_ORDER[a.status] ?? 9;
      const sb = STATUS_ORDER[b.status] ?? 9;
      if (sa !== sb) return sa - sb;
      const pa = PRIORITY_ORDER[a.priority] ?? 9;
      const pb = PRIORITY_ORDER[b.priority] ?? 9;
      if (pa !== pb) return pa - pb;
      return b.id - a.id;
    });
  }, [items, filterStatus, filterAssignee]);

  const doneCount = items.filter((t) => t.status === "done").length;
  const firstDoneAt = shown.findIndex((t) => t.status === "done");

  return (
    <PageShell>
      <PageHeader
        title="任务管理"
        subtitle="未完成在上、已完成沉底。新建可填标题和说明；任意状态都能删除。"
        actions={
          <div className="flex flex-wrap gap-2">
            {canWrite && doneCount ? (
              <button type="button" className="rounded-lg border px-3 py-2 text-sm text-slate-700" onClick={() => void clearDone()}>
                清理已完成（{doneCount}）
              </button>
            ) : null}
            {canWrite ? (
              <button
                type="button"
                className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white"
                onClick={() => {
                  setTitle("");
                  setDescription("");
                  setPriority("medium");
                  setCreating(true);
                }}
              >
                新建任务
              </button>
            ) : null}
          </div>
        }
      />
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      {canWrite ? null : (
        <p className="mb-3 text-sm text-slate-500">当前身份只读，不能建任务、改优先级或删除。</p>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <select className="rounded-lg border px-3 py-2 text-sm" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="all">全部状态</option>
          <option value="todo">待处理</option>
          <option value="in_progress">进行中</option>
          <option value="done">已完成</option>
        </select>
        <select className="rounded-lg border px-3 py-2 text-sm" value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)}>
          <option value="all">全部指派人</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">任务</th>
              <th className="px-3 py-2 font-medium">优先级</th>
              <th className="px-3 py-2 font-medium">指派人</th>
              <th className="px-3 py-2 font-medium">状态</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {shown.map((t, i) => (
              <Fragment key={t.id}>
                {firstDoneAt > 0 && i === firstDoneAt ? (
                  <tr className="border-t bg-slate-50">
                    <td className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400" colSpan={5}>
                      已完成
                    </td>
                  </tr>
                ) : null}
                <tr className={`border-t ${rowCls(t.status)}`}>
                  <td className="px-3 py-2">
                    <div className={`font-medium ${t.status === "done" ? "line-through" : ""}`}>
                      #{t.id} {t.title}
                    </div>
                    {t.description ? <div className="text-xs text-slate-500">{t.description}</div> : null}
                  </td>
                  <td className="px-3 py-2">
                    {canWrite ? (
                      <select
                        className={`rounded border px-1.5 py-0.5 text-xs font-medium ${priorityCls(t.priority)}`}
                        value={t.priority}
                        onChange={(e) => void patch(t.id, { priority: e.target.value })}
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${priorityCls(t.priority)}`}>
                        {PRIORITIES.find((p) => p.id === t.priority)?.label || t.priority}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {staff.length && canWrite ? (
                      <select
                        className="rounded border bg-white px-1 py-0.5"
                        value={t.assignee_id || ""}
                        onChange={(e) => void patch(t.id, { assignee_id: Number(e.target.value) })}
                      >
                        {staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      t.assignee_name || "—"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="inline-flex overflow-hidden rounded-lg border text-xs">
                      <button
                        type="button"
                        disabled={!canWrite || t.status === "todo"}
                        className={`px-2.5 py-1 ${t.status === "todo" ? "bg-slate-700 font-semibold text-white" : "bg-white text-slate-500 hover:bg-slate-50 disabled:hover:bg-white"}`}
                        onClick={() => void setStatus(t.id, "todo")}
                      >
                        待处理
                      </button>
                      <button
                        type="button"
                        disabled={!canWrite || t.status === "in_progress"}
                        className={`border-l px-2.5 py-1 ${t.status === "in_progress" ? "bg-blue-600 font-semibold text-white" : "bg-white text-blue-700 hover:bg-blue-50 disabled:hover:bg-white"}`}
                        onClick={() => void setStatus(t.id, "in_progress")}
                      >
                        进行中
                      </button>
                      <button
                        type="button"
                        disabled={!canWrite || t.status === "done"}
                        className={`border-l px-2.5 py-1 ${t.status === "done" ? "bg-emerald-600 font-semibold text-white" : "bg-white text-emerald-700 hover:bg-emerald-50 disabled:hover:bg-white"}`}
                        onClick={() => void setStatus(t.id, "done")}
                      >
                        已完成
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {canWrite ? (
                      <button
                        type="button"
                        className="rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700"
                        onClick={() => void remove(t.id, t.title)}
                      >
                        删除
                      </button>
                    ) : null}
                  </td>
                </tr>
              </Fragment>
            ))}
            {shown.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-sm text-slate-400" colSpan={5}>
                  没有符合筛选的任务。
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
      <Modal open={creating} title="新建任务" onClose={() => setCreating(false)}>
        <form onSubmit={create} className="space-y-3 text-sm">
          <label className="block">
            <span className="text-xs text-slate-500">标题</span>
            <input
              className={`${field} mt-1 text-base font-medium`}
              placeholder="任务标题"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">说明（可选）</span>
            <textarea
              className={`${field} mt-1`}
              rows={3}
              placeholder="补充说明"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-xs text-slate-500">优先级</span>
              <select className={`${field} mt-1`} value={priority} onChange={(e) => setPriority(e.target.value)}>
                {PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">指派人</span>
              <select className={`${field} mt-1`} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">指派给我</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {error && creating ? <p className="text-red-600">{error}</p> : null}
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
              创建
            </button>
            <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setCreating(false)}>
              取消
            </button>
          </div>
        </form>
      </Modal>
    </PageShell>
  );
}
