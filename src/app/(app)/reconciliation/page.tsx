import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { listDetention, listExpensesForReview, listMaintenanceLinks, listOpenDefects } from "@/server/queries/reconciliation";
import { PageHeader } from "@/components/shared/page-header";
import { ExpenseReview } from "@/components/reconciliation/expense-review";
import { DetentionList, DefectList } from "@/components/reconciliation/alerts";
import { FEATURES } from "@/lib/features";

export const metadata = { title: "Reconciliation" };

const TABS = ["expenses", "detention", "dvir"] as const;
type Tab = (typeof TABS)[number];

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requirePermission("fleet:read");
  const finance = can(user.role, "finance:read");
  const { tab: raw } = await searchParams;
  // Detention é de cargas: some junto com o módulo de cargas
  const available = TABS.filter((tb) => (tb !== "expenses" || finance) && (tb !== "detention" || FEATURES.loads));
  const tab: Tab = (available as readonly string[]).includes(raw ?? "") ? (raw as Tab) : available[0];

  const [t, expenses, detention, defects, trucks, links] = await Promise.all([
    getTranslations("reconciliation"),
    finance ? listExpensesForReview(user.companyId) : null,
    listDetention(user.companyId),
    listOpenDefects(user.companyId),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
    listMaintenanceLinks(user.companyId),
  ]);
  const counts: Record<Tab, number> = { expenses: expenses?.pending.length ?? 0, detention: detention.filter((d) => !d.detentionBilled).length, dvir: defects.length };

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <nav className="mb-4 inline-flex rounded-lg bg-muted p-1" aria-label={t("title")}>
        {available.map((tb) => (
          <Link
            key={tb}
            href={`?tab=${tb}`}
            scroll={false}
            aria-current={tab === tb ? "page" : undefined}
            className={cn("flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium", tab === tb ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {t(`tabs.${tb}`)}
            {counts[tb] > 0 && <span className="rounded-full bg-status-critical px-1.5 text-[11px] leading-5 font-semibold text-white">{counts[tb]}</span>}
          </Link>
        ))}
      </nav>
      {tab === "expenses" && expenses && (
        <ExpenseReview
          pending={expenses.pending}
          recent={expenses.recent}
          trucks={trucks.map((x) => ({ id: x.id, label: x.unitNumber }))}
          links={links}
          canWrite={can(user.role, "finance:write")}
        />
      )}
      {tab === "detention" && <DetentionList items={detention} />}
      {tab === "dvir" && <DefectList items={defects} canWrite={can(user.role, "fleet:write")} />}
    </>
  );
}
