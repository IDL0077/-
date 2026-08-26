"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { PageShell, ScrollCard } from "@/components/ui";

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
type Customer = {
  id: number;
  city: string;
  province?: string;
  gender: string;
  age: number;
  segment: string;
  frequency: number;
  monetary: number;
};
type Detail = { customer: Customer; orders: { id: string; status: string; payment_amount: number; created_at: string }[] };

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
  const [people, setPeople] = useState<Customer[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [provinces, setProvinces] = useState<string[]>([]);
  const [picked, setPicked] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("");
  const [q, setQ] = useState("");

  function loadPeople(p = province, c = city, query = q) {
    const params = new URLSearchParams();
    if (p) params.set("province", p);
    if (c) params.set("city", c);
    if (query) params.set("q", query);
    api<{ items: Customer[]; cities?: string[]; provinces?: string[] }>(`/api/customers?${params}`)
      .then((d) => {
        setPeople(d.items);
        if (d.cities) setCities(d.cities);
        if (d.provinces) setProvinces(d.provinces);
      })
      .catch(() => setPeople([]));
  }

  useEffect(() => {
    api<Users>("/api/analyze/users")
      .then(setData)
      .catch((e) => setError(e.message));
    loadPeople("", "", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.role, tick]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载用户分析…</div>;

  return (
    <PageShell>
      <PageHeader title="用户分析" subtitle="买家明细可按省/市筛选。" />
      <div className="mb-3 grid shrink-0 grid-cols-2 gap-3 md:grid-cols-5">
        {Object.entries(LABELS).map(([key, label]) => (
          <div key={key} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">{label}</div>
            <div className="mt-1 text-xl font-semibold">{Number(data.segments[key as keyof Users["segments"]] || 0)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3">
          <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">RFM 分层</h2>
            <table className="w-full text-sm">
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
          <ScrollCard
            maxH="70vh"
            header={
              <div className="flex flex-wrap items-center gap-2 p-3">
                <h2 className="mr-auto text-sm font-semibold">买家明细</h2>
                <select
                  className="rounded-lg border px-2 py-1 text-xs"
                  value={province}
                  onChange={(e) => {
                    setProvince(e.target.value);
                    loadPeople(e.target.value, city, q);
                  }}
                >
                  <option value="">全部省</option>
                  {provinces.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-lg border px-2 py-1 text-xs"
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    loadPeople(province, e.target.value, q);
                  }}
                >
                  <option value="">全部市</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  className="w-28 rounded-lg border px-2 py-1 text-xs"
                  placeholder="ID / 城市"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") loadPeople(province, city, q);
                  }}
                />
              </div>
            }
          >
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">ID</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">省市</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">分层</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">频次</th>
                  <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">实付</th>
                </tr>
              </thead>
              <tbody>
                {people.map((c) => (
                  <tr key={c.id} className="cursor-pointer border-t hover:bg-slate-50" onClick={() => api<Detail>(`/api/customers/${c.id}`).then(setPicked)}>
                    <td className="px-3 py-2">{c.id}</td>
                    <td className="px-3 py-2">
                      {c.province || "—"} {c.city}
                    </td>
                    <td className="px-3 py-2">{c.segment}</td>
                    <td className="px-3 py-2">{c.frequency}</td>
                    <td className="px-3 py-2">¥{money(Number(c.monetary))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollCard>
        </div>
        <aside className="h-fit rounded-xl border bg-white p-4 text-sm shadow-sm lg:sticky lg:top-4">
          {picked ? (
            <div>
              <h3 className="font-semibold">买家 {picked.customer.id}</h3>
              <p className="text-slate-500">
                {picked.customer.province} {picked.customer.city} · {picked.customer.segment}
              </p>
              <ul className="mt-3 space-y-1 text-xs">
                {picked.orders.map((o) => (
                  <li key={o.id}>
                    {o.id} · {o.status} · ¥{money(o.payment_amount)}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-slate-500">点左侧买家看近 20 单。</p>
          )}
        </aside>
      </div>
    </PageShell>
  );
}
