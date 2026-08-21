"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, apiHtml } from "@/lib/api";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";

type Product = { id: string; name: string; price: number; cost: number };
type Lead = { id: number; name: string; company: string };
type Preview = {
  product_id: string;
  product_name: string;
  qty: number;
  unit_price: number;
  cost: number;
  total: number;
  margin_pct: number;
  currency: string;
};
type Quote = Preview & { id: number; status: string; lead_name: string | null; terms: string };

const STATUSES = [
  { id: "draft", label: "草稿" },
  { id: "sent", label: "已发出" },
  { id: "won", label: "成交" },
  { id: "lost", label: "未成交" },
];

export default function QuotesPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [items, setItems] = useState<Quote[]>([]);
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("10");
  const [unit, setUnit] = useState("");
  const [leadId, setLeadId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  function reload() {
    api<{ items: Product[] }>("/api/catalog/products").then((d) => {
      setProducts(d.items);
      setProductId((cur) => cur || d.items[0]?.id || "");
    });
    api<{ items: Lead[] }>("/api/crm/leads")
      .then((d) => setLeads(d.items))
      .catch(() => setLeads([]));
    api<{ items: Quote[] }>("/api/quotes").then((d) => setItems(d.items));
  }

  useEffect(() => {
    reload();
  }, []);

  async function calc(e?: FormEvent) {
    e?.preventDefault();
    if (!productId) return;
    setError("");
    try {
      const body: Record<string, unknown> = { product_id: productId, qty: Number(qty) || 1 };
      if (unit) body.unit_price = Number(unit);
      setPreview(await api<Preview>("/api/quotes/preview", { method: "POST", body: JSON.stringify(body) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "试算失败");
    }
  }

  async function save() {
    if (!productId) return;
    const body: Record<string, unknown> = { product_id: productId, qty: Number(qty) || 1, status: "draft" };
    if (unit) body.unit_price = Number(unit);
    if (leadId) body.lead_id = Number(leadId);
    await api("/api/quotes", { method: "POST", body: JSON.stringify(body) });
    setHint("已保存草稿。");
    reload();
  }

  async function setStatus(id: number, status: string) {
    await api(`/api/quotes/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    setHint(status === "won" ? "已标成交，绑定线索会改为已转化。" : "已更新状态。");
    reload();
  }

  async function remove(id: number) {
    if (!window.confirm("删除这张报价单？")) return;
    await api(`/api/quotes/${id}`, { method: "DELETE" });
    setHint("已删除报价单。");
    reload();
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
    <div className="p-6">
      <PageHeader title="智能报价" subtitle="试算后保存草稿。可导出打印为 PDF。人民币口径。" />
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {hint ? <p className="mb-3 text-sm text-emerald-700">{hint}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <form onSubmit={calc} className="space-y-3 rounded-xl border bg-white p-4 text-sm shadow-sm">
          <label className="block">
            商品
            <select className="mt-1 w-full rounded-lg border px-3 py-2" value={productId} onChange={(e) => setProductId(e.target.value)}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            数量
            <input className="mt-1 w-full rounded-lg border px-3 py-2" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="block">
            自定义单价（可空，默认售价）
            <input className="mt-1 w-full rounded-lg border px-3 py-2" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </label>
          {leads.length ? (
            <label className="block">
              绑定线索（可选）
              <select className="mt-1 w-full rounded-lg border px-3 py-2" value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                <option value="">不绑定</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} · {l.company}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg border px-3 py-2">
              试算
            </button>
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-white" onClick={save}>
              保存草稿
            </button>
          </div>
          {preview ? (
            <div className="rounded-lg bg-slate-50 p-3">
              <div>
                {preview.product_name} × {preview.qty}
              </div>
              <div>
                建议单价 ¥{preview.unit_price.toFixed(2)} · 合计 ¥{money(preview.total)}
              </div>
              <div>毛利率 {(preview.margin_pct * 100).toFixed(1)}%</div>
            </div>
          ) : null}
        </form>
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">报价单</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">商品</th>
                <th className="px-3 py-2 font-medium">线索</th>
                <th className="px-3 py-2 font-medium">合计</th>
                <th className="px-3 py-2 font-medium">状态</th>
                <th className="px-3 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((q) => (
                <tr key={q.id} className="border-t">
                  <td className="px-3 py-2">
                    {q.product_name} × {q.qty}
                    <div className="text-xs text-slate-400">{(Number(q.margin_pct) * 100).toFixed(1)}%</div>
                  </td>
                  <td className="px-3 py-2">{q.lead_name || "—"}</td>
                  <td className="px-3 py-2">¥{money(q.total)}</td>
                  <td className="px-3 py-2">
                    <select className="rounded-lg border px-2 py-1 text-xs" value={q.status} onChange={(e) => setStatus(q.id, e.target.value)}>
                      {STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" className="mr-2 text-xs text-blue-700" onClick={() => exportQuote(q.id)}>
                      导出
                    </button>
                    <button type="button" className="text-xs text-red-700" onClick={() => remove(q.id)}>
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
