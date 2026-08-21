"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { API, api, apiUpload, token } from "@/lib/api";

type Dataset = { key: string; label: string; hint: string };
type Preview = {
  ok: boolean;
  count: number;
  columns: string[];
  preview: Record<string, string>[];
  errors: { row: number; message: string }[];
};
type Recent = {
  business_date: string;
  hint: string;
  products: { id: string; name: string; category: string; brand: string; price: string; created_at: string }[];
  inventory: { product_id: string; name: string; stock: number; reserved_stock: number; updated_at: string }[];
  orders: { id: string; customer_id: number; status: string; payment_amount: string; created_at: string; item_count: number }[];
};

const ORDER = ["products", "inventory", "orders", "order_items", "ads"];
const fieldCls = "mt-1 w-full rounded-lg border px-3 py-2 text-sm";
const labelCls = "block text-xs text-slate-500";

type OrderLine = { product_id: string; quantity: string; unit_price: string; discount_amount: string };

function today() {
  return new Date().toISOString().slice(0, 10);
}

function linePay(line: OrderLine) {
  const qty = Number(line.quantity) || 0;
  const price = Number(line.unit_price) || 0;
  const disc = Number(line.discount_amount) || 0;
  return Math.max(0, qty * price - disc);
}

export default function ImportWorkbench() {
  const [method, setMethod] = useState<"manual" | "csv">("manual");
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [kind, setKind] = useState("products");
  const [mode, setMode] = useState<"upsert" | "replace">("upsert");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [product, setProduct] = useState({
    id: "",
    name: "",
    category: "数码",
    brand: "",
    price: "",
    cost: "",
    status: "on_sale",
  });
  const [stock, setStock] = useState({ product_id: "", stock: "", reserved_stock: "0" });
  const [order, setOrder] = useState({
    id: "",
    customer_id: "1",
    status: "paid",
    created_at: today(),
    payment_amount: "",
    discount_amount: "0",
    refund_amount: "0",
  });
  const [lines, setLines] = useState<OrderLine[]>([{ product_id: "", quantity: "1", unit_price: "", discount_amount: "0" }]);
  const [recent, setRecent] = useState<Recent | null>(null);
  const [skuQuery, setSkuQuery] = useState("");
  const [found, setFound] = useState<string>("");

  function loadRecent() {
    api<Recent>("/api/import/recent")
      .then(setRecent)
      .catch(() => undefined);
  }

  useEffect(() => {
    api<{ items: Dataset[] }>("/api/import/datasets")
      .then((d) => {
        const items = [...d.items].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
        setDatasets(items);
      })
      .catch((e) => setError(e.message));
    api<{ business_date: string }>("/api/import/context")
      .then((c) => setOrder((o) => ({ ...o, created_at: o.created_at || c.business_date })))
      .catch(() => undefined);
    loadRecent();
  }, []);

  const current = datasets.find((d) => d.key === kind);
  const itemsTotal = useMemo(() => lines.reduce((s, l) => s + linePay(l), 0), [lines]);

  function note(ok: string) {
    setMessage(ok);
    setError("");
  }

  async function saveProduct(e: FormEvent) {
    e.preventDefault();
    setBusy("product");
    setError("");
    try {
      const data = await api<{ written: number }>("/api/import/records", {
        method: "POST",
        body: JSON.stringify({ kind: "products", rows: [product] }),
      });
      note(`已保存商品 ${product.id} ${product.name}。请在本页「最近保存 / 查找」核对；工作台不会列出没有销量的新 SKU。`);
      loadRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存商品失败");
    } finally {
      setBusy("");
    }
  }

  async function saveStock(e: FormEvent) {
    e.preventDefault();
    setBusy("inventory");
    setError("");
    try {
      const data = await api<{ written: number }>("/api/import/records", {
        method: "POST",
        body: JSON.stringify({ kind: "inventory", rows: [stock] }),
      });
      note(`已保存库存 ${stock.product_id}（库存 ${stock.stock}）。请在本页「最近保存」核对。`);
      loadRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存库存失败");
    } finally {
      setBusy("");
    }
  }

  async function saveOrder(e: FormEvent) {
    e.preventDefault();
    setBusy("order");
    setError("");
    const filled = lines.filter((l) => l.product_id.trim());
    if (!filled.length) {
      setError("至少填写一行明细的商品编码");
      setBusy("");
      return;
    }
    try {
      const data = await api<{ written: number; items: number }>("/api/import/order", {
        method: "POST",
        body: JSON.stringify({
          order: {
            ...order,
            payment_amount: order.payment_amount.trim() || String(itemsTotal),
          },
          items: filled.map((l) => ({
            ...l,
            payment_amount: String(linePay(l)),
          })),
        }),
      });
      note(`已保存订单 ${order.id}（明细 ${data.items ?? filled.length} 行）。请在本页「最近保存」核对；销售分析按业务日看有支付的订单。`);
      loadRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存订单失败");
    } finally {
      setBusy("");
    }
  }

  async function downloadTemplate() {
    const res = await fetch(`${API}/api/import/templates/${kind}`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    if (!res.ok) {
      setError("下载模板失败");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kind}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function doPreview() {
    if (!file) {
      setError("请先选择 CSV 文件");
      return;
    }
    setBusy("preview");
    setError("");
    setMessage("");
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    try {
      const data = await apiUpload<Preview>("/api/import/preview", form);
      setPreview(data);
      if (!data.ok) setError("校验未通过，请按行号修改后再导入。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "预览失败");
      setPreview(null);
    } finally {
      setBusy("");
    }
  }

  async function doCommit() {
    if (!file) {
      setError("请先选择 CSV 文件");
      return;
    }
    if (preview && !preview.ok) {
      setError("还有校验错误，不能导入");
      return;
    }
    if (mode === "replace" && kind === "products" && !window.confirm("覆盖商品会清空库存、订单、广告计划和评价。确定？")) {
      return;
    }
    setBusy("commit");
    setError("");
    const form = new FormData();
    form.append("kind", kind);
    form.append("mode", mode);
    form.append("file", file);
    try {
      const data = await apiUpload<{ written: number; kind: string; mode: string }>("/api/import/commit", form);
      setMessage(`已写入 ${data.written} 行（${data.kind} / ${data.mode === "replace" ? "清空后导入" : "按主键覆盖"}）。请回工作台刷新。`);
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "导入失败");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-500">主管可手工填表保存，或上传店铺后台 CSV。保存后可在上方「商品」Tab 按编码查找。</p>

      <div className="flex gap-2">
        <button
          type="button"
          className={`rounded-lg px-4 py-2 text-sm ${method === "manual" ? "bg-blue-600 font-semibold text-white" : "border bg-white"}`}
          onClick={() => {
            setMethod("manual");
            setError("");
            setMessage("");
          }}
        >
          手工录入
        </button>
        <button
          type="button"
          className={`rounded-lg px-4 py-2 text-sm ${method === "csv" ? "bg-blue-600 font-semibold text-white" : "border bg-white"}`}
          onClick={() => {
            setMethod("csv");
            setError("");
            setMessage("");
          }}
        >
          CSV 文件
        </button>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

      {method === "manual" ? (
        <div className="space-y-5">
          <p className="text-sm text-slate-600">
            建议顺序：先保存商品，再改库存，再下整单。广告日统计请用 CSV。保存为按主键覆盖，不会清空整张表。
            工作台 / 商品分析只显示近 30 日有销量或低库存的 SKU，新商品没有订单时不会出现在那些榜单里，请用下面的查找或「最近保存」。
          </p>

          <section className="space-y-3 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold">查找刚保存的数据</h2>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const id = skuQuery.trim();
                if (!id) return;
                setFound("");
                api<{ product: { id: string; name: string; price: string; category: string; brand: string }; inventory: { stock: number } | null }>(
                  `/api/import/lookup/${encodeURIComponent(id)}`,
                )
                  .then((d) => {
                    const inv = d.inventory ? `库存 ${d.inventory.stock}` : "尚未录入库存";
                    setFound(`${d.product.id} · ${d.product.name} · ${d.product.brand} · ${d.product.category} · 售价 ${d.product.price} · ${inv}`);
                    setError("");
                  })
                  .catch((err) => {
                    setFound("");
                    setError(err instanceof Error ? err.message : "未找到");
                  });
              }}
            >
              <label className={labelCls}>
                商品编码
                <input className={fieldCls} value={skuQuery} onChange={(e) => setSkuQuery(e.target.value)} placeholder="例如 030605" />
              </label>
              <button className="rounded-lg border px-4 py-2 text-sm">查找</button>
            </form>
            {found ? <p className="text-sm text-emerald-700">{found}</p> : null}
            {recent?.hint ? <p className="text-xs text-slate-500">{recent.hint} 当前业务日 {recent.business_date}。</p> : null}
            {recent ? (
              <div className="grid gap-4 lg:grid-cols-3">
                <div>
                  <h3 className="mb-1 text-xs font-semibold text-slate-500">最近商品</h3>
                  <ul className="max-h-48 space-y-1 overflow-auto text-xs">
                    {recent.products.map((p) => (
                      <li key={p.id} className="font-mono">
                        {p.id} {p.name}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-semibold text-slate-500">最近库存</h3>
                  <ul className="max-h-48 space-y-1 overflow-auto text-xs">
                    {recent.inventory.map((p) => (
                      <li key={p.product_id}>
                        {p.product_id} {p.name} · {p.stock}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-semibold text-slate-500">最近订单</h3>
                  <ul className="max-h-48 space-y-1 overflow-auto text-xs">
                    {recent.orders.map((p) => (
                      <li key={p.id}>
                        {p.id} · {p.status} · {p.payment_amount} · {String(p.created_at).slice(0, 10)}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}
          </section>

          <form onSubmit={saveProduct} className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold">商品</h2>
            <div className="grid gap-3 md:grid-cols-3">
              <label className={labelCls}>
                商品编码
                <input className={fieldCls} required value={product.id} onChange={(e) => setProduct({ ...product, id: e.target.value })} />
              </label>
              <label className={`${labelCls} md:col-span-2`}>
                名称
                <input className={fieldCls} required value={product.name} onChange={(e) => setProduct({ ...product, name: e.target.value })} />
              </label>
              <label className={labelCls}>
                类目
                <input className={fieldCls} required value={product.category} onChange={(e) => setProduct({ ...product, category: e.target.value })} />
              </label>
              <label className={labelCls}>
                品牌
                <input className={fieldCls} required value={product.brand} onChange={(e) => setProduct({ ...product, brand: e.target.value })} />
              </label>
              <label className={labelCls}>
                状态
                <select className={fieldCls} value={product.status} onChange={(e) => setProduct({ ...product, status: e.target.value })}>
                  <option value="on_sale">在售</option>
                  <option value="off_sale">下架</option>
                </select>
              </label>
              <label className={labelCls}>
                售价
                <input className={fieldCls} required type="number" step="0.01" value={product.price} onChange={(e) => setProduct({ ...product, price: e.target.value })} />
              </label>
              <label className={labelCls}>
                成本
                <input className={fieldCls} required type="number" step="0.01" value={product.cost} onChange={(e) => setProduct({ ...product, cost: e.target.value })} />
              </label>
            </div>
            <button disabled={busy !== ""} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {busy === "product" ? "保存中…" : "保存商品"}
            </button>
          </form>

          <form onSubmit={saveStock} className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold">库存</h2>
            <div className="grid gap-3 md:grid-cols-3">
              <label className={labelCls}>
                商品编码
                <input className={fieldCls} required value={stock.product_id} onChange={(e) => setStock({ ...stock, product_id: e.target.value })} />
              </label>
              <label className={labelCls}>
                库存
                <input className={fieldCls} required type="number" value={stock.stock} onChange={(e) => setStock({ ...stock, stock: e.target.value })} />
              </label>
              <label className={labelCls}>
                占用库存
                <input className={fieldCls} type="number" value={stock.reserved_stock} onChange={(e) => setStock({ ...stock, reserved_stock: e.target.value })} />
              </label>
            </div>
            <button disabled={busy !== ""} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {busy === "inventory" ? "保存中…" : "保存库存"}
            </button>
          </form>

          <form onSubmit={saveOrder} className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold">订单（表头 + 明细，一次保存）</h2>
            <div className="grid gap-3 md:grid-cols-4">
              <label className={labelCls}>
                订单号
                <input className={fieldCls} required value={order.id} onChange={(e) => setOrder({ ...order, id: e.target.value })} />
              </label>
              <label className={labelCls}>
                买家 ID
                <input className={fieldCls} required value={order.customer_id} onChange={(e) => setOrder({ ...order, customer_id: e.target.value })} />
              </label>
              <label className={labelCls}>
                状态
                <select className={fieldCls} value={order.status} onChange={(e) => setOrder({ ...order, status: e.target.value })}>
                  <option value="paid">已支付</option>
                  <option value="cancelled">已取消</option>
                  <option value="refunded">已退款</option>
                </select>
              </label>
              <label className={labelCls}>
                下单日期
                <input className={fieldCls} required type="date" value={order.created_at} onChange={(e) => setOrder({ ...order, created_at: e.target.value })} />
              </label>
              <label className={labelCls}>
                实付（空则用明细合计 {itemsTotal.toFixed(2)}）
                <input className={fieldCls} type="number" step="0.01" value={order.payment_amount} onChange={(e) => setOrder({ ...order, payment_amount: e.target.value })} />
              </label>
              <label className={labelCls}>
                优惠
                <input className={fieldCls} type="number" step="0.01" value={order.discount_amount} onChange={(e) => setOrder({ ...order, discount_amount: e.target.value })} />
              </label>
              <label className={labelCls}>
                退款
                <input className={fieldCls} type="number" step="0.01" value={order.refund_amount} onChange={(e) => setOrder({ ...order, refund_amount: e.target.value })} />
              </label>
            </div>

            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-2 py-2 font-medium">商品编码</th>
                    <th className="px-2 py-2 font-medium">数量</th>
                    <th className="px-2 py-2 font-medium">单价</th>
                    <th className="px-2 py-2 font-medium">优惠</th>
                    <th className="px-2 py-2 font-medium">实付</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, i) => (
                    <tr key={i} className="border-t">
                      <td className="px-2 py-1">
                        <input className={fieldCls} value={line.product_id} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, product_id: e.target.value } : x)))} />
                      </td>
                      <td className="px-2 py-1">
                        <input className={fieldCls} type="number" value={line.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                      </td>
                      <td className="px-2 py-1">
                        <input className={fieldCls} type="number" step="0.01" value={line.unit_price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)))} />
                      </td>
                      <td className="px-2 py-1">
                        <input className={fieldCls} type="number" step="0.01" value={line.discount_amount} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, discount_amount: e.target.value } : x)))} />
                      </td>
                      <td className="px-2 py-2 text-slate-600">{linePay(line).toFixed(2)}</td>
                      <td className="px-2 py-1">
                        {lines.length > 1 ? (
                          <button type="button" className="text-xs text-slate-500" onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                            删除
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="rounded-lg border px-3 py-2 text-sm"
                onClick={() => setLines([...lines, { product_id: "", quantity: "1", unit_price: "", discount_amount: "0" }])}
              >
                添加一行
              </button>
              <button disabled={busy !== ""} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {busy === "order" ? "保存中…" : "保存整单"}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <>
          <ol className="rounded-xl border bg-white px-5 py-4 text-sm leading-7 text-slate-600 shadow-sm">
            <li>1. 建议顺序：商品 → 库存 → 订单 → 订单行 → 广告日统计</li>
            <li>2. 编码用 UTF-8（Excel 另存为 CSV UTF-8）。中文列名也可以，如「商品编码」「库存」</li>
            <li>3. 「按主键覆盖」更新已有行；「清空本表再导入」会先删该表数据（商品还会清依赖表）</li>
          </ol>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            {datasets.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => {
                  setKind(d.key);
                  setPreview(null);
                  setFile(null);
                  setMessage("");
                  setError("");
                }}
                className={`rounded-xl border px-3 py-3 text-left text-sm shadow-sm ${
                  kind === d.key ? "border-blue-500 bg-blue-50 font-semibold" : "bg-white"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <section className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-600">{current?.hint}</p>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => void downloadTemplate()}>
                下载 {current?.label} 模板
              </button>
              <label className="rounded-lg border bg-slate-50 px-3 py-2 text-sm">
                选择 CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="ml-2 text-xs"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setPreview(null);
                    setMessage("");
                  }}
                />
              </label>
              <label className="text-sm text-slate-600">
                写入方式
                <select
                  className="ml-2 rounded border px-2 py-1"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "upsert" | "replace")}
                >
                  <option value="upsert">按主键覆盖</option>
                  <option value="replace">清空本表再导入</option>
                </select>
              </label>
            </div>
            {file ? <p className="text-xs text-slate-400">已选 {file.name}</p> : null}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={busy !== ""}
                className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50"
                onClick={() => void doPreview()}
              >
                {busy === "preview" ? "校验中…" : "预览校验"}
              </button>
              <button
                type="button"
                disabled={busy !== "" || !file}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => void doCommit()}
              >
                {busy === "commit" ? "写入中…" : "确认导入"}
              </button>
            </div>
          </section>

          {preview ? (
            <section className="space-y-3 rounded-xl border bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold">
                {preview.ok ? `校验通过，共 ${preview.count} 行` : `校验失败，共 ${preview.errors.length} 类问题`}
              </h2>
              {preview.errors.length ? (
                <ul className="max-h-40 space-y-1 overflow-auto text-sm text-red-700">
                  {preview.errors.map((e, i) => (
                    <li key={i}>
                      第 {e.row} 行：{e.message}
                    </li>
                  ))}
                </ul>
              ) : null}
              {preview.preview.length ? (
                <div className="overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        {preview.columns.map((c) => (
                          <th key={c} className="px-2 py-1 font-medium">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.preview.map((r, i) => (
                        <tr key={i} className="border-t">
                          {preview.columns.map((c) => (
                            <td key={c} className="px-2 py-1">
                              {r[c]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
