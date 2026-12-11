import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { PageHeader } from "@/components/shared/page-header";
import { CompanyForm } from "@/components/settings/company-form";
import { DieselPrices } from "@/components/settings/diesel-prices";
import { getLastEiaSync, syncDieselFromEia } from "@/server/eia-diesel";
import { RecurringExpenses } from "@/components/settings/recurring-expenses";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requirePermission("settings:write");
  // Atualiza o diesel na EIA depois de responder (cache de 6 h): a tela abre com o último
  // preço salvo e nunca espera a API do governo
  after(() => syncDieselFromEia(user.companyId).catch(() => null));
  const [t, company, diesel, recurring, trucks, lastSync] = await Promise.all([
    getTranslations("settings"),
    db.company.findUniqueOrThrow({ where: { id: user.companyId } }),
    db.dieselPrice.findMany({ where: { companyId: user.companyId }, orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }], take: 20 }),
    db.recurringExpense.findMany({
      where: { companyId: user.companyId },
      include: { truck: { select: { unitNumber: true } } },
      orderBy: [{ active: "desc" }, { truckId: "asc" }, { category: "asc" }],
    }),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
    getLastEiaSync(user.companyId),
  ]);

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="grid gap-4">
        <CompanyForm
          company={{
            name: company.name,
            usdotNumber: company.usdotNumber,
            mcNumber: company.mcNumber,
            fixedCostAllocation: company.fixedCostAllocation,
            operatingDaysPerMonth: company.operatingDaysPerMonth,
            expectedMilesPerMonth: company.expectedMilesPerMonth,
            avgMilesPerDay: company.avgMilesPerDay,
            greenMarginPct: num(company.greenMarginPct),
            yellowMarginPct: num(company.yellowMarginPct),
            defaultDispatchPct: num(company.defaultDispatchPct),
            defaultFactoringPct: num(company.defaultFactoringPct),
            hasLogo: !!company.logoPath,
            addressLine1: company.addressLine1,
            addressLine2: company.addressLine2,
            city: company.city,
            state: company.state?.trim() ?? null,
            zip: company.zip,
            phone: company.phone,
            billingEmail: company.billingEmail,
            ein: company.ein,
            remitToFactoring: company.remitToFactoring,
            remitToName: company.remitToName,
            remitToAddress: company.remitToAddress,
            paymentInstructions: company.paymentInstructions,
            autoApproveSmallExpenses: company.autoApproveSmallExpenses,
            autoApproveMaxAmount: num(company.autoApproveMaxAmount),
            autoApproveCategories: company.autoApproveCategories,
          }}
        />
        <DieselPrices
          lastSync={lastSync}
          prices={diesel.map((d) => ({
            id: d.id,
            date: d.effectiveDate.toISOString().slice(0, 10),
            price: num(d.pricePerGallon),
            region: d.region,
            source: d.source,
          }))}
        />
        <RecurringExpenses
          trucks={trucks}
          items={recurring.map((r) => ({
            id: r.id,
            category: r.category,
            description: r.description,
            amount: num(r.amount),
            dayOfMonth: r.dayOfMonth,
            active: r.active,
            truckUnit: r.truck?.unitNumber ?? null,
            truckId: r.truckId,
            vendor: r.vendor,
          }))}
        />
      </div>
    </>
  );
}
