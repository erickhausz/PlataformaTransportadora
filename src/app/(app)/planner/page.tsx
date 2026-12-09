import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getWeekPlan, listLanes, weekStartOf } from "@/server/queries/customers";
import { listDrivers, listTrucks } from "@/server/queries/fleet";
import { PageHeader } from "@/components/shared/page-header";
import { PlannerBoard } from "@/components/customers/planner-board";

export const metadata = { title: "Weekly planner" };

export default async function PlannerPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const user = await requirePermission("routes:read");
  const { week } = await searchParams;
  const ref = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(`${week}T12:00:00Z`) : new Date();
  const weekStart = weekStartOf(ref);
  const [t, plan, lanes, trucks, drivers] = await Promise.all([
    getTranslations("planner"),
    getWeekPlan(user.companyId, weekStart),
    listLanes(user.companyId, { activeOnly: true }),
    listTrucks(user.companyId, { activeOnly: true }),
    listDrivers(user.companyId, { activeOnly: true }),
  ]);

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <PlannerBoard
        weekStart={weekStart.toISOString().slice(0, 10)}
        loads={plan.loads}
        trucks={plan.trucks}
        lanes={lanes}
        truckOpts={trucks.map((x) => ({ id: x.id, label: x.unitNumber }))}
        driverOpts={drivers.map((x) => ({ id: x.id, label: x.name }))}
        canWrite={can(user.role, "routes:write")}
      />
    </>
  );
}
