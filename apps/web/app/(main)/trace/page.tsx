"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

type Run = {
  id: string;
  query: string;
  status: string;
  latency_ms: number;
  created_at: string;
  user_name: string;
  langsmith_url?: string | null;
  trace_backend?: string | null;
};

type Span = {
  name: string;
  span_type: string;
  duration_ms: number;
  input_json: unknown;
  output_json: unknown;
};

function TraceInner() {
  const search = useSearchParams();
  const focus = search.get("run");
  const [runs, setRuns] = useState<Run[]>([]);
  const [detail, setDetail] = useState<{ run: Run & { answer?: string }; spans: Span[] } | null>(null);

  useEffect(() => {
    api<{ items: Run[] }>("/api/traces").then((d) => setRuns(d.items));
  }, []);

  useEffect(() => {
    if (!focus) return;
    api<{ run: Run & { answer?: string }; spans: Span[] }>(`/api/traces/${focus}`).then(setDetail);
  }, [focus]);

  return (
    <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-2">
      <div>
        <PageHeader title="Agent Trace" subtitle="每次追问委派了哪些子智能体、调用了哪些工具。" />
        <div className="space-y-2">
          {runs.map((r) => (
            <button
              key={r.id}
              onClick={() =>
                api<{ run: Run & { answer?: string }; spans: Span[] }>(`/api/traces/${r.id}`).then(setDetail)
              }
              className="block w-full rounded-xl border bg-white p-3 text-left text-sm shadow-sm hover:border-blue-500"
            >
              <div className="font-medium">{r.query}</div>
              <div className="text-xs text-slate-400">
                {r.user_name} · {r.status} · {r.latency_ms}ms
                {r.langsmith_url ? " · LangSmith" : ""}
              </div>
            </button>
          ))}
          {runs.length === 0 ? <p className="text-sm text-slate-400">还没有运行记录。</p> : null}
        </div>
      </div>
      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        {detail ? (
          <>
            <div className="text-sm text-slate-500">{detail.run.query}</div>
            {detail.run.langsmith_url ? (
              <a className="mt-2 inline-block text-xs text-blue-700" href={detail.run.langsmith_url} target="_blank" rel="noreferrer">
                在 LangSmith 打开
              </a>
            ) : null}
            <p className="mt-3 whitespace-pre-wrap text-sm">{detail.run.answer}</p>
            <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
              {detail.spans.map((s, i) => (
                <li key={i}>
                  <div className="text-sm font-medium">
                    {s.span_type === "subagent" ? "子智能体 · " : ""}
                    {s.name} <span className="text-xs text-slate-400">{s.span_type} · {s.duration_ms}ms</span>
                  </div>
                  <pre className="mt-1 max-h-40 overflow-auto text-[11px] text-slate-500">
                    {JSON.stringify(s.output_json, null, 2)}
                  </pre>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="text-sm text-slate-400">选择一次运行查看 tool / 耗时。</p>
        )}
      </div>
    </div>
  );
}

export default function TracePage() {
  return (
    <Suspense fallback={<div className="p-6">加载 Trace…</div>}>
      <TraceInner />
    </Suspense>
  );
}
