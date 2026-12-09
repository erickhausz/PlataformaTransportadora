import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Container, Plus, Snowflake } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listTrailers } from "@/server/queries/fleet";
import { formatUsd } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { AssetStatusBadge } from "@/components/shared/badges";
import { MaybeLink } from "@/components/shared/maybe-link";

export const metadata = { title: "Trailers" };

export default async function TrailersPage() {
  const user = await requirePermission("fleet:read");
  const [t, tc, tt, trailers] = await Promise.all([
    getTranslations("trailers"),
    getTranslations("common"),
    getTranslations("enums.trailerType"),
    listTrailers(user.companyId),
  ]);
  const canEdit = can(user.role, "fleet:write");
  const newButton = canEdit && (
    <Button asChild size="lg">
      <Link href="/fleet/trailers/new">
        <Plus /> {t("new")}
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} actions={newButton} />
      {trailers.length === 0 ? (
        <EmptyState icon={Container} message={t("empty")} action={newButton} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {trailers.map((trailer) => (
            <MaybeLink key={trailer.id} href={canEdit ? `/fleet/trailers/${trailer.id}` : null} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/50">
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      {trailer.type === "REEFER" ? (
                        <Snowflake className="size-4 text-muted-foreground" />
                      ) : (
                        <Container className="size-4 text-muted-foreground" />
                      )}
                      {trailer.unitNumber}
                    </CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {tt(trailer.type)}
                      {trailer.lengthFt ? ` · ${trailer.lengthFt} ft` : ""}
                    </p>
                  </div>
                  <AssetStatusBadge status={trailer.status} />
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("monthlyPayment")}</dt>
                      <dd className="font-medium tabular-nums">{formatUsd(trailer.monthlyPayment)}</dd>
                    </div>
                    {trailer.reeferGallonsPerHour !== null && (
                      <div>
                        <dt className="text-xs text-muted-foreground">{t("reeferGph")}</dt>
                        <dd className="font-medium tabular-nums">
                          {trailer.reeferGallonsPerHour} gal{tc("perHour")}
                        </dd>
                      </div>
                    )}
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
