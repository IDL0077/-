"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, Me } from "@/lib/api";
import { MeProvider } from "@/lib/role";
import { RefreshProvider, useRefresh } from "@/lib/refresh";
import { RightRail } from "@/components/RightRail";
import { Sidebar } from "@/components/Sidebar";
import { Topbar } from "@/components/Topbar";

function Shell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [date, setDate] = useState<string>();
  const [bootError, setBootError] = useState("");
  const router = useRouter();
  const { tick, bump } = useRefresh();
  const pathname = usePathname();
  const hideRail = pathname === "/assistant";
  const [copilotOpen, setCopilotOpen] = useState(false);

  const load = useCallback(() => {
    setBootError("");
    api<Me>("/api/auth/me")
      .then((u) => {
        setMe(u);
        return api<{ business_date: string }>("/api/dashboard/rail")
          .then((r) => setDate(r.business_date))
          .catch(() => undefined);
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : "加载失败";
        if (msg === "未登录") {
          router.replace("/login");
          return;
        }
        setBootError(msg);
      });
  }, [router]);

  useEffect(() => {
    load();
  }, [load, tick]);

  useEffect(() => {
    const go = () => document.getElementById("main-scroll")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    go();
    const frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  useEffect(() => {
    if (!copilotOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCopilotOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copilotOpen]);

  if (!me) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        {bootError ? (
          <div className="space-y-3">
            <p className="text-red-600">{bootError}</p>
            <button type="button" className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white" onClick={load}>
              重试
            </button>
            <button type="button" className="ml-2 text-sm text-blue-700" onClick={() => router.replace("/login")}>
              去登录
            </button>
          </div>
        ) : (
          <div className="text-slate-400">加载工作台…</div>
        )}
      </div>
    );
  }

  return (
    <MeProvider me={me}>
      <div className="flex h-screen flex-col bg-[#f3f5f9]">
        <Topbar
          me={me}
          businessDate={date}
          onRefresh={bump}
          copilotOpen={copilotOpen}
          onToggleCopilot={() => setCopilotOpen((v) => !v)}
          showCopilot={!hideRail}
        />
        <div className="flex min-h-0 flex-1">
          <Sidebar me={me} />
          <main
            id="main-scroll"
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto"
            style={{ overflowAnchor: "none" }}
          >
            {children}
          </main>
          {hideRail ? null : (
            <div
              className="copilot-drawer flex min-h-0 shrink-0 flex-col border-l border-slate-200 bg-white"
              data-open={copilotOpen ? "true" : "false"}
              aria-hidden={!copilotOpen}
            >
              <div className="copilot-drawer-inner flex h-full min-h-0 flex-col" inert={copilotOpen ? undefined : true}>
                <RightRail refreshKey={tick} onClose={() => setCopilotOpen(false)} />
              </div>
            </div>
          )}
        </div>
      </div>
    </MeProvider>
  );
}

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <RefreshProvider>
      <Shell>{children}</Shell>
    </RefreshProvider>
  );
}
