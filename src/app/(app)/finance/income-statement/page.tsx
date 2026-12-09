import { getLocale, getTranslations } from "next-intl/server";
import { Download } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { parseFinanceFilter } from "@/lib/finance/period";
import { formatDate, formatMiles, formatPct, formatRate, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getStatementView } from "@/server/queries/statement";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { FinanceFilters } from "@/components/finance/finance-filters";
import { PrintButton } from "@/components/finance/print-button";

export const metadata = { title: "Income Statement" };

export default async function IncomeStatementPage({ searchParams }: PageProps<"/finance/income-statement">) {
  const user = await requirePermission("finance:read");
  const sp = await searchParams;
  const filter = parseFinanceFilter(sp, "ytd");
  const locale = await getLocale();
  const [t, tc, view, trucks] = await Promise.all([
    getTranslations("incomeStatement"),
    getTranslations("common"),
    getStatementView(user.companyId, filter, locale),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
  ]);

  const csvQuery = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  csvQuery.set("period", filter.period);
  const { statement } = view;
  const totalExpenses = statement.totalDirect + statement.totalOperating;

  return (
    <>
      <div className="no-print">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/income-statement?${csvQuery.toString()}`} download>
                <Download /> {t("exportCsv")}
              </a>
            </Button>
            <PrintButton label={t("print")} />
          </>
        }
      />
      </div>
      <FinanceFilters
        trucks={trucks}
        period={filter.period}
        from={filter.from}
        to={filter.to}
        truck={filter.truck}
        includeProjected={filter.includeProjected}
      />

      <Card className="print-full mx-auto max-w-3xl">
        <CardContent className="grid gap-6">
          {/* Cabeçalho contábil */}
          <div className="text-center">
            <p className="text-lg font-semibold">{view.company.name}</p>
            {(view.company.usdotNumber || view.company.mcNumber) && (
              <p className="text-xs text-muted-foreground">
                {[view.company.usdotNumber && `USDOT ${view.company.usdotNumber}`, view.company.mcNumber && `MC ${view.company.mcNumber}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            <p className="mt-2 font-medium">{t("title")}</p>
            <p className="text-sm text-muted-foreground">
              {t("periodLabel")}: {view.periodLabel} · {t("scope")}: {view.scope}
            </p>
            {filter.includeProjected && <p className="text-xs text-muted-foreground">{t("includesProjected")}</p>}
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 text-left font-medium">{t("account")}</th>
                <th className="py-2 text-right font-medium">{t("amount")}</th>
                <th className="w-24 py-2 text-right font-medium">{t("pctOfRevenue")}</th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((r, i) => (
                <tr
                  key={i}
                  className={cn(
                    r.kind === "section" && "font-semibold",
                    r.kind === "subtotal" && "border-t font-medium",
                    r.kind === "result" && "border-y-2 border-foreground/70 bg-muted/50 font-semibold",
                  )}
                >
                  <td className={cn("py-1.5", r.kind === "line" && "pl-5", r.kind === "section" && "pt-4")}>{r.label}</td>
                  <td className={cn("py-1.5 text-right tabular-nums", r.amount !== null && r.amount < 0 && "text-status-critical")}>
                    {r.amount === null ? "" : formatUsd(r.amount)}
                  </td>
                  <td className="py-1.5 text-right text-muted-foreground tabular-nums">{r.pct === null ? "" : formatPct(r.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="grid grid-cols-3 gap-3 border-t pt-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">{t("milesDriven")}</dt>
              <dd className="font-medium tabular-nums">{formatMiles(statement.miles)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("revenuePerMile")}</dt>
              <dd className="font-medium tabular-nums">
                {statement.miles > 0 ? `${formatRate(statement.totalRevenue / statement.miles)}${tc("perMile")}` : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("costPerMile")}</dt>
              <dd className="font-medium tabular-nums">
                {statement.miles > 0 ? `${formatRate(totalExpenses / statement.miles)}${tc("perMile")}` : "—"}
              </dd>
            </div>
          </dl>
          <p className="text-right text-xs text-muted-foreground">{t("generatedAt", { date: formatDate(new Date(), locale) })}</p>
        </CardContent>
      </Card>
    </>
  );
}
