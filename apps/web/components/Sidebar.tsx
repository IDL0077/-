"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Me } from "@/lib/api";
import { NAV_GROUPS, canSee } from "@/lib/nav";

export function Sidebar({ me }: { me: Me }) {
  const pathname = usePathname();
  return (
    <aside className="flex w-[220px] shrink-0 flex-col" style={{ backgroundColor: "#0f1c3f", color: "#fff" }}>
      <div className="flex items-center gap-2 px-4 py-5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-500 text-sm font-bold">AI</span>
        <div>
          <div className="text-sm font-bold leading-tight">电商运营 Copilot</div>
          <div className="text-[11px] font-medium text-white">内部经营工作台</div>
        </div>
      </div>
      <nav className="flex-1 space-y-4 overflow-auto px-3 pb-4">
        {NAV_GROUPS.map((g) => {
          const items = g.items.filter((it) => canSee(it, me));
          if (!items.length) return null;
          return (
            <div key={g.title || "root"}>
              {g.title ? (
                <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-white/90">
                  {g.title}
                </div>
              ) : null}
              <div className="space-y-0.5">
                {items.map((it) => {
                  const on = pathname === it.href;
                  return (
                    <Link
                      key={`${it.href}-${it.label}`}
                      href={it.href}
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] font-semibold"
                      style={{
                        color: "#ffffff",
                        backgroundColor: on ? "#1d4ed8" : "transparent",
                      }}
                    >
                      <span>{it.label}</span>
                      {!it.ready ? <span className="text-[10px] font-medium text-white/80">待完善</span> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
