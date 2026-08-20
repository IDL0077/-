"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

type Approval = {
  id: number;
  action_type: string;
  payload_json: Record<string, unknown>;
  status: string;
  requester_name: string;
  created_at: string;
  decision_note: string | null;
};

export default function ApprovalsPage() {
  const [items, setItems] = useState<Approval[]>([]);
  const [error, setError] = useState("");

  function reload() {
    api<{ items: Approval[] }>("/api/approvals")
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    reload();
  }, []);

  async function decide(id: number, action: "approve" | "reject") {
    await api(`/api/approvals/${id}/${action}`, { method: "POST", body: JSON.stringify({ note: action }) });
    reload();
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="审批中心" subtitle="预算写入以本页批准为准。投手可提交，主管可执行。" />
      <div className="space-y-3">
        {items.map((a) => (
          <div key={a.id} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex justify-between">
              <div className="font-medium">
                #{a.id} {a.action_type} · {a.status}
              </div>
              <div className="text-xs text-slate-400">{a.requester_name}</div>
            </div>
            <pre className="mt-2 overflow-auto text-xs text-slate-600">{JSON.stringify(a.payload_json, null, 2)}</pre>
            {a.status === "pending" ? (
              <div className="mt-3 flex gap-2">
                <button className="rounded bg-blue-600 px-3 py-1 text-sm text-white" onClick={() => decide(a.id, "approve")}>
                  批准并执行
                </button>
                <button className="rounded border px-3 py-1 text-sm" onClick={() => decide(a.id, "reject")}>
                  驳回
                </button>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-400">{a.decision_note}</p>
            )}
          </div>
        ))}
        {items.length === 0 ? (
          <p className="text-sm text-slate-400">暂无审批单。可在右侧助手中让投手「下调低 ROAS 预算」。</p>
        ) : null}
      </div>
    </div>
  );
}
