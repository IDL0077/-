"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Me } from "@/lib/api";
import { GREETING } from "@/lib/nav";

export function Topbar({
  me,
  businessDate,
  onRefresh,
  copilotOpen = false,
  onToggleCopilot,
  showCopilot = true,
}: {
  me: Me;
  businessDate?: string;
  onRefresh?: () => void;
  copilotOpen?: boolean;
  onToggleCopilot?: () => void;
  showCopilot?: boolean;
}) {
  const router = useRouter();
  const [hello, setHello] = useState("你好");
  const [pwdOpen, setPwdOpen] = useState(false);
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [pwdHint, setPwdHint] = useState("");

  useEffect(() => {
    const hour = new Date().getHours();
    setHello(hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好");
  }, []);

  async function changePassword() {
    setPwdHint("");
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ old_password: oldPwd, new_password: newPwd }),
      });
      setPwdHint("密码已更新。");
      setOldPwd("");
      setNewPwd("");
      setPwdOpen(false);
    } catch (e) {
      setPwdHint(e instanceof Error ? e.message : "修改失败");
    }
  }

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
        {showCopilot ? (
          <button
            type="button"
            onClick={onToggleCopilot}
            aria-pressed={copilotOpen}
            className={
              copilotOpen
                ? "rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700 transition-colors duration-200 hover:bg-blue-100"
                : "rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-blue-700"
            }
          >
            {copilotOpen ? "收起店舵 Copilot" : "激活店舵 Copilot"}
          </button>
        ) : null}
        <span className="rounded-md border bg-slate-50 px-3 py-1.5 text-slate-600">内部店铺 · 模拟数据</span>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-md border px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
        >
          刷新数据
        </button>
        <div className="relative flex items-center gap-2 rounded-full border py-1 pl-1 pr-3">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
            {me.name.slice(0, 1)}
          </span>
          <span className="font-medium">{me.name}</span>
          <button type="button" className="text-xs text-blue-700" onClick={() => setPwdOpen((v) => !v)}>
            改密码
          </button>
          {pwdOpen ? (
            <div className="absolute right-0 top-full z-20 mt-2 w-64 rounded-xl border bg-white p-3 shadow-lg">
              <input
                type="password"
                className="mb-2 w-full rounded-lg border px-2 py-1.5 text-sm"
                placeholder="当前密码"
                value={oldPwd}
                onChange={(e) => setOldPwd(e.target.value)}
              />
              <input
                type="password"
                className="mb-2 w-full rounded-lg border px-2 py-1.5 text-sm"
                placeholder="新密码（至少 6 位）"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
              />
              {pwdHint ? <p className="mb-2 text-xs text-red-600">{pwdHint}</p> : null}
              <button type="button" className="w-full rounded-lg bg-blue-600 py-1.5 text-xs text-white" onClick={changePassword}>
                保存密码
              </button>
            </div>
          ) : null}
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
