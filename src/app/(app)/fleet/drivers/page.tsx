import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus, UserRound, Users } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listDrivers } from "@/server/queries/fleet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { MaybeLink } from "@/components/shared/maybe-link";
import { payLabel } from "@/components/fleet/driver-pay";

export const metadata = { title: "Drivers" };

export default async function DriversPage() {
  const user = await requirePermission("fleet:read");
  const [t, tc, te, drivers] = await Promise.all([
    getTranslations("drivers"),
    getTranslations("common"),
    getTranslations("enums"),
    listDrivers(user.companyId),
  ]);
  const canEdit = can(user.role, "fleet:write");
  const newButton = canEdit && (
    <Button asChild size="lg">
      <Link href="/fleet/drivers/new">
        <Plus /> {t("new")}
      </Link>
    </Button>
  );
  const units = { perMile: tc("perMile"), perDay: tc("perDay") };

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} actions={newButton} />
      {drivers.length === 0 ? (
        <EmptyState icon={Users} message={t("empty")} action={newButton} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {drivers.map((d) => (
            <MaybeLink key={d.id} href={canEdit ? `/fleet/drivers/${d.id}` : null} className="group">
              <Card className={`h-full transition-colors group-hover:border-primary/50 ${d.active ? "" : "opacity-60"}`}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <UserRound className="size-4 text-muted-foreground" />
                      <span className="truncate">{d.name}</span>
                    </CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">{te(`driverType.${d.type}`)}</p>
                  </div>
                  {!d.active && <Badge variant="outline">{te("assetStatus.INACTIVE")}</Badge>}
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">{te(`payModel.${d.payModel}`)}</dt>
                      <dd className="font-medium tabular-nums">{payLabel(d, units)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("defaultTruck")}</dt>
                      <dd className="font-medium">{d.defaultTruckUnit ?? "—"}</dd>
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
