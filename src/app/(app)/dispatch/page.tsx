import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getDispatchBoard } from "@/server/queries/dispatch";
import { PageHeader } from "@/components/shared/page-header";
import { DispatchBoard } from "@/components/dispatch/dispatch-board";
import { ComplianceBanner } from "@/components/compliance/compliance-banner";

export const metadata = { title: "Dispatch Board" };
// Quadro operacional: sempre os dados do momento
export const dynamic = "force-dynamic";

export default async function DispatchPage() {
  const user = await requirePermission("routes:read");
  const [t, board] = await Promise.all([getTranslations("dispatch"), getDispatchBoard(user.companyId)]);
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <ComplianceBanner items={board.alerts} canWrite={can(user.role, "fleet:write")} />
      <DispatchBoard cards={board.cards} canWrite={can(user.role, "routes:write")} canBill={can(user.role, "finance:write")} canFleet={can(user.role, "fleet:write")} />
    </>
  );
}
