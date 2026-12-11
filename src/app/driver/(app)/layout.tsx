import type { Viewport } from "next";
import { getTranslations } from "next-intl/server";
import { LogOut, Truck } from "lucide-react";
import { requireDriver } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { driverLogout } from "@/server/actions/driver";
import { BrandLogo } from "@/components/layout/brand-logo";
import { LocaleToggle } from "@/components/layout/locale-toggle";
import { Button } from "@/components/ui/button";
import { DriverBottomNav } from "@/components/driver/bottom-nav";
import { InstallBanner, ServiceWorkerRegister } from "@/components/driver/pwa";
import { VersionGuard } from "@/components/driver/version-guard";

export const metadata = { title: { default: "Driver", template: "%s · CSL Driver" }, appleWebApp: { capable: true, title: "CSL Driver", statusBarStyle: "black-translucent" } };
export const viewport: Viewport = { themeColor: "#16254b", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function DriverAppLayout({ children }: { children: React.ReactNode }) {
  const driver = await requireDriver();
  const [ctx, t] = await Promise.all([getDriverContext(driver), getTranslations("driverApp")]);

  return (
    <div className="driver-app min-h-svh bg-background pt-[env(safe-area-inset-top)]">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card/95 px-3 shadow-xs backdrop-blur">
        <BrandLogo className="h-8" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-semibold">
            {driver.firstName} {driver.lastName}
          </p>
          <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            <Truck className="size-3" /> {ctx.truck ? `${t("truck")} ${ctx.truck.unitNumber}` : t("noTruck")}
            {ctx.trailer && ` · ${t("trailer")} ${ctx.trailer.unitNumber}`}
          </p>
        </div>
        <LocaleToggle />
        <form action={driverLogout}>
          <Button type="submit" variant="ghost" size="icon" aria-label={t("logout")}>
            <LogOut />
          </Button>
        </form>
      </header>
      <InstallBanner />
      <main className="mx-auto max-w-lg px-3 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">{children}</main>
      <DriverBottomNav />
      <ServiceWorkerRegister />
      <VersionGuard />
    </div>
  );
}
