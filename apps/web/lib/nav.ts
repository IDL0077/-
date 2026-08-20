import type { Me } from "@/lib/api";

export type NavLink = {
  href: string;
  label: string;
  ready: boolean;
  perm?: string;
  hideFor?: string[];
  stubTitle?: string;
  stubBody?: string;
};

export type NavGroup = {
  title: string | null;
  items: NavLink[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    title: null,
    items: [{ href: "/", label: "工作台", ready: true }],
  },
  {
    title: "数据分析",
    items: [
      { href: "/sales", label: "销售分析", ready: true, perm: "orders.read" },
      { href: "/products", label: "商品分析", ready: true, perm: "products.read" },
      {
        href: "/traffic",
        label: "流量分析",
        ready: false,
        stubTitle: "流量分析",
        stubBody: "店铺没有独立流量表。下一轮会用广告点击近似访问，并补渠道来源。",
      },
      { href: "/ads", label: "广告分析", ready: true, perm: "ads.read_summary" },
      { href: "/users", label: "用户分析", ready: true, perm: "customers.read", hideFor: ["ads_specialist"] },
      {
        href: "/competitors",
        label: "竞品分析",
        ready: false,
        stubTitle: "竞品分析",
        stubBody: "库里已有模拟竞品价，下一轮会做成对比表和卖点差异。",
      },
    ],
  },
  {
    title: "智能工具",
    items: [
      { href: "/assistant", label: "运营助手", ready: true, perm: "agent.chat" },
      {
        href: "/strategy",
        label: "AI 策略建议",
        ready: false,
        stubTitle: "AI 策略建议",
        stubBody: "会汇总商品、库存、广告后给出一周策略。现在请先用右侧助手追问。",
      },
      { href: "/trace", label: "Agent Trace", ready: true, perm: "traces.read" },
      {
        href: "/reports",
        label: "报表中心",
        ready: false,
        stubTitle: "报表中心",
        stubBody: "计划支持经营周报导出。当前请看工作台卡片和趋势图。",
      },
    ],
  },
  {
    title: "执行管理",
    items: [
      { href: "/tasks", label: "任务管理", ready: true, perm: "tasks.read" },
      { href: "/approvals", label: "审批中心", ready: true, perm: "approvals.submit" },
      {
        href: "/logs",
        label: "操作日志",
        ready: false,
        stubTitle: "操作日志",
        stubBody: "审批执行已写入 audit_logs。下一轮会做成可筛选流水。",
      },
    ],
  },
  {
    title: "系统管理",
    items: [
      {
        href: "/settings",
        label: "权限与系统",
        ready: false,
        hideFor: ["operator", "ads_specialist", "product_manager"],
        stubTitle: "权限与系统",
        stubBody: "五角色 RBAC 已在登录时生效。后台配置页下一轮再做。",
      },
    ],
  },
];

export function canSee(item: NavLink, me: Me): boolean {
  if (item.hideFor?.includes(me.role)) return false;
  if (item.ready && item.perm) {
    const perms = new Set(me.permissions);
    if (item.perm === "approvals.submit") {
      return perms.has("approvals.submit") || perms.has("approvals.decide");
    }
    return perms.has(item.perm);
  }
  return true;
}

export const GREETING: Record<string, string> = {
  operator: "今天先看异常，再决定建哪些任务。",
  product_manager: "优先看毛利和库存，差评主题不要放过。",
  ads_specialist: "盯 ROAS，低效计划先提报再改预算。",
  ops_manager: "全局异常和待审批是你的主战场。",
  executive: "只看汇总结论，细节交给团队执行。",
};
