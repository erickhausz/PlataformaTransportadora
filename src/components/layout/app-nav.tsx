"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { UserRole } from "@/generated/prisma/enums";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { NAV } from "./nav-items";
import { isNavVisible } from "@/lib/features";

/**
 * Menu lateral em 3 grupos (Operação, Financeiro, Frota & Cadastros).
 * Recolhido mostra só os ícones, com o nome no title e o contador como ponto.
 */
export function AppNav({
  role,
  onNavigate,
  badges = {},
  collapsed = false,
}: {
  role: UserRole;
  onNavigate?: () => void;
  badges?: Partial<Record<string, number>>;
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const t = useTranslations("nav");

  return (
    <nav className="grid gap-5">
      {NAV.map((group) => {
        const items = group.items.filter((i) => can(role, i.permission) && isNavVisible(i.key));
        if (items.length === 0) return null;
        return (
          <div key={group.key} className="grid gap-0.5">
            {collapsed ? (
              <span className="mx-auto mb-1 h-px w-6 bg-border" aria-hidden />
            ) : (
              <p className="kpi-label px-3 pb-1.5 text-[11px]">{t(group.label)}</p>
            )}
            {items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const count = badges[item.key] ?? 0;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={onNavigate}
                  title={collapsed ? t(item.key) : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                    collapsed && "justify-center px-0",
                    active ? "bg-muted text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  )}
                >
                  {/* Barra de destaque do item ativo */}
                  {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" aria-hidden />}
                  <item.icon className={cn("size-4 shrink-0", active && "text-primary")} />
                  {!collapsed && <span className="truncate">{t(item.key)}</span>}
                  {count > 0 &&
                    (collapsed ? (
                      <span className="absolute top-1.5 right-2.5 size-2 rounded-full bg-status-critical ring-2 ring-sidebar" aria-label={String(count)} />
                    ) : (
                      <span className="ml-auto min-w-5 rounded-full bg-status-critical px-1.5 text-center text-[11px] leading-5 font-semibold text-white tabular-nums">
                        {count > 99 ? "99+" : count}
                      </span>
                    ))}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
