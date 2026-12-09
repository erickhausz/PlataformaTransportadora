import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Truck } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listDrivers, listTrailers, listTrucks } from "@/server/queries/fleet";
import { getCompanyParams, getLatestDiesel } from "@/server/queries/analyzer";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { RouteAnalyzer } from "@/components/analyzer/route-analyzer";

export const metadata = { title: "Route Analyzer" };

export default async function AnalyzerPage() {
  const user = await requirePermission("routes:read");
  const [t, trucks, trailers, drivers, company, diesel] = await Promise.all([
    getTranslations("analyzer"),
    listTrucks(user.companyId, { activeOnly: true }),
    listTrailers(user.companyId, { activeOnly: true }),
    listDrivers(user.companyId, { activeOnly: true }),
    getCompanyParams(user.companyId),
    getLatestDiesel(user.companyId),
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
          trucks={trucks}
          trailers={trailers}
          drivers={drivers}
          company={company}
          diesel={diesel}
          canSave={can(user.role, "routes:write")}
        />
      )}
    </>
  );
}
