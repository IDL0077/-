"use client";

import { createContext, createElement, useContext, type ReactNode } from "react";
import type { Me } from "@/lib/api";

export type RoleChrome = {
  workspace: string;
  blurb: string;
  asideBg: string;
  aside: string;
  banner: string;
  navActive: string;
  bubble: string;
  button: string;
  nav: { href: string; label: string }[];
  assistantTitle: string;
  assistantHint: string;
  placeholder: string;
};

export const ROLE_CHROME: Record<string, RoleChrome> = {
  operator: {
    workspace: "运营工作台",
    blurb: "盯异常 · 建任务",
    asideBg: "#134e4a",
    aside: "bg-teal-800",
    banner: "bg-teal-700",
    navActive: "bg-teal-600 text-white",
    bubble: "bg-teal-600",
    button: "bg-teal-600 hover:bg-teal-700",
    nav: [
      { href: "/", label: "今日运营" },
      { href: "/assistant", label: "问原因" },
      { href: "/tasks", label: "我的任务" },
    ],
    assistantTitle: "运营助手",
    assistantHint: "适合问 GMV、缺货、活动规则。改预算请交给投手和主管。",
    placeholder: "例如：为什么今天 GMV 比 7 日均下降？",
  },
  product_manager: {
    workspace: "商品经营",
    blurb: "毛利 · 库存 · 评价",
    asideBg: "#312e81",
    aside: "bg-indigo-800",
    banner: "bg-indigo-700",
    navActive: "bg-indigo-600 text-white",
    bubble: "bg-indigo-600",
    button: "bg-indigo-600 hover:bg-indigo-700",
    nav: [
      { href: "/", label: "商品看板" },
      { href: "/assistant", label: "商品分析" },
      { href: "/tasks", label: "优化任务" },
    ],
    assistantTitle: "商品分析助手",
    assistantHint: "看利润、库存可售天数和差评主题。广告仅显示汇总。",
    placeholder: "例如：最近 30 天利润最差的 10 个商品原因是什么？",
  },
  ads_specialist: {
    workspace: "广告投放",
    blurb: "消耗 · ROAS · 提报",
    asideBg: "#92400e",
    aside: "bg-amber-800",
    banner: "bg-amber-700",
    navActive: "bg-amber-600 text-white",
    bubble: "bg-amber-600",
    button: "bg-amber-600 hover:bg-amber-700",
    nav: [
      { href: "/", label: "投放看板" },
      { href: "/assistant", label: "投放助手" },
      { href: "/approvals", label: "我的方案" },
      { href: "/tasks", label: "任务" },
    ],
    assistantTitle: "投放助手",
    assistantHint: "分析计划效率并提交预算方案，不会直接改库。",
    placeholder: "例如：哪些计划 ROAS 低于 2，建议怎么调预算？",
  },
  ops_manager: {
    workspace: "运营管理",
    blurb: "全局 · 审批 · 派活",
    asideBg: "#5b21b6",
    aside: "bg-violet-800",
    banner: "bg-violet-800",
    navActive: "bg-violet-600 text-white",
    bubble: "bg-violet-600",
    button: "bg-violet-600 hover:bg-violet-700",
    nav: [
      { href: "/", label: "管理看板" },
      { href: "/assistant", label: "助手" },
      { href: "/approvals", label: "待审批" },
      { href: "/tasks", label: "团队任务" },
      { href: "/trace", label: "Trace" },
    ],
    assistantTitle: "主管助手",
    assistantHint: "看全店异常、待审批事项；批准后才会执行预算变更。",
    placeholder: "例如：今天全店异常有哪些，该先处理什么？",
  },
  executive: {
    workspace: "经营概览",
    blurb: "只读 · 不执行",
    asideBg: "#1e293b",
    aside: "bg-slate-800",
    banner: "bg-slate-800",
    navActive: "bg-slate-600 text-white",
    bubble: "bg-slate-700",
    button: "bg-slate-800 hover:bg-slate-700",
    nav: [
      { href: "/", label: "经营概览" },
      { href: "/assistant", label: "问经营" },
    ],
    assistantTitle: "经营问询",
    assistantHint: "只给汇总结论，不展示订单行或用户明细。",
    placeholder: "例如：这个月利润为什么下降？",
  },
};

const MeContext = createContext<Me | null>(null);

export function MeProvider({ me, children }: { me: Me; children: ReactNode }) {
  return createElement(MeContext.Provider, { value: me }, children);
}

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe 必须在登录工作台内使用");
  return me;
}

export function useChrome(): RoleChrome {
  const me = useMe();
  return ROLE_CHROME[me.role] || ROLE_CHROME.operator;
}
