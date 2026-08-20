"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";

type Users = {
  segments: {
    new_users?: number;
    high_value?: number;
    active?: number;
    silent?: number;
    churned?: number;
  };
  rfm: { segments: { segment: string; users: number; avg_monetary: number }[] };
};

const LABELS: Record<string, string> = {
  new_users: "近 14 日新客",
  high_value: "高价值",
  active: "活跃",
  silent: "沉默",
  churned: "流失风险",
};

export default function UsersPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Users | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Users>("/api/analyze/users")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [me.role, tick]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载用户分析…</div>;

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="用户分析" subtitle="内部店铺顾客分层。投手看不到本页。" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {Object.entries(LABELS).map(([key, label]) => (
          <div key={key} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">{label}</div>
            <div className="mt-1 text-xl font-semibold">{Number(data.segments[key as keyof Users["segments"]] || 0)}</div>
          </div>
        ))}
      </div>
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">RFM 分层</h2>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">分层</th>
              <th className="px-3 py-2 font-medium">人数</th>
              <th className="px-3 py-2 font-medium">人均实付</th>
            </tr>
          </thead>
          <tbody>
            {(data.rfm.segments || []).map((r) => (
              <tr key={r.segment} className="border-t">
                <td className="px-3 py-2 font-medium">{r.segment}</td>
                <td className="px-3 py-2">{r.users}</td>
                <td className="px-3 py-2">¥{money(Number(r.avg_monetary))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
