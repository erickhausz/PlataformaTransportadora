"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ClipboardCheck, FolderLock, Receipt, Route } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/driver", key: "route", icon: Route },
  { href: "/driver/expenses", key: "expenses", icon: Receipt },
  { href: "/driver/inspection", key: "inspection", icon: ClipboardCheck },
  { href: "/driver/documents", key: "documents", icon: FolderLock },
] as const;

/** Navegação inferior: alvos grandes ao alcance do polegar, com a área segura do iPhone. */
export function DriverBottomNav() {
  const pathname = usePathname();
  const t = useTranslations("driverApp.tabs");
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {TABS.map((tab) => {
          const active = tab.href === "/driver" ? pathname === "/driver" : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-primary" : "text-muted-foreground")}
              >
                <tab.icon className={cn("size-6", active && "stroke-[2.4]")} />
                {t(tab.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
