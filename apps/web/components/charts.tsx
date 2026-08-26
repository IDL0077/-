"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/format";

export function Sparkline({ data, color = "#2563eb" }: { data: number[]; color?: string }) {
  if (!data.length) return null;
  const w = 88;
  const h = 28;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data
    .map((v, i) => {
      const x = (i / Math.max(data.length - 1, 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="1.8" points={pts} />
    </svg>
  );
}

function compact(n: number) {
  const v = Math.abs(n);
  if (v >= 10000) return `${(n / 10000).toFixed(v >= 100000 ? 0 : 1)}万`;
  if (v > 0 && v < 1) return n.toFixed(2);
  return n.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

export type SeriesLine = {
  label: string;
  color: string;
  values: number[];
  format?: (n: number) => string;
};

function ScrollPlot({
  dates,
  lines,
  onIndexClick,
  fillHeight = false,
}: {
  dates: string[];
  lines: SeriesLine[];
  onIndexClick?: (i: number) => void;
  fillHeight?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [cw, setCw] = useState(0);
  const [ch, setCh] = useState(180);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const wrap = wrapRef.current;
    if (!host || !wrap) return;
    const apply = () => {
      setCw(wrap.clientWidth);
      if (!fillHeight) return;
      const next = wrap.clientHeight;
      if (next > 0) setCh(Math.min(next, 260));
    };
    const ro = new ResizeObserver(apply);
    ro.observe(host);
    ro.observe(wrap);
    apply();
    return () => ro.disconnect();
  }, [fillHeight]);

  const yW = 44;
  const h = fillHeight ? Math.min(Math.max(ch || 180, 160), 260) : 180;
  const padT = 10;
  const padB = 24;
  const dayW = 46;
  const plotAvail = Math.max(cw - yW, 0);
  const needScroll = dates.length * dayW > plotAvail && dates.length > 10;
  const plotW = needScroll ? dates.length * dayW : Math.max(plotAvail, dates.length * 28, 200);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !needScroll) return;
    el.scrollLeft = el.scrollWidth;
  }, [needScroll, plotW, dates.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [needScroll, plotW]);

  if (!dates.length || !lines.length) return <div className="p-6 text-sm text-slate-400">暂无趋势</div>;

  const primary = lines[0].values;
  const maxY = Math.max(...primary, 1);
  const x = (i: number) => (i / Math.max(dates.length - 1, 1)) * Math.max(plotW - 16, 1) + 8;
  const yOf = (vals: number[], v: number) => {
    const m = Math.max(...vals, 1);
    return padT + (1 - v / m) * (h - padT - padB);
  };
  const path = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)} ${yOf(vals, v)}`).join(" ");
  const ticks = [0, 0.5, 1];
  const tipI = hover;

  return (
    <div ref={hostRef} className={fillHeight ? "flex h-full min-h-[160px] w-full flex-col" : "w-full"}>
      {needScroll ? (
        <p className="mb-1 shrink-0 text-[11px] text-slate-400">滚轮或左右滑动查看全部日期，最新日期在右侧。</p>
      ) : null}
      <div ref={wrapRef} className={fillHeight ? "flex min-h-0 w-full flex-1 overflow-hidden" : "flex w-full"}>
        <svg width={yW} height={h} className="shrink-0">
          {ticks.map((t) => {
            const y = padT + (1 - t) * (h - padT - padB);
            return (
              <text key={t} x={yW - 6} y={y + 3} textAnchor="end" className="fill-slate-400" fontSize="10">
                {compact(maxY * t)}
              </text>
            );
          })}
        </svg>
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-x-auto" style={{ scrollbarWidth: "thin" }}>
          <svg width={plotW} height={h} className="block" onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => {
              const y = padT + (1 - t) * (h - padT - padB);
              return <line key={t} x1={0} x2={plotW} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />;
            })}
            {lines.map((ln) => (
              <path key={ln.label} d={path(ln.values)} fill="none" stroke={ln.color} strokeWidth="2.2" />
            ))}
            {dates.map((d, i) => (
              <g key={d}>
                <rect
                  x={x(i) - dayW / 2}
                  y={0}
                  width={dayW}
                  height={h - 18}
                  fill="transparent"
                  className={onIndexClick ? "cursor-pointer" : "cursor-crosshair"}
                  onMouseEnter={() => setHover(i)}
                  onClick={() => {
                    onIndexClick?.(i);
                  }}
                />
                <circle
                  cx={x(i)}
                  cy={yOf(primary, primary[i] || 0)}
                  r={hover === i ? 4.5 : 2.5}
                  fill={lines[0].color}
                  pointerEvents="none"
                />
                <text
                  x={x(i)}
                  y={h - 10}
                  textAnchor="middle"
                  className="fill-slate-500"
                  fontSize="10"
                  pointerEvents="none"
                >
                  {d.slice(5)}
                </text>
              </g>
            ))}
            {tipI != null ? (
              <g pointerEvents="none">
                <line x1={x(tipI)} x2={x(tipI)} y1={padT} y2={h - padB} stroke="#94a3b8" strokeDasharray="3 3" />
                <foreignObject
                  x={Math.min(Math.max(x(tipI) - 70, 0), Math.max(plotW - 140, 0))}
                  y={8}
                  width="140"
                  height={20 + lines.length * 16}
                >
                  <div className="rounded-md border bg-white/95 px-2 py-1 text-[11px] shadow-sm">
                    <div className="font-medium text-slate-700">{dates[tipI]}</div>
                    {lines.map((ln) => (
                      <div key={ln.label} style={{ color: ln.color }}>
                        {ln.label} {(ln.format || money)(ln.values[tipI] || 0)}
                      </div>
                    ))}
                  </div>
                </foreignObject>
              </g>
            ) : null}
          </svg>
        </div>
      </div>
    </div>
  );
}

export function NamedTrend({
  dates,
  lines,
  onIndexClick,
  fillHeight,
}: {
  dates: string[];
  lines: SeriesLine[];
  onIndexClick?: (i: number) => void;
  fillHeight?: boolean;
}) {
  return <ScrollPlot dates={dates} lines={lines} onIndexClick={onIndexClick} fillHeight={fillHeight} />;
}

export function SeriesChart({
  rows,
  color = "#2563eb",
  label,
  format,
  onPointClick,
  fillHeight,
}: {
  rows: { date: string; value: number }[];
  color?: string;
  label: string;
  format?: (n: number) => string;
  onPointClick?: (row: { date: string; value: number }) => void;
  fillHeight?: boolean;
}) {
  return (
    <ScrollPlot
      dates={rows.map((r) => r.date)}
      lines={[{ label, color, values: rows.map((r) => r.value), format }]}
      onIndexClick={onPointClick ? (i) => onPointClick(rows[i]) : undefined}
      fillHeight={fillHeight}
    />
  );
}

export function TrendChart({
  rows,
  onPointClick,
  fillHeight,
}: {
  rows: { date: string; gmv: number; orders: number }[];
  onPointClick?: (row: { date: string; gmv: number; orders: number }) => void;
  fillHeight?: boolean;
}) {
  return (
    <ScrollPlot
      dates={rows.map((r) => r.date)}
      lines={[
        { label: "GMV", color: "#2563eb", values: rows.map((r) => r.gmv), format: (n) => `¥${money(n)}` },
        { label: "订单", color: "#10b981", values: rows.map((r) => r.orders), format: (n) => String(n) },
      ]}
      onIndexClick={onPointClick ? (i) => onPointClick(rows[i]) : undefined}
      fillHeight={fillHeight}
    />
  );
}

const COLORS = ["#2563eb", "#38bdf8", "#34d399", "#f59e0b", "#a78bfa", "#f43f5e"];

export function Donut({
  items,
  onItemClick,
  centerLabel = "合计",
  format,
}: {
  items: { label: string; value: number }[];
  onItemClick?: (label: string) => void;
  centerLabel?: string;
  format?: (n: number) => string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const r = 54;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const active = items.find((i) => i.label === hover);
  const fmt = format || ((n: number) => `¥${money(n)}`);

  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg width="140" height="140" viewBox="0 0 140 140">
        <g transform="translate(70,70) rotate(-90)">
          {items.map((it, i) => {
            const len = (it.value / total) * c;
            const dash = `${len} ${c - len}`;
            const dim = hover && hover !== it.label;
            const el = (
              <circle
                key={`${it.label}-${i}`}
                r={r}
                fill="none"
                stroke={COLORS[i % COLORS.length]}
                strokeWidth={hover === it.label ? 20 : 18}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                opacity={dim ? 0.35 : 1}
                className={onItemClick ? "cursor-pointer" : undefined}
                onMouseEnter={() => setHover(it.label)}
                onMouseLeave={() => setHover(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onItemClick?.(it.label);
                }}
              />
            );
            offset += len;
            return el;
          })}
        </g>
        <text x="70" y="66" textAnchor="middle" className="fill-slate-500" fontSize="11">
          {active ? active.label : centerLabel}
        </text>
        <text x="70" y="84" textAnchor="middle" className="fill-slate-900" fontSize="13" fontWeight="700">
          {active ? `${((active.value / total) * 100).toFixed(1)}%` : fmt(items.reduce((s, i) => s + i.value, 0))}
        </text>
      </svg>
      <ul className="min-w-[160px] flex-1 space-y-1 text-sm">
        {items.map((it, i) => (
          <li key={`${it.label}-${i}`}>
            <button
              type="button"
              className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left ${
                onItemClick ? "hover:bg-slate-50" : ""
              } ${hover === it.label ? "bg-slate-50" : ""}`}
              onMouseEnter={() => setHover(it.label)}
              onMouseLeave={() => setHover(null)}
              onClick={(e) => {
                e.stopPropagation();
                onItemClick?.(it.label);
              }}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
              <span className="truncate text-slate-600">{it.label}</span>
              <span className="ml-auto font-medium">{fmt(it.value)}</span>
              <span className="w-12 text-right text-xs text-slate-400">{((it.value / total) * 100).toFixed(1)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChartCard({
  title,
  extra,
  onOpen,
  className = "",
  children,
}: {
  title: string;
  extra?: ReactNode;
  onOpen?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      role={onOpen ? "button" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={onOpen}
      onKeyDown={
        onOpen
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen();
              }
            }
          : undefined
      }
      className={`flex h-full flex-col rounded-xl border bg-white p-4 shadow-sm ${
        onOpen ? "cursor-pointer transition hover:border-blue-400 hover:shadow-md" : ""
      } ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="flex items-center gap-3">
          {extra}
          {onOpen ? <span className="text-[11px] font-medium text-blue-600">查看明细</span> : null}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

export function HBar({
  items,
  format,
  onItemClick,
}: {
  items: { label: string; value: number }[];
  format?: (n: number) => string;
  onItemClick?: (label: string) => void;
}) {
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const fmt = format || ((n: number) => String(n));
  return (
    <ul className="space-y-2">
      {items.map((it, i) => (
        <li key={`${it.label}-${i}`}>
          <button
            type="button"
            className={`w-full text-left ${onItemClick ? "cursor-pointer" : "cursor-default"}`}
            onClick={() => onItemClick?.(it.label)}
          >
            <div className="mb-0.5 flex justify-between gap-2 text-xs">
              <span className="truncate text-slate-600">{it.label}</span>
              <span className="shrink-0 font-medium">{fmt(it.value)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(4, (Math.abs(it.value) / max) * 100)}%`, background: COLORS[i % COLORS.length] }}
              />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
