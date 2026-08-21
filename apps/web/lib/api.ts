export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export type Me = {
  id: number;
  email: string;
  name: string;
  role: string;
  role_name: string;
  permissions: string[];
};

export function token(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as Record<string, string>),
  };
  const t = token();
  if (t) headers.Authorization = `Bearer ${t}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...opts, headers, signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new Error("后端超时，请确认 API 已在 8000 端口运行");
    }
    throw new Error("连不上后端 http://localhost:8000，请先启动 API");
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    localStorage.removeItem("token");
    if (typeof window !== "undefined") window.location.href = "/login";
    throw new Error("未登录");
  }
  if (!res.ok) {
    const detail = (data as { detail?: string | { message?: string } }).detail;
    const msg = typeof detail === "string" ? detail : detail?.message;
    throw new Error(msg || "请求失败");
  }
  return data as T;
}

export async function apiUpload<T = any>(path: string, form: FormData): Promise<T> {
  const headers: Record<string, string> = {};
  const t = token();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`${API}${path}`, { method: "POST", headers, body: form });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    localStorage.removeItem("token");
    if (typeof window !== "undefined") window.location.href = "/login";
    throw new Error("未登录");
  }
  if (!res.ok) {
    const detail = (data as { detail?: string | { message?: string } }).detail;
    const msg = typeof detail === "string" ? detail : detail?.message;
    throw new Error(msg || "请求失败");
  }
  return data as T;
}

export async function apiHtml(path: string): Promise<string> {
  const headers: Record<string, string> = {};
  const t = token();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`${API}${path}`, { headers });
  if (res.status === 401) {
    localStorage.removeItem("token");
    if (typeof window !== "undefined") window.location.href = "/login";
    throw new Error("未登录");
  }
  if (!res.ok) throw new Error("导出失败");
  return res.text();
}
