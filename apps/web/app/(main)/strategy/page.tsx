"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";

type Action = {
  priority: string;
  area: string;
  title: string;
  why: string;
  action: string;
  task_title: string | null;
  related_product_id: string | null;
};
type Strategy = {
  business_date: string;
  kpis: { gmv_today: number; gmv_delta_pct: number; profit_mtd: number; ad_roas: number; ad_cost_today: number };
  actions: Action[];
  high_priority: number;
  narrative: string;
};

const AREA: Record<string, string> = {
  gmv: "销售",
  inventory: "库存",
  ads: "广告",
  profit: "毛利",
  ops: "运营",
};

export default function StrategyPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Strategy | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const canTask = me.permissions.includes("tasks.create");

  useEffect(() => {
    api<Strategy>("/api/analyze/strategy")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  async function apply() {
    setHint("");
    try {
      const out = await api<{ created: number[]; skipped: number }>("/api/analyze/strategy/tasks", { method: "POST" });
      setHint(`已写入 ${out.created.length} 条任务${out.skipped ? `，跳过 ${out.skipped} 条近 7 日重复` : ""}。可到任务管理跟进。`);
    } catch (e) {
      setHint(e instanceof Error ? e.message : "写入失败");
    }
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载策略建议…</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="AI 策略建议"
        subtitle="按库存、毛利、投放规则汇总一周动作。不调模型，阈值与看板预警同一套。"
      />
      <p className="rounded-xl border bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">{data.narrative}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">今日 GMV</div>
          <div className="mt-1 text-xl font-semibold">¥{money(data.kpis.gmv_today)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">较 7 日均</div>
          <div className={`mt-1 text-xl font-semibold ${data.kpis.gmv_delta_pct < 0 ? "text-red-600" : "text-emerald-700"}`}>
            {(data.kpis.gmv_delta_pct * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">本月毛利</div>
          <div className="mt-1 text-xl font-semibold">¥{money(data.kpis.profit_mtd)}</div>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">广告 ROAS</div>
          <div className="mt-1 text-xl font-semibold">{data.kpis.ad_roas.toFixed(2)}</div>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">本周动作（高优先级 {data.high_priority}）</h2>
        {canTask ? (
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={apply}>
            把待办写成任务
          </button>
        ) : null}
      </div>
      {hint ? <p className="text-sm text-blue-700">{hint}</p> : null}
      <div className="space-y-3">
        {data.actions.map((a, i) => (
          <article key={`${a.area}-${i}`} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded px-2 py-0.5 text-xs font-semibold ${
                  a.priority === "high" ? "bg-red-50 text-red-700" : a.priority === "medium" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"
                }`}
              >
                {a.priority === "high" ? "高" : a.priority === "medium" ? "中" : "低"}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{AREA[a.area] || a.area}</span>
              {a.related_product_id ? <span className="font-mono text-[11px] text-slate-400">{a.related_product_id}</span> : null}
            </div>
            <h3 className="mt-2 font-semibold">{a.title}</h3>
            <p className="mt-1 text-sm text-slate-500">{a.why}</p>
            <p className="mt-2 text-sm text-slate-800">建议：{a.action}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
