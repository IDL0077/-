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
  const router = useRouter();
  const { tick, bump } = useRefresh();
  const pathname = usePathname();
  const hideRail = pathname === "/assistant";

  const load = useCallback(() => {
    api<Me>("/api/auth/me")
      .then((u) => {
        setMe(u);
        return api<{ business_date: string }>("/api/dashboard/rail")
          .then((r) => setDate(r.business_date))
          .catch(() => undefined);
      })
      .catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => {
    load();
  }, [load, tick]);

  if (!me) {
    return <div className="grid min-h-screen place-items-center text-slate-400">加载工作台…</div>;
  }

  return (
    <MeProvider me={me}>
      <div className="flex h-screen flex-col bg-[#f3f5f9]">
        <Topbar me={me} businessDate={date} onRefresh={bump} />
        <div className="flex min-h-0 flex-1">
          <Sidebar me={me} />
          <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">{children}</main>
          {hideRail ? null : <RightRail refreshKey={tick} />}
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
