import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { getDriverSession } from "@/server/driver/session";
import { BrandLogo } from "@/components/layout/brand-logo";
import { LocaleToggle } from "@/components/layout/locale-toggle";
import { DriverLoginForm } from "@/components/driver/login-form";

export const metadata = { title: "Driver sign in" };

/**
 * Entrada do motorista:
 * - ?c={companyId}: link da empresa → escolhe o nome e digita o PIN;
 * - ?t={token}: link pessoal → já identificado, só digita o PIN.
 */
export default async function DriverLoginPage({ searchParams }: { searchParams: Promise<{ c?: string; t?: string }> }) {
  if (await getDriverSession()) redirect("/driver");
  const { c, t: token } = await searchParams;
  const t = await getTranslations("driverApp.login");

  const select = { id: true, firstName: true, lastName: true, pinHash: true, company: { select: { name: true } } } as const;
  let drivers: { id: string; name: string; hasPin: boolean }[] = [];
  let companyName: string | null = null;
  let preselected: string | null = null;

  if (token) {
    const d = await db.driver.findFirst({ where: { accessToken: token, active: true }, select });
    if (d) {
      drivers = [{ id: d.id, name: `${d.firstName} ${d.lastName}`, hasPin: !!d.pinHash }];
      companyName = d.company.name;
      preselected = d.id;
    }
  } else if (c) {
    const rows = await db.driver.findMany({ where: { companyId: c, active: true }, select, orderBy: { firstName: "asc" } });
    drivers = rows.map((d) => ({ id: d.id, name: `${d.firstName} ${d.lastName}`, hasPin: !!d.pinHash }));
    companyName = rows[0]?.company.name ?? null;
  }

  return (
    <div className="flex min-h-svh flex-col bg-muted/40">
      <header className="flex justify-end p-3">
        <LocaleToggle />
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center px-4 pb-10">
        <BrandLogo className="mb-3 h-20" priority />
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        {companyName && <p className="text-sm text-muted-foreground">{companyName}</p>}
        <div className="mt-6 w-full">
          {drivers.length === 0 ? (
            <p className="rounded-xl border bg-card p-4 text-center text-sm text-muted-foreground">{token ? t("invalidLink") : t("needLink")}</p>
          ) : (
            <DriverLoginForm drivers={drivers} preselected={preselected} />
          )}
        </div>
      </main>
    </div>
  );
}
