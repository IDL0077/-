"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";
import { Modal, PageShell, ScrollCard, field } from "@/components/ui";

type Lead = {
  id: number;
  name: string;
  company: string;
  contact: string;
  stage: string;
  potential: string;
  channel: string;
  city: string;
  note: string;
  owner_name: string | null;
  next_follow_at?: string | null;
};
type Follow = { id: number; content: string; author: string | null; created_at: string };

const STAGES = [
  { id: "all", label: "全部" },
  { id: "new", label: "新线索" },
  { id: "contacted", label: "已联系" },
  { id: "converted", label: "已转化" },
  { id: "invalid", label: "无效" },
];
const empty = { name: "", company: "", contact: "", stage: "new", potential: "medium", channel: "", city: "", note: "", next_follow_at: "" };

export default function CrmPage() {
  const me = useMe();
  const canWrite = me.permissions.includes("customers.read") && !me.permissions.includes("data.summary_only");
  const [stage, setStage] = useState("all");
  const [items, setItems] = useState<Lead[]>([]);
  const [form, setForm] = useState(empty);
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<Lead | null>(null);
  const [edit, setEdit] = useState(empty);
  const [follows, setFollows] = useState<Follow[]>([]);
  const [note, setNote] = useState("");
  const [nextAt, setNextAt] = useState("");
  const [cal, setCal] = useState<Lead[]>([]);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [q, setQ] = useState("");

  function load(st = stage) {
    api<{ items: Lead[] }>(`/api/crm/leads${st === "all" ? "" : `?stage=${st}`}`)
      .then((d) => {
        setItems(d.items);
        setPicked((cur) => {
          if (!cur) return cur;
          const next = d.items.find((x) => x.id === cur.id) || null;
          if (next) setEdit({ ...empty, ...next, next_follow_at: next.next_follow_at || "" });
          return next;
        });
      })
      .catch((e) => setError(e.message));
    api<{ items: Lead[] }>("/api/crm/calendar")
      .then((d) => setCal(d.items))
      .catch(() => setCal([]));
  }

  useEffect(() => {
    load("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function open(lead: Lead) {
    setPicked(lead);
    setEdit({
      name: lead.name,
      company: lead.company,
      contact: lead.contact,
      stage: lead.stage,
      potential: lead.potential,
      channel: lead.channel,
      city: lead.city,
      note: lead.note,
      next_follow_at: lead.next_follow_at || "",
    });
    setHint("");
    api<{ items: Follow[] }>(`/api/crm/leads/${lead.id}/followups`).then((d) => setFollows(d.items));
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setError("");
    try {
      await api("/api/crm/leads", {
        method: "POST",
        body: JSON.stringify({ ...form, next_follow_at: form.next_follow_at || null }),
      });
      setForm(empty);
      setCreating(false);
      setHint("已新建线索。");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "新建失败");
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!picked) return;
    setError("");
    try {
      await api(`/api/crm/leads/${picked.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...edit, next_follow_at: edit.next_follow_at || null }),
      });
      setHint("已保存线索。");
      load();
      api<{ items: Follow[] }>(`/api/crm/leads/${picked.id}/followups`).then((d) => setFollows(d.items));
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    }
  }

  async function removeLead() {
    if (!picked) return;
    if (!window.confirm(`删除线索 ${picked.name}？跟进记录会一起删。`)) return;
    setError("");
    try {
      await api(`/api/crm/leads/${picked.id}`, { method: "DELETE" });
      setPicked(null);
      setHint("已删除线索。");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  async function addFollow(e: FormEvent) {
    e.preventDefault();
    if (!picked || !note.trim()) return;
    setError("");
    try {
      await api(`/api/crm/leads/${picked.id}/followups`, {
        method: "POST",
        body: JSON.stringify({ content: note, next_at: nextAt || null }),
      });
      setNote("");
      setNextAt("");
      open({ ...picked, ...edit, id: picked.id });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "跟进失败");
    }
  }

  const shown = items.filter((l) => {
    const t = q.trim();
    if (!t) return true;
    return [l.name, l.company, l.city, l.channel, l.contact].some((x) => (x || "").includes(t));
  });

  return (
    <PageShell>
      <PageHeader
        title="客户开发"
        subtitle="点线索看详情。新建用右上角按钮，不会挤开已打开的客户。"
        actions={
          canWrite ? (
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
            新建线索
          </button>
          ) : null
        }
      />
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      <div className="mb-3 flex flex-wrap gap-2">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`rounded-lg px-3 py-1.5 text-sm ${stage === s.id ? "bg-blue-600 text-white" : "border bg-white"}`}
            onClick={() => {
              setStage(s.id);
              load(s.id);
            }}
          >
            {s.label}
          </button>
        ))}
        <input className="rounded-lg border px-3 py-1.5 text-sm" placeholder="搜联系人 / 公司 / 城市" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ScrollCard
          maxH="70vh"
          header={
            <div className="px-4 py-3 text-sm font-semibold">
              线索列表 <span className="font-normal text-slate-400">{shown.length}</span>
            </div>
          }
        >
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">线索</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">阶段</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">潜力</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">渠道</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.id} className={`cursor-pointer border-t hover:bg-slate-50 ${picked?.id === l.id ? "bg-blue-50" : ""}`} onClick={() => open(l)}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-slate-500">
                      {l.company} · {l.city}
                    </div>
                  </td>
                  <td className="px-3 py-2">{STAGES.find((s) => s.id === l.stage)?.label || l.stage}</td>
                  <td className="px-3 py-2">{l.potential}</td>
                  <td className="px-3 py-2">{l.channel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollCard>
        <div className="space-y-3 lg:sticky lg:top-4">
          {picked ? (
            <div className="space-y-3 rounded-xl border bg-white p-4 text-sm shadow-sm">
              <form onSubmit={canWrite ? saveEdit : (e) => e.preventDefault()} className="space-y-2">
                <h2 className="font-semibold">线索详情</h2>
                <input className={field} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                <input className={field} placeholder="公司" value={edit.company} onChange={(e) => setEdit({ ...edit, company: e.target.value })} />
                <input className={field} placeholder="电话" value={edit.contact} onChange={(e) => setEdit({ ...edit, contact: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <select className={field} value={edit.stage} onChange={(e) => setEdit({ ...edit, stage: e.target.value })}>
                    {STAGES.filter((s) => s.id !== "all").map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <input className={field} placeholder="渠道" value={edit.channel} onChange={(e) => setEdit({ ...edit, channel: e.target.value })} />
                </div>
                <textarea className={field} rows={2} placeholder="备注" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
                <label className="block text-xs text-slate-500">
                  下次跟进
                  <input type="date" className={`${field} mt-1`} value={edit.next_follow_at} onChange={(e) => setEdit({ ...edit, next_follow_at: e.target.value })} />
                </label>
                <div className="flex gap-2">
                  {canWrite ? (
                    <>
                  <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
                    保存修改
                  </button>
                  <button type="button" className="rounded-lg border border-red-200 px-3 py-2 text-red-700" onClick={removeLead}>
                    删除
                  </button>
                    </>
                  ) : null}
                </div>
              </form>
              {canWrite ? (
              <form onSubmit={addFollow} className="space-y-2">
                <input className={field} placeholder="跟进记录" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="flex gap-2">
                  <input type="date" className="flex-1 rounded-lg border px-3 py-2" value={nextAt} onChange={(e) => setNextAt(e.target.value)} />
                  <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
                    记下
                  </button>
                </div>
              </form>
              ) : null}
              <ul className="space-y-2">
                {follows.map((f) => (
                  <li key={f.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    <div>{f.content}</div>
                    <div className="text-[11px] text-slate-400">{f.author}</div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl border bg-white p-4 text-sm text-slate-500 shadow-sm">点左侧线索查看详情。需要新增请点右上角「新建线索」。</div>
          )}
          {cal.length ? (
            <div className="rounded-xl border bg-white p-4 text-sm shadow-sm">
              <h2 className="font-semibold">跟进日历</h2>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {cal.map((c) => (
                  <li key={c.id}>
                    {c.next_follow_at} · {c.name} {c.company}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
      <Modal open={creating} title="新建线索" onClose={() => setCreating(false)}>
        <form onSubmit={create} className="space-y-2 text-sm">
          <input className={field} placeholder="联系人" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className={field} placeholder="公司 / 渠道名" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
          <input className={field} placeholder="电话" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <select className={field} value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
              {STAGES.filter((s) => s.id !== "all").map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <input className={field} placeholder="渠道" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input className={field} placeholder="城市" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            <select className={field} value={form.potential} onChange={(e) => setForm({ ...form, potential: e.target.value })}>
              <option value="high">高潜力</option>
              <option value="medium">中潜力</option>
              <option value="low">低潜力</option>
            </select>
          </div>
          <label className="block text-xs text-slate-500">
            下次跟进
            <input type="date" className={`${field} mt-1`} value={form.next_follow_at} onChange={(e) => setForm({ ...form, next_follow_at: e.target.value })} />
          </label>
          <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-white">
            保存
          </button>
        </form>
      </Modal>
    </PageShell>
  );
}
