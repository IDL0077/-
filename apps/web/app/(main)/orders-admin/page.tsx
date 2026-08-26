"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { useMe } from "@/lib/role";
import { Modal, PageShell, ScrollCard, field } from "@/components/ui";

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
  items: { id: number; product_id: string; product_name: string; quantity: number; unit_price: number; payment_amount: number; stock?: number | null }[];
};
type Product = { id: string; name: string; price: number; stock?: number | null };

const STATUSES = [
  { id: "", label: "全部状态" },
  { id: "paid", label: "已支付", cls: "bg-blue-100 text-blue-800" },
  { id: "shipped", label: "已发货", cls: "bg-indigo-100 text-indigo-800" },
  { id: "completed", label: "已完成", cls: "bg-emerald-100 text-emerald-800" },
  { id: "refunded", label: "已退款", cls: "bg-amber-100 text-amber-800" },
  { id: "cancelled", label: "已取消", cls: "bg-slate-200 text-slate-600" },
];

function statusBadge(status: string) {
  const s = STATUSES.find((x) => x.id === status);
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${s?.cls || "bg-slate-100 text-slate-600"}`}>{s?.label || status}</span>;
}

export default function OrdersAdminPage() {
  const me = useMe();
  const canCreate = me.permissions.includes("orders.read") && !me.permissions.includes("data.summary_only");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [items, setItems] = useState<Order[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [nextStatus, setNextStatus] = useState("");
  const [tracking, setTracking] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [newPid, setNewPid] = useState("");
  const [newQty, setNewQty] = useState("1");
  const [newStatus, setNewStatus] = useState("paid");
  const [prodFilter, setProdFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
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

  function loadProducts() {
    api<{ items: Product[] }>("/api/catalog/products")
      .then((d) => {
        setProducts(d.items);
        setNewPid((cur) => {
          if (cur && d.items.some((p) => p.id === cur)) return cur;
          const withStock = d.items.find((p) => (p.stock ?? 0) > 0);
          return withStock?.id || d.items[0]?.id || "";
        });
      })
      .catch(() => setProducts([]));
  }

  useEffect(() => {
    load("", "");
    loadProducts();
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
    try {
      await api(`/api/orders-admin/${detail.order.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus, tracking_no: tracking }),
      });
      setHint("已更新订单。");
      await open(detail.order.id);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "更新失败");
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="订单管理"
        subtitle="可按订单号、商品名、编码、物流单号搜索。"
        actions={
          canCreate ? (
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
              手工建单
            </button>
          ) : null
        }
      />
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      <form onSubmit={search} className="mb-3 flex flex-wrap gap-2">
        <input className="min-w-[220px] flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="订单号 / 商品名 / 编码 / 物流单号" value={q} onChange={(e) => setQ(e.target.value)} />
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
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ScrollCard maxH="70vh">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">订单</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">状态</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">物流单号</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">金额</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">行数</th>
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id} className={`cursor-pointer border-t hover:bg-slate-50 ${detail?.order.id === o.id ? "bg-blue-50" : ""}`} onClick={() => open(o.id)}>
                  <td className="px-3 py-2 font-mono text-xs">{o.id}</td>
                  <td className="px-3 py-2">{statusBadge(o.status)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{o.tracking_no || "—"}</td>
                  <td className="px-3 py-2">¥{money(o.payment_amount)}</td>
                  <td className="px-3 py-2">{o.item_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollCard>
        <aside className="rounded-xl border bg-white p-4 text-sm shadow-sm lg:sticky lg:top-4">
          {detail ? (
            <div>
              <h2 className="font-semibold">{detail.order.id}</h2>
              <div className="mt-1">{statusBadge(detail.order.status)}</div>
              <p className="mt-1 text-slate-500">买家 {detail.order.customer_id}</p>
              <p className="mt-1">实付 ¥{money(detail.order.payment_amount)}</p>
              <p className="mt-1">
                物流单号 <span className="font-mono">{detail.order.tracking_no || "未填写"}</span>
              </p>
              {canCreate ? (
                <>
              <label className="mt-3 block text-xs text-slate-500">
                物流单号
                <input className={`${field} mt-1`} placeholder="填写或修改物流单号" value={tracking} onChange={(e) => setTracking(e.target.value)} />
              </label>
              <label className="mt-3 block text-xs text-slate-500">
                状态
                <select className={`${field} mt-1`} value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                  {STATUSES.filter((s) => s.id).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-white" onClick={saveStatus}>
                保存物流与状态
              </button>
                </>
              ) : (
                <p className="mt-3 text-xs text-slate-400">当前身份只读，不能改状态或物流。</p>
              )}
              <ul className="mt-3 space-y-2">
                {detail.items.map((it) => (
                  <li key={it.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    <div>{it.product_name}</div>
                    <div className="text-xs text-slate-500">
                      {it.product_id} × {it.quantity} · ¥{money(it.payment_amount)}
                      {it.stock != null ? ` · 剩余库存 ${it.stock}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-slate-500">点订单看明细。手工建单请用右上角按钮。</p>
          )}
        </aside>
      </div>
      <Modal
        open={creating}
        title="手工建单"
        onClose={() => {
          setCreating(false);
          setCreateError("");
        }}
      >
        <form
          className="space-y-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            const t = prodFilter.trim().toLowerCase();
            const matched =
              products.find((p) => p.id === newPid) ||
              products.find((p) => p.id.toLowerCase() === t || p.name.toLowerCase().includes(t));
            if (!matched) {
              setCreateError("请先选一个商品");
              return;
            }
            setCreateError("");
            try {
              const created = await api<{ id: string; items?: { product_name: string; stock?: number | null }[] }>("/api/orders-admin", {
                method: "POST",
                body: JSON.stringify({
                  items: [{ product_id: matched.id, quantity: Number(newQty) || 1 }],
                  status: newStatus,
                }),
              });
              const stockHint = created.items
                ?.map((it) => (it.stock != null ? `${it.product_name} 剩余 ${it.stock}` : ""))
                .filter(Boolean)
                .join("，");
              setHint(`已建单 ${created.id}${stockHint ? `，${stockHint}` : ""}。`);
              setCreating(false);
              setProdFilter("");
              load();
              loadProducts();
              open(created.id);
            } catch (err) {
              setCreateError(err instanceof Error ? err.message : "建单失败");
            }
          }}
        >
          <label className="block text-xs text-slate-500">
            搜商品
            <input
              className={`${field} mt-1`}
              placeholder="名称或编码"
              value={prodFilter}
              onChange={(e) => {
                setProdFilter(e.target.value);
                const t = e.target.value.trim().toLowerCase();
                const hit = products.find((p) => p.id.toLowerCase() === t || p.name.toLowerCase().includes(t));
                if (hit) setNewPid(hit.id);
              }}
            />
          </label>
          <label className="block text-xs text-slate-500">
            商品
            <select className={`${field} mt-1`} value={newPid} onChange={(e) => setNewPid(e.target.value)}>
              {products
                .filter((p) => {
                  const t = prodFilter.trim().toLowerCase();
                  if (!t) return true;
                  return p.name.toLowerCase().includes(t) || p.id.toLowerCase().includes(t);
                })
                .slice(0, 80)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id}){p.stock != null ? ` · 库存 ${p.stock}` : ""}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-xs text-slate-500">
            数量
            <input className={`${field} mt-1`} value={newQty} onChange={(e) => setNewQty(e.target.value)} />
          </label>
          <label className="block text-xs text-slate-500">
            订单状态
            <select className={`${field} mt-1`} value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              {STATUSES.filter((s) => s.id).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {createError ? <p className="text-red-600">{createError}</p> : null}
          <button className="rounded-lg bg-blue-600 px-3 py-2 text-white">创建订单</button>
        </form>
      </Modal>
    </PageShell>
  );
}
