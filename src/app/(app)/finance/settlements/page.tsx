import { getLocale, getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { PageHeader } from "@/components/shared/page-header";
import { SettlementBuilder } from "@/components/settlements/settlement-builder";
import { SettlementHistory } from "@/components/settlements/settlement-history";

export const metadata = { title: "Driver Settlements" };

export default async function SettlementsPage() {
  const user = await requirePermission("finance:read");
  const [t, locale, drivers, history] = await Promise.all([
    getTranslations("settlements"),
    getLocale(),
    db.driver.findMany({ where: { companyId: user.companyId }, orderBy: [{ active: "desc" }, { firstName: "asc" }], select: { id: true, firstName: true, lastName: true, type: true, active: true } }),
    db.driverSettlement.findMany({
      where: { companyId: user.companyId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { driver: { select: { firstName: true, lastName: true } } },
    }),
  ]);

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="grid gap-4">
        {can(user.role, "finance:write") && (
          <SettlementBuilder drivers={drivers.map((d) => ({ id: d.id, name: `${d.firstName} ${d.lastName}`, type: d.type, active: d.active }))} />
        )}
        <SettlementHistory
          locale={locale}
          rows={history.map((s) => ({
            id: s.id,
            number: s.number,
            driver: `${s.driver.firstName} ${s.driver.lastName}`,
            periodStart: s.periodStart.toISOString(),
            periodEnd: s.periodEnd.toISOString(),
            paidAt: s.paidAt.toISOString(),
            earnings: num(s.earnings),
            reimbursements: num(s.reimbursements),
            deductions: num(s.deductions),
            netPay: num(s.netPay),
          }))}
        />
      </div>
    </>
  );
}
