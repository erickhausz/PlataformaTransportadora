import { after } from "next/server";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Truck } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listDrivers, listTrailers, listTrucks } from "@/server/queries/fleet";
import { listCustomers, listLanes } from "@/server/queries/customers";
import { getCompanyParams } from "@/server/queries/analyzer";
import { getDieselByRegion, syncDieselFromEia } from "@/server/eia-diesel";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { RouteAnalyzer } from "@/components/analyzer/route-analyzer";

export const metadata = { title: "Route Analyzer" };

export default async function AnalyzerPage({ searchParams }: { searchParams: Promise<{ lane?: string; date?: string; truck?: string }> }) {
  const user = await requirePermission("routes:read");
  const sp = await searchParams;
  // Atualiza o diesel na EIA depois de responder (cache de 6 h): a tela abre com o último
  // preço salvo e nunca espera a API do governo
  after(() => syncDieselFromEia(user.companyId).catch(() => null));
  const [t, trucks, trailers, drivers, company, diesel, customers, lanes] = await Promise.all([
    getTranslations("analyzer"),
    listTrucks(user.companyId, { activeOnly: true }),
    listTrailers(user.companyId, { activeOnly: true }),
    listDrivers(user.companyId, { activeOnly: true }),
    getCompanyParams(user.companyId),
    getDieselByRegion(user.companyId),
    listCustomers(user.companyId),
    listLanes(user.companyId, { activeOnly: true }),
  ]);

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {trucks.length === 0 ? (
        <EmptyState
          icon={Truck}
          message={t("needTruck")}
          action={
            can(user.role, "fleet:write") && (
              <Button asChild>
                <Link href="/fleet/trucks/new">{t("truck")}</Link>
              </Button>
            )
          }
        />
      ) : (
        <RouteAnalyzer
          key={`${sp.lane ?? ""}-${sp.date ?? ""}-${sp.truck ?? ""}`}
          trucks={trucks}
          trailers={trailers}
          drivers={drivers}
          company={company}
          dieselPrices={diesel}
          canSave={can(user.role, "routes:write")}
          customers={customers.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, factoringPct: c.defaultFactoringPct }))}
          lanes={lanes}
          initialLaneId={sp.lane ?? null}
          initialTruckId={sp.truck ?? null}
          initialDate={sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : null}
        />
      )}
    </>
  );
}
