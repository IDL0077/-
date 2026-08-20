"use client";

import { useRouter } from "next/navigation";
import type { Me } from "@/lib/api";
import { GREETING } from "@/lib/nav";

export function Topbar({
  me,
  businessDate,
  onRefresh,
}: {
  me: Me;
  businessDate?: string;
  onRefresh?: () => void;
}) {
  const router = useRouter();
  const hour = new Date().getHours();
  const hello = hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-white px-5">
      <div>
        <div className="text-sm font-semibold text-slate-800">
          {hello}，{me.name}
        </div>
        <div className="text-xs text-slate-500">
          {me.role_name}
          {businessDate ? ` · 业务日 ${businessDate}` : ""} · {GREETING[me.role] || ""}
        </div>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className="rounded-md border bg-slate-50 px-3 py-1.5 text-slate-600">内部店铺 · 模拟数据</span>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-md border px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
        >
          刷新数据
        </button>
        <div className="flex items-center gap-2 rounded-full border py-1 pl-1 pr-3">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
            {me.name.slice(0, 1)}
          </span>
          <span className="font-medium">{me.name}</span>
        </div>
        <button
          className="text-xs font-semibold text-blue-700"
          onClick={() => {
            localStorage.removeItem("token");
            router.replace("/login");
          }}
        >
          切换身份
        </button>
      </div>
    </header>
  );
}
