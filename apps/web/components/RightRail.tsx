"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";

type Delegation = { id: string; label: string };
type Msg = { role: "user" | "assistant"; text: string; pending?: number | null; runId?: string; delegations?: Delegation[] };

type Rail = {
  questions: string[];
};

export function RightRail({ refreshKey, onClose }: { refreshKey: number; onClose?: () => void }) {
  const me = useMe();
  const [rail, setRail] = useState<Rail | null>(null);
  const [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<Rail>("/api/dashboard/rail").then(setRail).catch(() => setRail({ questions: [] }));
  }, [me.role, refreshKey]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [msgs, busy]);

  async function send(text?: string) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setBusy(true);
    try {
      const data = await api<{
        answer: string;
        pending_approval_id: number | null;
        run_id: string;
        delegations?: Delegation[];
      }>("/api/agent/chat", { method: "POST", body: JSON.stringify({ message }) });
      setMsgs((m) => [
        ...m,
        { role: "assistant", text: data.answer, pending: data.pending_approval_id, runId: data.run_id, delegations: data.delegations },
      ]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: e instanceof Error ? e.message : "失败" }]);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  return (
    <aside className="flex h-full min-h-0 w-full flex-col bg-white">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
          <div>
            <div className="text-sm font-semibold">店舵 Copilot</div>
            <p className="text-xs text-slate-500">AI 智能助手 · 改预算走审批。</p>
          </div>
          {onClose ? (
            <button
              type="button"
              className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={onClose}
            >
              收起
            </button>
          ) : null}
        </div>
        <div ref={box} className="min-h-0 flex-1 space-y-2 overflow-auto px-3 py-3">
          {msgs.length === 0 ? (
            <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              我可以根据经营数据帮你找异常、给建议。下面是当前身份常用问法。
            </div>
          ) : null}
          {msgs.map((m, i) => (
            <div
              key={i}
              className={
                m.role === "user"
                  ? "ml-6 rounded-lg bg-blue-600 px-3 py-2 text-xs text-white"
                  : "mr-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-800"
              }
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.delegations?.length ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {m.delegations.map((d) => (
                    <span key={d.id} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">
                      {d.label}
                    </span>
                  ))}
                </div>
              ) : null}
              {m.pending ? (
                <Link href="/approvals" className="mt-1 inline-block text-[11px] text-amber-700">
                  待审批 #{m.pending}
                </Link>
              ) : null}
              {m.runId ? (
                <Link href={`/trace?run=${m.runId}`} className="mt-1 ml-2 inline-block text-[11px] text-blue-700">
                  Trace
                </Link>
              ) : null}
            </div>
          ))}
          {busy ? <div className="text-xs text-slate-400">正在分析…</div> : null}
        </div>
        <div className="flex flex-wrap gap-1 px-3 pb-2">
          {(rail?.questions || []).map((q) => (
            <button
              key={q}
              type="button"
              className="rounded-full border px-2 py-0.5 text-[11px] text-slate-600 hover:border-blue-400"
              onClick={() => void send(q)}
            >
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={onSubmit} className="flex gap-2 border-t px-3 py-2">
          <input
            className="flex-1 rounded-md border px-2 py-1.5 text-xs"
            placeholder="输入问题，例如为什么 GMV 下降"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="rounded-md bg-blue-600 px-3 text-xs font-semibold text-white">发送</button>
        </form>
      </div>
    </aside>
  );
}
