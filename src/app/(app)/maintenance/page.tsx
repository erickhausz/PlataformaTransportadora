import { getTranslations } from "next-intl/server";
import { Wrench } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMaintenanceView } from "@/server/queries/maintenance";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { MaintenanceOverview } from "@/components/maintenance/maintenance-views";

export const metadata = { title: "Maintenance" };

export default async function MaintenancePage() {
  const user = await requirePermission("fleet:read");
  const [t, view] = await Promise.all([getTranslations("maintenance"), getMaintenanceView(user.companyId)]);

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {view.trucks.length === 0 ? (
        <EmptyState icon={Wrench} message={t("noTrucks")} />
      ) : (
        <MaintenanceOverview
          trucks={view.trucks}
          alerts={view.alerts}
          records={view.records}
          canWrite={can(user.role, "fleet:write")}
          windowDays={view.windowDays}
        />
      )}
    </>
  );
}
