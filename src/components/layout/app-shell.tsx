"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { BrandLogo } from "./brand-logo";
import { useTranslations } from "next-intl";
import { ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { UserRole } from "@/generated/prisma/enums";
import { logoutAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AppNav } from "./app-nav";
import { findNav } from "./nav-items";
import { DieselSyncButton } from "@/components/shared/diesel-sync-button";
import { LocaleToggle } from "./locale-toggle";
import { ThemeToggle } from "./theme-toggle";

interface ShellUser {
  name: string;
  email: string;
  role: UserRole;
  companyName: string;
}

function Brand({ companyName, compact = false }: { companyName: string; compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <BrandLogo className={compact ? "h-7" : "h-9"} priority />
      <span className="sr-only">{companyName}</span>
    </Link>
  );
}

/** Onde o usuário está: grupo do menu › tela (› detalhe). */
function Breadcrumbs() {
  const pathname = usePathname();
  const t = useTranslations();
  const hit = findNav(pathname);
  if (!hit) return null;
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
      <span className="text-muted-foreground">{t(`nav.${hit.group.label}`)}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
      {hit.isDetail ? (
        <>
          <Link href={hit.item.href} className="truncate text-muted-foreground hover:text-foreground">
            {t(`nav.${hit.item.key}`)}
          </Link>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
          <span className="truncate font-medium">{t("header.details")}</span>
        </>
      ) : (
        <span className="truncate font-medium">{t(`nav.${hit.item.key}`)}</span>
      )}
    </nav>
  );
}

const COLLAPSE_KEY = "fp-sidebar-collapsed";

export function AppShell({ user, children, badges }: { user: ShellUser; children: React.ReactNode; badges?: Partial<Record<string, number>> }) {
  const [open, setOpen] = useState(false);
  // Preferência de sidebar recolhida, lembrada no navegador
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê a preferência salva só depois da hidratação
    setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      return !c;
    });
  const t = useTranslations();
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex min-h-svh">
      {/* Sidebar fixa no desktop */}
      <aside
        className={`no-print sticky top-0 hidden h-svh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 lg:flex ${collapsed ? "w-16" : "w-60"}`}
      >
        <div className={`flex h-14 items-center border-b ${collapsed ? "justify-center px-2" : "px-4"}`}>
          <Brand companyName={user.companyName} compact={collapsed} />
        </div>
        <div className={`flex-1 overflow-y-auto py-4 ${collapsed ? "px-2" : "px-3"}`}>
          <AppNav role={user.role} badges={badges} collapsed={collapsed} />
        </div>
        <div className={`border-t p-2 ${collapsed ? "flex justify-center" : ""}`}>
          <Button variant="ghost" size={collapsed ? "icon" : "sm"} className={collapsed ? "" : "w-full justify-start text-muted-foreground"} onClick={toggleCollapsed} aria-label={t(collapsed ? "header.expand" : "header.collapse")}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!collapsed && t("header.collapse")}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur-md sm:px-6">
          {/* Menu em gaveta no celular */}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("header.menu")}>
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-4">
              <SheetHeader className="p-0 pb-4">
                <SheetTitle asChild>
                  <div>
                    <Brand companyName={user.companyName} />
                  </div>
                </SheetTitle>
              </SheetHeader>
              <AppNav role={user.role} onNavigate={() => setOpen(false)} badges={badges} />
            </SheetContent>
          </Sheet>
          <div className="lg:hidden">
            <Brand companyName={user.companyName} compact />
          </div>
          <Breadcrumbs />

          <div className="ml-auto flex items-center gap-1">
            <div className="hidden sm:block">
              <DieselSyncButton variant="ghost" />
            </div>
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
            <LocaleToggle />
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full" aria-label={user.name}>
                  <Avatar className="size-8">
                    <AvatarFallback className="text-xs">{initials}</AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="grid">
                  <span className="truncate">{user.name}</span>
                  <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
                  <span className="text-xs font-normal text-muted-foreground">{t(`enums.role.${user.role}`)}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => logoutAction()}>
                  <LogOut /> {t("header.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="print-full mx-auto w-full max-w-[1400px] flex-1 p-3 pb-12 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
