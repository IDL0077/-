"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, apiHtml } from "@/lib/api";
import { useMe } from "@/lib/role";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { Combo, Modal, PageShell, ScrollCard, field } from "@/components/ui";

type Product = { id: string; name: string; price: number; cost: number };
type Lead = { id: number; name: string; company: string };
type Preview = {
  product_id: string;
  product_name: string;
  list_price: number;
  qty: number;
  unit_price: number;
  cost: number;
  total: number;
  margin_pct: number;
};
type Quote = Preview & { id: number; status: string; lead_name: string | null; terms: string };

const STATUSES = [
  { id: "draft", label: "草稿" },
  { id: "sent", label: "已发出" },
  { id: "won", label: "成交" },
  { id: "lost", label: "未成交" },
];

export default function QuotesPage() {
  const me = useMe();
  const canWrite = me.permissions.includes("products.read") && !me.permissions.includes("data.summary_only");
  const [products, setProducts] = useState<Product[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [items, setItems] = useState<Quote[]>([]);
  const [picked, setPicked] = useState<Quote | null>(null);
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("10");
  const [unit, setUnit] = useState("");
  const [leadId, setLeadId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  const selected = useMemo(() => products.find((p) => p.id === productId) || null, [products, productId]);

  function reload(query = q) {
    api<{ items: Product[] }>("/api/catalog/products").then((d) => {
      setProducts(d.items);
      setProductId((cur) => cur || d.items[0]?.id || "");
    });
    api<{ items: Lead[] }>("/api/crm/leads")
      .then((d) => setLeads(d.items))
      .catch(() => setLeads([]));
    api<{ items: Quote[] }>(`/api/quotes?q=${encodeURIComponent(query)}`).then((d) => {
      setItems(d.items);
      setPicked((cur) => (cur ? d.items.find((x) => x.id === cur.id) || cur : d.items[0] || null));
    });
  }

  useEffect(() => {
    reload("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!productId) {
      setPreview(null);
      return;
    }
    const body: Record<string, unknown> = { product_id: productId, qty: Number(qty) || 1 };
    if (unit) body.unit_price = Number(unit);
    api<Preview>("/api/quotes/preview", { method: "POST", body: JSON.stringify(body) })
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [productId, qty, unit]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!productId) return;
    setError("");
    try {
      const body: Record<string, unknown> = { product_id: productId, qty: Number(qty) || 1, status: "draft" };
      if (unit) body.unit_price = Number(unit);
      if (leadId) body.lead_id = Number(leadId);
      const created = await api<Quote>("/api/quotes", { method: "POST", body: JSON.stringify(body) });
      setHint("已保存草稿。");
      setCreating(false);
      reload();
      setPicked(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    }
  }

  async function setStatus(id: number, status: string) {
    setError("");
    try {
      await api(`/api/quotes/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setHint(status === "won" ? "已标成交，绑定线索会改为已转化。" : "已更新状态。");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失败");
    }
  }

  async function remove(id: number) {
    if (!window.confirm("删除这张报价单？")) return;
    setError("");
    try {
      await api(`/api/quotes/${id}`, { method: "DELETE" });
      setHint("已删除报价单。");
      setPicked(null);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  async function exportQuote(id: number) {
    const html = await apiHtml(`/api/quotes/${id}/export`);
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(html);
      w.document.close();
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="智能报价"
        subtitle="点左侧报价看详情。新建用右上角按钮。"
        actions={
          canWrite ? (
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
            新建报价
          </button>
          ) : null
        }
      />
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-2 text-sm text-emerald-700">{hint}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ScrollCard
          maxH="70vh"
          header={
            <form
              className="flex gap-2 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                reload(q);
              }}
            >
              <input className="flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="搜商品 / 线索 / 单号" value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">查找</button>
            </form>
          }
        >
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">商品</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">线索</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">合计</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">状态</th>
              </tr>
            </thead>
            <tbody>
              {items.map((quote) => (
                <tr
                  key={quote.id}
                  className={`cursor-pointer border-t hover:bg-slate-50 ${picked?.id === quote.id ? "bg-blue-50" : ""}`}
                  onClick={() => setPicked(quote)}
                >
                  <td className="px-3 py-2">
                    {quote.product_name} × {quote.qty}
                    <div className="text-xs text-slate-400">#{quote.id}</div>
                  </td>
                  <td className="px-3 py-2">{quote.lead_name || "—"}</td>
                  <td className="px-3 py-2">¥{money(quote.total)}</td>
                  <td className="px-3 py-2">{STATUSES.find((s) => s.id === quote.status)?.label || quote.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollCard>
        <aside className="h-fit rounded-xl border bg-white p-4 text-sm shadow-sm lg:sticky lg:top-4">
          {picked ? (
            <div className="space-y-2">
              <h2 className="font-semibold">报价 #{picked.id}</h2>
              <p>{picked.product_name}</p>
              <p className="text-xs text-slate-500">{picked.product_id}</p>
              <p>原价 ¥{money(picked.list_price ?? picked.unit_price)}</p>
              <p>报价单价 ¥{money(picked.unit_price)} × {picked.qty}</p>
              <p>合计 ¥{money(picked.total)}</p>
              <p>毛利率 {(Number(picked.margin_pct) * 100).toFixed(1)}%</p>
              <p>线索 {picked.lead_name || "未绑定"}</p>
              <label className="block text-xs text-slate-500">
                状态
                <select className={`${field} mt-1`} value={picked.status} disabled={!canWrite} onChange={(e) => setStatus(picked.id, e.target.value)}>
                  {STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex gap-2 pt-1">
                <button type="button" className="rounded-lg border px-3 py-2" onClick={() => exportQuote(picked.id)}>
                  导出
                </button>
                {canWrite ? (
                <button type="button" className="rounded-lg border border-red-200 px-3 py-2 text-red-700" onClick={() => remove(picked.id)}>
                  删除
                </button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-slate-500">点左侧报价看详情。新建请用右上角按钮。</p>
          )}
        </aside>
      </div>
      <Modal
        open={creating}
        title="新建报价"
        onClose={() => {
          setCreating(false);
          setError("");
        }}
      >
        <form onSubmit={save} className="space-y-3 text-sm">
          <label className="block text-xs text-slate-500">
            商品
            <div className="mt-1">
              <Combo
                options={products.map((p) => ({ id: p.id, label: `${p.name} (${p.id})` }))}
                value={productId}
                onChange={setProductId}
                placeholder="搜商品名称或编码"
              />
            </div>
          </label>
          {selected ? <p className="text-xs text-slate-600">原价 ¥{money(selected.price)} · 成本 ¥{money(selected.cost)}</p> : null}
          <label className="block text-xs text-slate-500">
            数量
            <input className={`${field} mt-1`} value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="block text-xs text-slate-500">
            自定义单价（可空，默认原价）
            <input className={`${field} mt-1`} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={selected ? String(selected.price) : ""} />
          </label>
          {leads.length ? (
            <label className="block text-xs text-slate-500">
              绑定线索（可选）
              <div className="mt-1">
                <Combo
                  options={[{ id: "", label: "不绑定" }, ...leads.map((l) => ({ id: String(l.id), label: `${l.name} · ${l.company}` }))]}
                  value={leadId}
                  onChange={setLeadId}
                  placeholder="搜线索"
                />
              </div>
            </label>
          ) : null}
          {preview ? (
            <div className="rounded-lg bg-slate-50 p-3">
              <div>
                {preview.product_name} × {preview.qty}
              </div>
              <div>原价 ¥{money(preview.list_price)} · 报价 ¥{preview.unit_price.toFixed(2)}</div>
              <div>合计 ¥{money(preview.total)} · 毛利率 {(preview.margin_pct * 100).toFixed(1)}%</div>
            </div>
          ) : null}
          {error ? <p className="text-red-600">{error}</p> : null}
          <button className="rounded-lg bg-blue-600 px-3 py-2 text-white">保存草稿</button>
        </form>
      </Modal>
    </PageShell>
  );
}
