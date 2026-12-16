import {
  BarChart3,
  Calculator,
  Container,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Handshake,
  LineChart,
  FileSpreadsheet,
  LayoutDashboard,
  KanbanSquare,
  Receipt,
  Settings,
  Truck,
  Users,
  UserCog,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions";

export type NavKey =
  | "dashboard"
  | "analyzer"
  | "dispatch"
  | "routes"
  | "customers"
  | "planner"
  | "reconciliation"
  | "trucks"
  | "trailers"
  | "drivers"
  | "maintenance"
  | "transactions"
  | "cards"
  | "settlements"
  | "incomeStatement"
  | "reports"
  | "settings"
  | "users";

export interface NavItem {
  key: NavKey;
  href: string;
  icon: LucideIcon;
  permission: Permission;
}

export interface NavGroup {
  key: "operations" | "finance" | "fleet";
  label: "operations" | "finance" | "fleetAndSetup";
  items: NavItem[];
}

/**
 * Menu agrupado pelo fluxo operacional: despacho → financeiro → frota e cadastros.
 * As rotas são as mesmas de sempre; só a ordem e o agrupamento mudaram.
 */
export const NAV: NavGroup[] = [
  {
    key: "operations",
    label: "operations",
    items: [
      { key: "dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "finance:read" },
      { key: "dispatch", href: "/dispatch", icon: KanbanSquare, permission: "routes:read" },
      { key: "analyzer", href: "/analyzer", icon: Calculator, permission: "routes:read" },
      { key: "routes", href: "/routes", icon: BarChart3, permission: "routes:read" },
      { key: "planner", href: "/planner", icon: CalendarDays, permission: "routes:read" },
      { key: "customers", href: "/customers", icon: Handshake, permission: "routes:read" },
    ],
  },
  {
    key: "finance",
    label: "finance",
    items: [
      { key: "reconciliation", href: "/reconciliation", icon: ClipboardCheck, permission: "fleet:read" },
      { key: "transactions", href: "/finance/transactions", icon: Receipt, permission: "finance:read" },
      { key: "incomeStatement", href: "/finance/income-statement", icon: FileSpreadsheet, permission: "finance:read" },
      { key: "settlements", href: "/finance/settlements", icon: Wallet, permission: "finance:read" },
      { key: "cards", href: "/finance/cards", icon: CreditCard, permission: "finance:read" },
      { key: "reports", href: "/reports", icon: LineChart, permission: "finance:read" },
    ],
  },
  {
    key: "fleet",
    label: "fleetAndSetup",
    items: [
      { key: "trucks", href: "/fleet/trucks", icon: Truck, permission: "fleet:read" },
      { key: "trailers", href: "/fleet/trailers", icon: Container, permission: "fleet:read" },
      { key: "drivers", href: "/fleet/drivers", icon: Users, permission: "fleet:read" },
      { key: "maintenance", href: "/maintenance", icon: Wrench, permission: "fleet:read" },
      // /settings/users antes de /settings: o breadcrumb casa pelo prefixo mais específico
      { key: "users", href: "/settings/users", icon: UserCog, permission: "users:manage" },
      { key: "settings", href: "/settings", icon: Settings, permission: "settings:write" },
    ],
  },
];

/** Item do menu da página atual (inclui telas de detalhe, ex.: /routes/123). */
export function findNav(pathname: string) {
  for (const group of NAV) {
    const item = group.items.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
    if (item) return { group, item, isDetail: pathname !== item.href };
  }
  return null;
}
