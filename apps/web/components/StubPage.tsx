"use client";

import { usePathname } from "next/navigation";
import { NAV_GROUPS } from "@/lib/nav";
import { Placeholder } from "@/components/Placeholder";

export function StubPage() {
  const pathname = usePathname();
  const item = NAV_GROUPS.flatMap((g) => g.items).find((it) => it.href === pathname);
  return (
    <Placeholder
      title={item?.stubTitle || item?.label || "即将完善"}
      body={item?.stubBody || "这一页下一轮再做。当前请用工作台和右侧助手。"}
    />
  );
}
