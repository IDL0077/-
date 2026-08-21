"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { money } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import ImportWorkbench from "@/components/ImportWorkbench";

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
  const router = useRouter();
  const search = useSearchParams();
  const canImport = me.permissions.includes("data.import");
  const tab = search.get("tab") === "import" && canImport ? "import" : "products";
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Product[]>([]);
  const [picked, setPicked] = useState<Product | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState("");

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

  function go(next: "products" | "import") {
    router.replace(next === "import" ? "/catalog?tab=import" : "/catalog");
  }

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

  return (
    <div className="p-6">
      <PageHeader title="产品库" subtitle="全量 SKU，含刚手工录入的商品。点一行可改信息或删除（主管）。" />
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          className={`rounded-lg px-4 py-2 text-sm ${tab === "products" ? "bg-blue-600 font-semibold text-white" : "border bg-white"}`}
          onClick={() => go("products")}
        >
          商品
        </button>
        {canImport ? (
          <button
            type="button"
            className={`rounded-lg px-4 py-2 text-sm ${tab === "import" ? "bg-blue-600 font-semibold text-white" : "border bg-white"}`}
            onClick={() => go("import")}
          >
            导入
          </button>
        ) : null}
      </div>
      {tab === "import" ? (
        <ImportWorkbench />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
            <form onSubmit={onSearch} className="flex gap-2 border-b p-3">
              <input
                className="flex-1 rounded-lg border px-3 py-2 text-sm"
                placeholder="搜编码 / 名称 / 品牌，例如刚保存的 030605"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">
                查找
              </button>
            </form>
            {error ? <p className="px-4 py-3 text-sm text-red-600">{error}</p> : null}
            {hint && !picked ? <p className="px-4 py-3 text-sm text-emerald-700">{hint}</p> : null}
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">商品</th>
                  <th className="px-3 py-2 font-medium">售价</th>
                  <th className="px-3 py-2 font-medium">成本</th>
                  <th className="px-3 py-2 font-medium">库存</th>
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
          </section>
          <aside className="rounded-xl border bg-white p-4 shadow-sm">
            {picked && edit ? (
              canImport ? (
                <form onSubmit={save} className="space-y-2 text-sm">
                  <h2 className="font-semibold">改商品</h2>
                  <p className="font-mono text-xs text-slate-400">编码 {picked.id}（不能改）</p>
                  <label className="block text-xs text-slate-500">
                    名称
                    <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-slate-500">
                      类目
                      <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />
                    </label>
                    <label className="block text-xs text-slate-500">
                      品牌
                      <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.brand} onChange={(e) => setEdit({ ...edit, brand: e.target.value })} />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-slate-500">
                      售价
                      <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
                    </label>
                    <label className="block text-xs text-slate-500">
                      成本
                      <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.cost} onChange={(e) => setEdit({ ...edit, cost: e.target.value })} />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-slate-500">
                      库存
                      <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: e.target.value })} placeholder="空=不改库存" />
                    </label>
                    <label className="block text-xs text-slate-500">
                      状态
                      <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                        <option value="on_sale">在售</option>
                        <option value="off_sale">下架</option>
                      </select>
                    </label>
                  </div>
                  <label className="block text-xs text-slate-500">
                    规格参数
                    <textarea className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" rows={3} value={edit.specs} onChange={(e) => setEdit({ ...edit, specs: e.target.value })} />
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
                  <p className="text-xs text-slate-400">改价、下架、删除需要主管账号。</p>
                </div>
              )
            ) : (
              <p className="text-sm text-slate-500">点一行看详情。主管可在右侧改名称/价格/库存，或删除录错的 SKU。</p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">加载产品库…</div>}>
      <CatalogInner />
    </Suspense>
  );
}
