"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { PageHeader } from "@/components/PageHeader";

type Msg = { role: "user" | "assistant"; text: string; pending?: number | null; runId?: string };

export default function AssistantPage() {
  const me = useMe();
  const [questions, setQuestions] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ questions: string[] }>("/api/dashboard/rail")
      .then((d) => setQuestions(d.questions || []))
      .catch(() => setQuestions([]));
    field.current?.focus();
  }, [me.role]);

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
      const data = await api<{ answer: string; pending_approval_id: number | null; run_id: string }>(
        "/api/agent/chat",
        { method: "POST", body: JSON.stringify({ message }) },
      );
      setMsgs((m) => [...m, { role: "assistant", text: data.answer, pending: data.pending_approval_id, runId: data.run_id }]);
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
    <div className="flex min-h-0 flex-1 flex-col p-6">
      <PageHeader
        title="运营助手"
        subtitle={`${me.role_name} · 查数、归因、建任务；改预算需要审批后才会执行。`}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-white shadow-sm">
        <div ref={box} className="min-h-0 flex-1 space-y-3 overflow-auto px-5 py-4">
          {msgs.length === 0 ? (
            <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-600">
              直接提问，或点下面当前身份的常用问法。分析过程可在 Trace 里核对。
            </div>
          ) : null}
          {msgs.map((m, i) => (
            <div
              key={i}
              className={
                m.role === "user"
                  ? "ml-12 rounded-2xl bg-blue-600 px-4 py-3 text-sm text-white"
                  : "mr-8 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-800"
              }
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.pending ? (
                <Link href="/approvals" className="mt-2 inline-block text-xs text-amber-700">
                  待审批 #{m.pending}
                </Link>
              ) : null}
              {m.runId ? (
                <Link href={`/trace?run=${m.runId}`} className="mt-2 ml-3 inline-block text-xs text-blue-700">
                  查看 Trace
                </Link>
              ) : null}
            </div>
          ))}
          {busy ? <div className="text-sm text-slate-400">正在分析…</div> : null}
        </div>
        <div className="flex flex-wrap gap-2 border-t px-5 py-3">
          {questions.map((q) => (
            <button
              key={q}
              type="button"
              className="rounded-full border px-3 py-1 text-xs text-slate-600 hover:border-blue-400"
              onClick={() => void send(q)}
            >
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={onSubmit} className="flex gap-3 border-t px-5 py-3">
          <input
            ref={field}
            className="flex-1 rounded-lg border px-3 py-2 text-sm"
            placeholder="例如：为什么今天 GMV 比 7 日均下降？"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white">发送</button>
        </form>
      </div>
    </div>
  );
}
