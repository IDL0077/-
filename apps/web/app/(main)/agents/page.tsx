"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

type Sub = {
  id: string;
  label: string;
  description: string;
  tools: string[];
  skills: string[];
  available: boolean;
};
type Skill = { name: string; description: string; agent: string; source: string };
type Source = { name: string; url: string; used_for: string };
type Team = {
  pattern: string;
  supervisor: { id: string; label: string; description: string };
  subagents: Sub[];
  skills: Skill[];
  sources: Source[];
};

export default function AgentsPage() {
  const [team, setTeam] = useState<Team | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Team>("/api/agent/team")
      .then(setTeam)
      .catch((e) => setError(e instanceof Error ? e.message : "加载失败"));
  }, []);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!team) return <div className="p-6 text-slate-400">加载子智能体…</div>;

  return (
    <div className="p-6">
      <PageHeader
        title="子智能体与 Skill"
        subtitle="用户仍只面对一个运营助手。编排层把问题委派给专项子智能体；Skill 是可复用的分析方法，不是新的聊天窗口。"
      />

      <section className="mb-6 rounded-xl border bg-white p-4 shadow-sm">
        <div className="text-sm font-semibold text-slate-800">{team.supervisor.label}</div>
        <p className="mt-1 text-sm leading-6 text-slate-600">{team.supervisor.description}</p>
        <p className="mt-2 text-xs text-slate-400">模式：{team.pattern} · 可在运营助手里直接提问，Trace 里会看到 subagent span。</p>
      </section>

      <h2 className="mb-3 text-sm font-semibold text-slate-700">子智能体</h2>
      <div className="mb-8 grid gap-3 md:grid-cols-2">
        {team.subagents.map((a) => (
          <article key={a.id} className={`rounded-xl border bg-white p-4 shadow-sm ${a.available ? "" : "opacity-50"}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-800">{a.label}</h3>
              <span className="text-[11px] text-slate-400">{a.available ? "当前角色可用" : "当前角色不可用"}</span>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-600">{a.description}</p>
            <div className="mt-3 text-xs text-slate-500">工具：{a.tools.join("、") || "—"}</div>
            <div className="mt-1 text-xs text-slate-500">Skill：{a.skills.join("、") || "—"}</div>
          </article>
        ))}
      </div>

      <h2 className="mb-3 text-sm font-semibold text-slate-700">已接入 Skill</h2>
      <div className="mb-8 space-y-3">
        {team.skills.map((s) => (
          <article key={s.name} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="font-medium text-slate-800">{s.name}</div>
            <p className="mt-1 text-sm leading-6 text-slate-600">{s.description}</p>
            <p className="mt-2 text-xs text-slate-400">绑定 {s.agent} · {s.source}</p>
          </article>
        ))}
      </div>

      <h2 className="mb-3 text-sm font-semibold text-slate-700">参考来源（改写后接入，未整文件搬运）</h2>
      <ul className="space-y-2 text-sm">
        {team.sources.map((s) => (
          <li key={s.url} className="rounded-lg border bg-white px-4 py-3">
            <a href={s.url} className="font-medium text-blue-700" target="_blank" rel="noreferrer">
              {s.name}
            </a>
            <div className="mt-1 text-slate-600">{s.used_for}</div>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-sm text-slate-500">
        去 <Link href="/assistant" className="text-blue-700">运营助手</Link> 提问即可触发委派，例如「为什么今天 GMV 下降」或「哪些计划 ROAS 低于 2」。
      </p>
    </div>
  );
}
