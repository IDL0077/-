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
    title: "经营作业",
    items: [
      { href: "/crm", label: "客户开发", ready: true, perm: "customers.read", hideFor: ["ads_specialist", "executive"] },
      { href: "/catalog", label: "产品库", ready: true, perm: "products.read", hideFor: ["executive"] },
      { href: "/orders-admin", label: "订单管理", ready: true, perm: "orders.read", hideFor: ["executive"] },
      { href: "/quotes", label: "智能报价", ready: true, perm: "products.read", hideFor: ["executive"] },
      { href: "/reviews", label: "评价管理", ready: true, perm: "reviews.read" },
      { href: "/sops", label: "SOP", ready: true, perm: "knowledge.read" },
      { href: "/knowledge", label: "知识库", ready: true, perm: "knowledge.read" },
    ],
  },
  {
    title: "数据分析",
    items: [
      { href: "/sales", label: "销售分析", ready: true, perm: "orders.read" },
      { href: "/products", label: "商品分析", ready: true, perm: "products.read" },
      { href: "/traffic", label: "流量分析", ready: true, perm: "ads.read_summary" },
      { href: "/ads", label: "广告分析", ready: true, perm: "ads.read_summary" },
      { href: "/users", label: "用户分析", ready: true, perm: "customers.read", hideFor: ["ads_specialist"] },
      { href: "/competitors", label: "竞品分析", ready: true, perm: "products.read" },
    ],
  },
  {
    title: "智能工具",
    items: [
      { href: "/assistant", label: "运营助手", ready: true, perm: "agent.chat" },
      { href: "/agents", label: "子智能体", ready: true, perm: "agent.chat" },
      { href: "/strategy", label: "AI 策略建议", ready: true, perm: "dashboard.view" },
      { href: "/trace", label: "Agent Trace", ready: true, perm: "traces.read" },
      { href: "/reports", label: "报表中心", ready: true, perm: "dashboard.view" },
    ],
  },
  {
    title: "执行管理",
    items: [
      { href: "/tasks", label: "任务管理", ready: true, perm: "tasks.read" },
      { href: "/approvals", label: "审批中心", ready: true, perm: "approvals.submit" },
      { href: "/alerts", label: "预警规则", ready: true, perm: "dashboard.view" },
      { href: "/logs", label: "操作日志", ready: true, perm: "traces.read" },
    ],
  },
  {
    title: "系统管理",
    items: [
      {
        href: "/integrations",
        label: "平台连接",
        ready: true,
        hideFor: ["operator", "ads_specialist", "product_manager"],
      },
      {
        href: "/settings",
        label: "权限与系统",
        ready: true,
        hideFor: ["operator", "ads_specialist", "product_manager"],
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
