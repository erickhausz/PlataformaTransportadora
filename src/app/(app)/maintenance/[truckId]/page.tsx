import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Pencil } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMaintenanceView } from "@/server/queries/maintenance";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { TruckMaintenance } from "@/components/maintenance/maintenance-views";

export default async function TruckMaintenancePage({ params }: PageProps<"/maintenance/[truckId]">) {
  const user = await requirePermission("fleet:read");
  const { truckId } = await params;
  const [t, view] = await Promise.all([getTranslations("maintenance"), getMaintenanceView(user.companyId, truckId)]);
  const truck = view.trucks[0];
  if (!truck) notFound();
  const canWrite = can(user.role, "fleet:write");

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
        <Link href="/maintenance">
          <ArrowLeft /> {t("title")}
        </Link>
      </Button>
      <PageHeader
        title={`${t("unit")} ${truck.unitNumber}`}
        description={truck.label}
        actions={
          canWrite && (
            <Button variant="outline" asChild>
              <Link href={`/fleet/trucks/${truck.id}`}>
                <Pencil /> {t("editTruck")}
              </Link>
            </Button>
          )
        }
      />
      <TruckMaintenance truck={truck} records={view.records} canWrite={canWrite} windowDays={view.windowDays} />
    </>
  );
}
