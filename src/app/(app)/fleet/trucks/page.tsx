import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus, Truck } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listTrucks } from "@/server/queries/fleet";
import { formatMpg, formatRate, formatUsd } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { AssetStatusBadge } from "@/components/shared/badges";
import { MaybeLink } from "@/components/shared/maybe-link";

export const metadata = { title: "Trucks" };

export default async function TrucksPage() {
  const user = await requirePermission("fleet:read");
  const [t, tc, trucks] = await Promise.all([getTranslations("trucks"), getTranslations("common"), listTrucks(user.companyId)]);
  const canEdit = can(user.role, "fleet:write");

  const newButton = canEdit && (
    <Button asChild size="lg">
      <Link href="/fleet/trucks/new">
        <Plus /> {t("new")}
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} actions={newButton} />
      {trucks.length === 0 ? (
        <EmptyState icon={Truck} message={t("empty")} action={newButton} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {trucks.map((truck) => (
            <MaybeLink key={truck.id} href={canEdit ? `/fleet/trucks/${truck.id}` : null} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/50">
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <Truck className="size-4 text-muted-foreground" />
                      {t("unitNumber")} {truck.unitNumber}
                    </CardTitle>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {[truck.year, truck.make, truck.model].filter(Boolean).join(" ") || "—"}
                    </p>
                  </div>
                  <AssetStatusBadge status={truck.status} />
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">MPG</dt>
                      <dd className="font-medium tabular-nums">{formatMpg(truck.mpg)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("totalFixedMonthly")}</dt>
                      <dd className="font-medium tabular-nums">{formatUsd(truck.fixedMonthly)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("maintenanceReserve")}</dt>
                      <dd className="font-medium tabular-nums">
                        {formatRate(truck.maintenanceReservePerMile)}
                        {tc("perMile")}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </MaybeLink>
          ))}
        </div>
      )}
    </>
  );
}
