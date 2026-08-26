"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";

export const field = "w-full rounded-lg border px-3 py-2 text-sm";

export function PageShell({ children }: { children: ReactNode }) {
  return <div className="p-6">{children}</div>;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-6" onClick={onClose}>
      <div className={`mt-8 w-full rounded-xl border bg-white p-5 shadow-xl ${wide ? "max-w-3xl" : "max-w-lg"}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">{title}</h2>
          <button type="button" className="text-sm text-slate-400 hover:text-slate-700" onClick={onClose}>
            关闭
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ScrollCard({
  header,
  children,
  className = "",
  maxH = "70vh",
}: {
  header?: ReactNode;
  children: ReactNode;
  className?: string;
  maxH?: string;
}) {
  return (
    <section className={`overflow-hidden rounded-xl border bg-white shadow-sm ${className}`}>
      {header ? <div className="border-b">{header}</div> : null}
      <div className="overflow-y-auto" style={{ maxHeight: maxH }}>
        {children}
      </div>
    </section>
  );
}

export function Combo({
  options,
  value,
  onChange,
  placeholder = "搜索选择",
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === value);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return options.slice(0, 40);
    return options.filter((o) => o.label.toLowerCase().includes(t) || o.id.toLowerCase().includes(t)).slice(0, 40);
  }, [options, q]);

  return (
    <div className="relative">
      <input
        className={field}
        placeholder={placeholder}
        value={open ? q : selected?.label || q}
        onFocus={() => {
          setOpen(true);
          setQ("");
        }}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open ? (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border bg-white py-1 text-sm shadow-lg">
          {filtered.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 ${o.id === value ? "bg-blue-50" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(o.id);
                  setQ("");
                  setOpen(false);
                }}
              >
                {o.label}
              </button>
            </li>
          ))}
          {filtered.length === 0 ? <li className="px-3 py-2 text-slate-400">没有匹配项</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder,
  extra,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  placeholder: string;
  extra?: ReactNode;
}) {
  function go(e: FormEvent) {
    e.preventDefault();
    onSubmit?.();
  }
  return (
    <form onSubmit={go} className="flex flex-wrap gap-2">
      <input className="min-w-[180px] flex-1 rounded-lg border px-3 py-2 text-sm" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {extra}
      {onSubmit ? (
        <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">
          查找
        </button>
      ) : null}
    </form>
  );
}

export function Tabs({
  items,
  value,
  onChange,
}: {
  items: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`rounded-lg px-3 py-1.5 text-sm ${value === t.id ? "bg-blue-600 font-semibold text-white" : "border bg-white"}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function thCls() {
  return "sticky top-0 z-10 bg-slate-50 px-3 py-2 font-medium";
}
