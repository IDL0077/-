"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/role";
import { useRefresh } from "@/lib/refresh";
import { PageHeader } from "@/components/PageHeader";

type Staff = {
  id: number;
  email: string;
  name: string;
  is_active: boolean;
  role: string;
  role_name: string;
};
type Role = { id: number; code: string; name: string };
type Perm = { id: number; code: string; name: string };
type Settings = {
  me: { id: number; role: string; can_edit: boolean };
  users: Staff[];
  roles: Role[];
  permissions: Perm[];
  matrix: Record<string, string[]>;
};

export default function SettingsPage() {
  const me = useMe();
  const { tick } = useRefresh();
  const [data, setData] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [email, setEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [password, setPassword] = useState("demo123");
  const [newRole, setNewRole] = useState("operator");

  function load() {
    api<Settings>("/api/settings")
      .then(setData)
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
  }, [me.role, tick]);

  async function patch(id: number, body: { is_active?: boolean; role?: string }) {
    setHint("");
    try {
      await api(`/api/settings/users/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      setHint("已保存，该账号下次请求会用新角色权限。");
      load();
    } catch (e) {
      setHint(e instanceof Error ? e.message : "保存失败");
    }
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-400">加载权限与系统…</div>;

  const roleCodes = data.roles.map((r) => r.code);

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="权限与系统"
        subtitle={
          data.me.can_edit
            ? "主管可建账号、重置密码、勾选权限矩阵；不能停用自己或最后一名主管。"
            : "管理层只读。改账号请让运营主管操作。"
        }
      />
      {hint ? <p className="text-sm text-blue-700">{hint}</p> : null}
      {data.me.can_edit ? (
        <form
          className="grid gap-2 rounded-xl border bg-white p-4 text-sm shadow-sm md:grid-cols-5"
          onSubmit={async (e) => {
            e.preventDefault();
            await api("/api/settings/users", {
              method: "POST",
              body: JSON.stringify({ email, name: newName, password, role: newRole }),
            });
            setHint("已新建账号。");
            setEmail("");
            setNewName("");
            load();
          }}
        >
          <input className="rounded-lg border px-3 py-2" placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="rounded-lg border px-3 py-2" placeholder="姓名" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <input className="rounded-lg border px-3 py-2" placeholder="初始密码" value={password} onChange={(e) => setPassword(e.target.value)} />
          <select className="rounded-lg border px-3 py-2" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
            {data.roles.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
          <button className="rounded-lg bg-blue-600 px-3 py-2 text-white">新建账号</button>
        </form>
      ) : null}
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">员工账号</h2>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">姓名</th>
              <th className="px-3 py-2 font-medium">邮箱</th>
              <th className="px-3 py-2 font-medium">角色</th>
              <th className="px-3 py-2 font-medium">状态</th>
              {data.me.can_edit ? <th className="px-3 py-2 font-medium">密码</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="px-3 py-2 font-medium">
                  {u.name}
                  {u.id === data.me.id ? <span className="ml-1 text-xs text-slate-400">我</span> : null}
                </td>
                <td className="px-3 py-2 text-slate-500">{u.email}</td>
                <td className="px-3 py-2">
                  {data.me.can_edit ? (
                    <select
                      className="rounded-lg border px-2 py-1 text-xs"
                      value={u.role}
                      disabled={u.id === data.me.id}
                      onChange={(e) => patch(u.id, { role: e.target.value })}
                    >
                      {data.roles.map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    u.role_name
                  )}
                </td>
                <td className="px-3 py-2">
                  {data.me.can_edit ? (
                    <button
                      type="button"
                      className={`rounded-lg border px-2 py-1 text-xs ${u.is_active ? "text-slate-700" : "text-red-700"}`}
                      onClick={() => patch(u.id, { is_active: !u.is_active })}
                    >
                      {u.is_active ? "在职" : "已停用"}
                    </button>
                  ) : u.is_active ? (
                    "在职"
                  ) : (
                    "已停用"
                  )}
                </td>
                {data.me.can_edit ? (
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      className="text-xs text-blue-700"
                      onClick={async () => {
                        const pwd = window.prompt("新密码（至少 6 位）", "demo123");
                        if (!pwd) return;
                        await api(`/api/settings/users/${u.id}/password`, { method: "PATCH", body: JSON.stringify({ password: pwd }) });
                        setHint("已重置密码。");
                      }}
                    >
                      重置
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="overflow-auto rounded-xl border bg-white shadow-sm">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">角色 × 权限</h2>
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="sticky left-0 bg-slate-50 px-3 py-2 font-medium">权限</th>
              {data.roles.map((r) => (
                <th key={r.code} className="px-3 py-2 font-medium">
                  {r.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.permissions.map((p) => (
              <tr key={p.code} className="border-t">
                <td className="sticky left-0 bg-white px-3 py-2">
                  <div className="font-mono text-[11px]">{p.code}</div>
                  <div className="text-slate-500">{p.name}</div>
                </td>
                {roleCodes.map((code) => {
                  const on = (data.matrix[code] || []).includes(p.code);
                  return (
                    <td key={code} className="px-3 py-2 text-center">
                      {data.me.can_edit ? (
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={async () => {
                            const cur = new Set(data.matrix[code] || []);
                            if (on) cur.delete(p.code);
                            else cur.add(p.code);
                            await api(`/api/settings/roles/${code}/permissions`, {
                              method: "PUT",
                              body: JSON.stringify({ codes: Array.from(cur) }),
                            });
                            setHint("已更新权限矩阵，该角色下次请求生效。");
                            load();
                          }}
                        />
                      ) : on ? (
                        <span className="font-semibold text-emerald-700">Y</span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
