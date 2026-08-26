"use client";

import Link from "next/link";

export type InboxAlert = { level: string; title: string; hint: string };
export type InboxTask = { id: number; title: string; priority: string; status: string };
export type InboxApproval = { id: number; action_type: string; requester_name: string; severity?: string };

export type InboxData = {
  alerts: InboxAlert[];
  tasks: InboxTask[];
  approvals: InboxApproval[];
};

function priorityLabel(priority: string) {
  if (priority === "high") return "高优任务";
  if (priority === "medium") return "中优任务";
  return "任务";
}

function priorityClass(priority: string) {
  if (priority === "high") return "bg-red-100 text-red-700";
  if (priority === "medium") return "bg-amber-100 text-amber-800";
  return "bg-sky-100 text-sky-800";
}

function alertClass(level: string) {
  if (level === "crit") return "font-semibold text-red-700";
  if (level === "warn") return "font-semibold text-amber-700";
  return "font-semibold text-emerald-700";
}

export function WorkbenchInbox({ data }: { data: InboxData | null }) {
  const approvals = data?.approvals || [];
  const tasks = data?.tasks || [];
  const alerts = data?.alerts || [];
  const pendingCount = approvals.length + tasks.length;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <section className="rounded-xl border bg-white shadow-sm">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">待处理事项</h2>
          <span className="text-[11px] text-slate-400">{pendingCount ? `${pendingCount} 项` : "暂无"}</span>
        </div>
        <ul className="max-h-56 space-y-1 overflow-auto px-4 py-3 text-sm">
          {approvals.map((a) => (
            <li key={`a-${a.id}`}>
              <Link href="/approvals" className="flex items-center gap-2 text-slate-700 hover:text-blue-700">
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    a.severity === "high" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {a.severity === "high" ? "紧急审批" : "审批"}
                </span>
                <span className="truncate">
                  {a.action_type} · {a.requester_name}
                </span>
              </Link>
            </li>
          ))}
          {tasks.slice(0, 8).map((t) => (
            <li key={`t-${t.id}`}>
              <Link href="/tasks" className="flex items-center gap-2 text-slate-700 hover:text-blue-700">
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${priorityClass(t.priority)}`}>
                  {priorityLabel(t.priority)}
                </span>
                <span className="truncate">{t.title}</span>
              </Link>
            </li>
          ))}
          {!approvals.length && !tasks.length ? <li className="text-slate-400">暂无待办</li> : null}
        </ul>
      </section>

      <section className="rounded-xl border bg-white shadow-sm">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">重要提醒</h2>
          <Link href="/alerts" className="text-[11px] font-medium text-blue-600">
            预警规则
          </Link>
        </div>
        <ul className="max-h-56 space-y-2 overflow-auto px-4 py-3 text-sm">
          {alerts.slice(0, 8).map((a, i) => (
            <li key={i} className="leading-5 text-slate-700">
              <span className={alertClass(a.level)}>{a.title}</span>
              {a.hint ? <div className="text-xs text-slate-500">{a.hint}</div> : null}
            </li>
          ))}
          {!alerts.length ? <li className="text-slate-400">暂无预警</li> : null}
        </ul>
      </section>
    </div>
  );
}
