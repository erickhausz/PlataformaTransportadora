"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ClipboardCheck, FolderLock, Receipt, Route } from "lucide-react";
import { cn } from "@/lib/utils";
import { FEATURES } from "@/lib/features";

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
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_0_0/0.04)] backdrop-blur">
      <ul className={cn("mx-auto grid max-w-lg px-1", FEATURES.loads ? "grid-cols-4" : "grid-cols-3")}>
        {TABS.filter((tab) => FEATURES.loads || tab.key !== "route").map((tab) => {
          const active = tab.href === "/driver" ? pathname === "/driver" || pathname === "/driver/pod" : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors", active ? "text-primary" : "text-muted-foreground")}
              >
                {/* Pílula atrás do ícone ativo, como nos apps nativos */}
                <span className={cn("flex h-8 w-14 items-center justify-center rounded-full transition-colors", active && "bg-primary/12")}>
                  <tab.icon className={cn("size-6", active && "stroke-[2.4]")} />
                </span>
                {t(tab.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
