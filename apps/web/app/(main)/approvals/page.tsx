"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";
import { PageShell } from "@/components/ui";

type Approval = {
  id: number;
  action_type: string;
  payload_json: Record<string, unknown>;
  status: string;
  requester_name: string;
  created_at: string;
  decision_note: string | null;
  severity?: string;
};

function tone(a: Approval) {
  if (a.status === "approved") return "border-emerald-200 bg-emerald-50/70";
  if (a.status === "rejected") return "border-slate-200 bg-slate-50";
  if (a.severity === "high") return "border-red-300 bg-red-50";
  return "border-amber-300 bg-amber-50";
}

function badge(a: Approval) {
  if (a.status === "approved") return "bg-emerald-200 text-emerald-800";
  if (a.status === "rejected") return "bg-slate-200 text-slate-600";
  if (a.severity === "high") return "bg-red-200 text-red-800";
  return "bg-amber-200 text-amber-800";
}

function label(a: Approval) {
  if (a.status !== "pending") return a.status;
  return a.severity === "high" ? "紧急 · 待审" : "一般 · 待审";
}

export default function ApprovalsPage() {
  const me = useMe();
  const canDecide = me.permissions.includes("approvals.decide");
  const [items, setItems] = useState<Approval[]>([]);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  function reload() {
    api<{ items: Approval[] }>("/api/approvals")
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    reload();
  }, []);

  async function decide(id: number, action: "approve" | "reject") {
    setHint("");
    try {
      await api(`/api/approvals/${id}/${action}`, { method: "POST", body: JSON.stringify({ note: action }) });
      reload();
    } catch (e) {
      setHint(e instanceof Error ? e.message : "操作失败");
    }
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;

  return (
    <PageShell>
      <PageHeader
        title="审批中心"
        subtitle={
          canDecide
            ? "待审单按严重性上色：下调预算为红色紧急，其它待审为橙色。"
            : "你可以提交和查看自己的方案；批准/驳回需要主管权限。"
        }
      />
      {hint ? <p className="mb-3 text-sm text-red-600">{hint}</p> : null}
      <div className="space-y-3">
          {items.map((a) => (
            <div key={a.id} className={`rounded-xl border p-4 shadow-sm ${tone(a)}`}>
              <div className="flex justify-between gap-2">
                <div className="font-medium">
                  #{a.id} {a.action_type}
                </div>
                <span className={`rounded px-2 py-0.5 text-[10px] ${badge(a)}`}>{label(a)}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">{a.requester_name}</div>
              <pre className="mt-2 overflow-auto text-xs text-slate-600">{JSON.stringify(a.payload_json, null, 2)}</pre>
              {a.status === "pending" && canDecide ? (
                <div className="mt-3 flex gap-2">
                  <button className="rounded bg-blue-600 px-3 py-1 text-sm text-white" onClick={() => decide(a.id, "approve")}>
                    批准并执行
                  </button>
                  <button className="rounded border px-3 py-1 text-sm" onClick={() => decide(a.id, "reject")}>
                    驳回
                  </button>
                </div>
              ) : a.status === "pending" ? (
                <p className="mt-2 text-xs text-slate-500">等待主管审批。</p>
              ) : (
                <p className="mt-2 text-xs text-slate-400">{a.decision_note}</p>
              )}
            </div>
          ))}
          {items.length === 0 ? <p className="text-sm text-slate-400">暂无审批单。可在店舵 Copilot 里让投手「下调低 ROAS 预算」。</p> : null}
        </div>
    </PageShell>
  );
}
