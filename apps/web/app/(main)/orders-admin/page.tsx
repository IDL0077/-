"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";

type Order = {
  id: string;
  customer_id: number;
  status: string;
  payment_amount: number;
  created_at: string;
  item_count: number;
  tracking_no?: string;
};
type Detail = {
  order: Order & { discount_amount: number; refund_amount: number; tracking_no?: string; remark?: string };
  items: { id: number; product_id: string; product_name: string; quantity: number; unit_price: number; payment_amount: number }[];
};
type Product = { id: string; name: string; price: number };

const STATUSES = [
  { id: "", label: "全部状态" },
  { id: "paid", label: "已支付" },
  { id: "shipped", label: "已发货" },
  { id: "completed", label: "已完成" },
  { id: "refunded", label: "已退款" },
  { id: "cancelled", label: "已取消" },
];

export default function OrdersAdminPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [items, setItems] = useState<Order[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [nextStatus, setNextStatus] = useState("");
  const [tracking, setTracking] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [newPid, setNewPid] = useState("");
  const [newQty, setNewQty] = useState("1");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  function load(query = q, st = status) {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (st) p.set("status", st);
    api<{ items: Order[] }>(`/api/orders-admin?${p.toString()}`)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load("", "");
    api<{ items: Product[] }>("/api/catalog/products")
      .then((d) => {
        setProducts(d.items);
        setNewPid(d.items[0]?.id || "");
      })
      .catch(() => setProducts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function search(e: FormEvent) {
    e.preventDefault();
    load();
  }

  async function open(id: string) {
    const d = await api<Detail>(`/api/orders-admin/${id}`);
    setDetail(d);
    setNextStatus(d.order.status);
    setTracking(d.order.tracking_no || "");
    setHint("");
  }

  async function saveStatus() {
    if (!detail || !nextStatus) return;
    await api(`/api/orders-admin/${detail.order.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus, tracking_no: tracking }),
    });
    setHint("已更新订单。");
    await open(detail.order.id);
    load();
  }

  return (
    <div className="p-6">
      <PageHeader title="订单管理" subtitle="查订单、改状态/物流单号，主管可手工建单并扣库存。" />
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-3 text-sm text-emerald-700">{hint}</p> : null}
      <form onSubmit={search} className="mb-4 flex flex-wrap gap-2">
        <input className="rounded-lg border px-3 py-2 text-sm" placeholder="订单号" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="rounded-lg border px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map((s) => (
            <option key={s.id || "all"} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">
          筛选
        </button>
      </form>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">订单</th>
                <th className="px-3 py-2 font-medium">状态</th>
                <th className="px-3 py-2 font-medium">金额</th>
                <th className="px-3 py-2 font-medium">行数</th>
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id} className={`cursor-pointer border-t hover:bg-slate-50 ${detail?.order.id === o.id ? "bg-blue-50" : ""}`} onClick={() => open(o.id)}>
                  <td className="px-3 py-2 font-mono text-xs">{o.id}</td>
                  <td className="px-3 py-2">{STATUSES.find((s) => s.id === o.status)?.label || o.status}</td>
                  <td className="px-3 py-2">¥{money(o.payment_amount)}</td>
                  <td className="px-3 py-2">{o.item_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <aside className="rounded-xl border bg-white p-4 text-sm shadow-sm">
          {detail ? (
            <div>
              <h2 className="font-semibold">{detail.order.id}</h2>
              <p className="mt-1 text-slate-500">买家 {detail.order.customer_id}</p>
              <p className="mt-1">实付 ¥{money(detail.order.payment_amount)}</p>
              <label className="mt-3 block text-xs text-slate-500">
                物流单号
                <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={tracking} onChange={(e) => setTracking(e.target.value)} />
              </label>
              <label className="mt-3 block text-xs text-slate-500">
                状态
                <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                  {STATUSES.filter((s) => s.id).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-white" onClick={saveStatus}>
                保存状态 / 单号
              </button>
              <ul className="mt-3 space-y-2">
                {detail.items.map((it) => (
                  <li key={it.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    <div>{it.product_name}</div>
                    <div className="text-xs text-slate-500">
                      {it.product_id} × {it.quantity} · ¥{money(it.payment_amount)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-slate-500">点订单看明细、改发货或退款状态。</p>
          )}
          {products.length ? (
            <form
              className="mt-4 space-y-2 border-t pt-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newPid) return;
                const created = await api<{ id: string }>("/api/orders-admin", {
                  method: "POST",
                  body: JSON.stringify({ items: [{ product_id: newPid, quantity: Number(newQty) || 1 }], status: "paid" }),
                });
                setHint(`已建单 ${created.id}，已扣库存。`);
                load();
                open(created.id);
              }}
            >
              <h3 className="font-semibold">手工建单</h3>
              <select className="w-full rounded-lg border px-3 py-2" value={newPid} onChange={(e) => setNewPid(e.target.value)}>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input className="w-full rounded-lg border px-3 py-2" value={newQty} onChange={(e) => setNewQty(e.target.value)} />
              <button className="rounded-lg border px-3 py-2">创建已支付订单</button>
            </form>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
