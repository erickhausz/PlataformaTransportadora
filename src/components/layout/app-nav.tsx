"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { UserRole } from "@/generated/prisma/enums";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { NAV } from "./nav-items";

export function AppNav({ role, onNavigate, badges = {} }: { role: UserRole; onNavigate?: () => void; badges?: Partial<Record<string, number>> }) {
  const pathname = usePathname();
  const t = useTranslations("nav");

  return (
    <nav className="grid gap-4">
      {NAV.map((group) => {
        const items = group.items.filter((i) => can(role, i.permission));
        if (items.length === 0) return null;
        return (
          <div key={group.key} className="grid gap-0.5">
            {group.label && (
              <p className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t(group.label)}
              </p>
            )}
            {items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <item.icon className="size-4 shrink-0" />
                  {t(item.key)}
                  {!!badges[item.key] && (
                    <span className="ml-auto min-w-5 rounded-full bg-status-critical px-1.5 text-center text-[11px] leading-5 font-semibold text-white tabular-nums">
                      {badges[item.key]! > 99 ? "99+" : badges[item.key]}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
