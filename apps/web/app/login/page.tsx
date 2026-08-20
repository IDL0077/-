"use client";

import { FormEvent, useState } from "react";
import { API } from "@/lib/api";

const ACCOUNTS = [
  ["运营专员", "operator@shop.local", "看异常、建任务，右侧追问原因"],
  ["商品经理", "pm@shop.local", "毛利榜、库存天数、差评主题"],
  ["广告投手", "ads@shop.local", "ROAS、提报预算，不直接改库"],
  ["运营主管", "manager@shop.local", "全局异常、待审批、派活"],
  ["管理层", "exec@shop.local", "只读汇总，不下钻明细"],
];

export default function LoginPage() {
  const [email, setEmail] = useState("operator@shop.local");
  const [password, setPassword] = useState("demo123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "登录失败");
      localStorage.setItem("token", data.token);
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center" style={{ backgroundColor: "#0f1c3f" }}>
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-sm font-bold text-white">AI</span>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">E-Commerce Copilot</p>
        </div>
        <h1 className="mt-3 text-2xl font-semibold">内部运营工作台</h1>
        <p className="mt-1 text-sm text-slate-500">五个身份共用一套界面；菜单、指标和 AI 问法按权限变化。</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <label className="block text-sm">
            邮箱
            <input
              className="mt-1 w-full rounded-lg border px-3 py-2"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            密码
            <input
              type="password"
              className="mt-1 w-full rounded-lg border px-3 py-2"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 py-2.5 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {loading ? "登录中…" : "进入工作台"}
          </button>
        </form>
        <div className="mt-6 grid grid-cols-1 gap-2">
          {ACCOUNTS.map(([label, mail, hint]) => (
            <button
              key={mail}
              type="button"
              onClick={() => setEmail(mail)}
              className="rounded-lg border px-3 py-2 text-left text-sm hover:border-blue-500"
            >
              <div className="flex justify-between">
                <span className="font-medium">{label}</span>
                <span className="text-slate-400">{mail}</span>
              </div>
              <div className="mt-0.5 text-xs text-slate-400">{hint}</div>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-400">演示密码均为 demo123</p>
      </div>
    </div>
  );
}
