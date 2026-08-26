"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { Modal, PageShell, ScrollCard, field } from "@/components/ui";

type Product = {
  id: string;
  name: string;
  category: string;
  brand: string;
  price: number;
  cost: number;
  status: string;
  created_at: string;
  stock: number | null;
  reserved_stock: number | null;
  specs?: string;
};

type Edit = {
  name: string;
  category: string;
  brand: string;
  price: string;
  cost: string;
  status: string;
  stock: string;
  reserved_stock: string;
  specs: string;
};

const blankCreate = { id: "", name: "", category: "数码", brand: "", price: "", cost: "", status: "on_sale", stock: "", specs: "" };

function toEdit(p: Product): Edit {
  return {
    name: p.name,
    category: p.category,
    brand: p.brand,
    price: String(p.price),
    cost: String(p.cost),
    status: p.status === "off_sale" ? "off_sale" : "on_sale",
    stock: p.stock == null ? "" : String(p.stock),
    reserved_stock: p.reserved_stock == null ? "0" : String(p.reserved_stock),
    specs: p.specs || "",
  };
}

function CatalogInner() {
  const me = useMe();
  const canImport = me.permissions.includes("data.import");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Product[]>([]);
  const [picked, setPicked] = useState<Product | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState("");
  const [creating, setCreating] = useState(false);
  const [create, setCreate] = useState(blankCreate);

  function load(query = q) {
    setError("");
    api<{ items: Product[] }>(`/api/catalog/products?q=${encodeURIComponent(query)}`)
      .then((d) => {
        setItems(d.items);
        setPicked((cur) => {
          if (!cur) return cur;
          const next = d.items.find((p) => p.id === cur.id) || null;
          if (next) setEdit(toEdit(next));
          return next;
        });
      })
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    load(q);
  }

  function open(p: Product) {
    setPicked(p);
    setEdit(toEdit(p));
    setHint("");
    setError("");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!picked || !edit) return;
    setBusy("save");
    setError("");
    setHint("");
    try {
      const body: Record<string, unknown> = {
        name: edit.name,
        category: edit.category,
        brand: edit.brand,
        price: Number(edit.price),
        cost: Number(edit.cost),
        status: edit.status,
        specs: edit.specs,
      };
      if (edit.stock.trim() !== "") {
        body.stock = Number(edit.stock);
        body.reserved_stock = Number(edit.reserved_stock || "0");
      }
      const updated = await api<Product>(`/api/catalog/products/${encodeURIComponent(picked.id)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setPicked(updated);
      setEdit(toEdit(updated));
      setHint("已保存。编码不能改，写错编码请删除后重新录入。");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setBusy("");
    }
  }

  async function offShelf() {
    if (!picked || !edit) return;
    setBusy("off");
    setError("");
    try {
      const updated = await api<Product>(`/api/catalog/products/${encodeURIComponent(picked.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: edit.name,
          category: edit.category,
          brand: edit.brand,
          price: Number(edit.price),
          cost: Number(edit.cost),
          status: "off_sale",
          specs: edit.specs,
        }),
      });
      setPicked(updated);
      setEdit(toEdit(updated));
      setHint("已下架，列表里仍能搜到，可再改回在售。");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "下架失败");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!picked) return;
    if (!window.confirm(`删除商品 ${picked.id} ${picked.name}？有订单/评价/广告/报价的不能删，只能下架。`)) return;
    setBusy("del");
    setError("");
    setHint("");
    try {
      await api(`/api/catalog/products/${encodeURIComponent(picked.id)}`, { method: "DELETE" });
      setHint(`已删除 ${picked.id}。`);
      setPicked(null);
      setEdit(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setBusy("");
    }
  }

  async function createProduct(e: FormEvent) {
    e.preventDefault();
    if (!create.id.trim() || !create.name.trim()) return;
    setBusy("create");
    setError("");
    try {
      const created = await api<Product>("/api/catalog/new-product", {
        method: "POST",
        body: JSON.stringify({
          ...create,
          price: Number(create.price) || 0,
          cost: Number(create.cost) || 0,
          stock: create.stock.trim() === "" ? null : Number(create.stock),
        }),
      });
      setCreating(false);
      setCreate(blankCreate);
      setHint(`已新建 ${created.id}。`);
      open(created);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "新建失败");
    } finally {
      setBusy("");
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="产品库"
        subtitle="点一行看详情。新建用右上角按钮。"
        actions={
          canImport ? (
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => setCreating(true)}>
              新建商品
            </button>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ScrollCard
          maxH="70vh"
          header={
            <form onSubmit={onSearch} className="flex gap-2 p-3">
              <input
                className="flex-1 rounded-lg border px-3 py-2 text-sm"
                placeholder="搜编码 / 名称 / 品牌"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">
                查找
              </button>
            </form>
          }
        >
          {error ? <p className="px-4 py-3 text-sm text-red-600">{error}</p> : null}
          {hint && !picked ? <p className="px-4 py-3 text-sm text-emerald-700">{hint}</p> : null}
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">商品</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">售价</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">成本</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 font-medium">库存</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr
                  key={p.id}
                  className={`cursor-pointer border-t hover:bg-slate-50 ${picked?.id === p.id ? "bg-blue-50" : ""}`}
                  onClick={() => open(p)}
                >
                  <td className="px-3 py-2">
                    <div className="font-medium">
                      {p.name}
                      {p.status === "off_sale" ? <span className="ml-2 text-[11px] text-slate-400">已下架</span> : null}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">{p.id}</div>
                  </td>
                  <td className="px-3 py-2">¥{money(p.price)}</td>
                  <td className="px-3 py-2">¥{money(p.cost)}</td>
                  <td className="px-3 py-2">{p.stock ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollCard>
        <aside className="rounded-xl border bg-white p-4 shadow-sm lg:sticky lg:top-4">
          {picked && edit ? (
            canImport ? (
              <form onSubmit={save} className="space-y-2 text-sm">
                <h2 className="font-semibold">商品详情</h2>
                <p className="font-mono text-xs text-slate-400">编码 {picked.id}（不能改）</p>
                <label className="block text-xs text-slate-500">
                  名称
                  <input className={`${field} mt-1`} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-slate-500">
                    类目
                    <input className={`${field} mt-1`} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />
                  </label>
                  <label className="block text-xs text-slate-500">
                    品牌
                    <input className={`${field} mt-1`} value={edit.brand} onChange={(e) => setEdit({ ...edit, brand: e.target.value })} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-slate-500">
                    售价
                    <input className={`${field} mt-1`} value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
                  </label>
                  <label className="block text-xs text-slate-500">
                    成本
                    <input className={`${field} mt-1`} value={edit.cost} onChange={(e) => setEdit({ ...edit, cost: e.target.value })} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-slate-500">
                    库存
                    <input className={`${field} mt-1`} value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: e.target.value })} placeholder="空=不改库存" />
                  </label>
                  <label className="block text-xs text-slate-500">
                    状态
                    <select className={`${field} mt-1`} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                      <option value="on_sale">在售</option>
                      <option value="off_sale">下架</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs text-slate-500">
                  规格参数
                  <textarea className={`${field} mt-1`} rows={3} value={edit.specs} onChange={(e) => setEdit({ ...edit, specs: e.target.value })} />
                </label>
                {hint ? <p className="text-xs text-emerald-700">{hint}</p> : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="submit" disabled={!!busy} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-50">
                    {busy === "save" ? "保存中…" : "保存修改"}
                  </button>
                  <button type="button" disabled={!!busy} className="rounded-lg border px-3 py-2" onClick={offShelf}>
                    下架
                  </button>
                  <button type="button" disabled={!!busy} className="rounded-lg border border-red-200 px-3 py-2 text-red-700" onClick={remove}>
                    删除
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2 text-sm">
                <h2 className="font-semibold">{picked.name}</h2>
                <p className="font-mono text-xs text-slate-400">{picked.id}</p>
                <p>
                  类目 {picked.category} · {picked.brand}
                </p>
                <p>
                  售价 ¥{money(picked.price)} · 成本 ¥{money(picked.cost)}
                </p>
                <p>
                  库存 {picked.stock ?? "未建仓"}（预留 {picked.reserved_stock ?? 0}）
                </p>
                <p>状态 {picked.status === "off_sale" ? "已下架" : "在售"}</p>
                {picked.specs ? <p className="whitespace-pre-wrap text-xs text-slate-500">{picked.specs}</p> : null}
              </div>
            )
          ) : (
            <p className="text-sm text-slate-500">点左侧商品看详情。主管可用右上角新建。</p>
          )}
        </aside>
      </div>
      <Modal open={creating} title="新建商品" onClose={() => setCreating(false)}>
        <form onSubmit={createProduct} className="space-y-2 text-sm">
          <input className={field} placeholder="编码，如 030605" value={create.id} onChange={(e) => setCreate({ ...create, id: e.target.value })} />
          <input className={field} placeholder="名称" value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input className={field} placeholder="类目" value={create.category} onChange={(e) => setCreate({ ...create, category: e.target.value })} />
            <input className={field} placeholder="品牌" value={create.brand} onChange={(e) => setCreate({ ...create, brand: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input className={field} placeholder="售价" value={create.price} onChange={(e) => setCreate({ ...create, price: e.target.value })} />
            <input className={field} placeholder="成本" value={create.cost} onChange={(e) => setCreate({ ...create, cost: e.target.value })} />
          </div>
          <input className={field} placeholder="库存（可空）" value={create.stock} onChange={(e) => setCreate({ ...create, stock: e.target.value })} />
          <textarea className={field} rows={2} placeholder="规格" value={create.specs} onChange={(e) => setCreate({ ...create, specs: e.target.value })} />
          {error && creating ? <p className="text-red-600">{error}</p> : null}
          <button type="submit" disabled={!!busy} className="rounded-lg bg-blue-600 px-3 py-2 text-white">
            {busy === "create" ? "保存中…" : "创建"}
          </button>
        </form>
      </Modal>
    </PageShell>
  );
}

export default function CatalogPage() {
  return <CatalogInner />;
}
