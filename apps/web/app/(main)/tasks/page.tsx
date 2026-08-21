"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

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

export default function TasksPage() {
  const [items, setItems] = useState<Task[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");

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
    if (!title.trim()) return;
    await api("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title, priority: "high", assignee_id: assignee ? Number(assignee) : undefined }),
    });
    setTitle("");
    reload();
  }

  async function setStatus(id: number, status: string) {
    await api(`/api/tasks/${id}?status=${status}`, { method: "PATCH" });
    reload();
  }

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="任务管理" subtitle="看板里发现的问题，落到可跟进事项。也可以让右侧助手代建。" />
      <form onSubmit={create} className="flex gap-3">
        <input
          className="flex-1 rounded-lg border bg-white px-3 py-2"
          placeholder="新建任务"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select className="rounded-lg border px-3 py-2 text-sm" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">指派给我</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button className="rounded-lg bg-blue-600 px-4 text-sm font-medium text-white">创建</button>
      </form>
      <div className="space-y-3">
        {items.map((t) => (
          <div key={t.id} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="font-medium">
                #{t.id} {t.title}
              </div>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs uppercase text-slate-500">{t.status}</span>
            </div>
            {t.description ? <p className="mt-1 text-sm text-slate-500">{t.description}</p> : null}
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
              <span>{t.priority}</span>
              <span>{t.source}</span>
              <span>{t.assignee_name}</span>
              {staff.length ? (
                <select
                  className="rounded border px-1 py-0.5"
                  value={t.assignee_id || ""}
                  onChange={(e) =>
                    api(`/api/tasks/${t.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ assignee_id: Number(e.target.value) }),
                    }).then(reload)
                  }
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <button className="font-semibold text-blue-700" onClick={() => setStatus(t.id, "in_progress")}>
                进行中
              </button>
              <button className="font-semibold text-blue-700" onClick={() => setStatus(t.id, "done")}>
                完成
              </button>
            </div>
          </div>
        ))}
        {items.length === 0 ? <p className="text-sm text-slate-400">暂无任务。</p> : null}
      </div>
    </div>
  );
}
