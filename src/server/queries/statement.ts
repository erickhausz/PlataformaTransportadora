import "server-only";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { buildStatementRows } from "@/lib/finance/statement-rows";
import type { FinanceFilter } from "@/lib/finance/period";
import { getIncomeStatement } from "./finance";

const DAY = 86_400_000;

/** Período imediatamente anterior com o mesmo número de dias (base da comparação). */
export function previousPeriod(f: FinanceFilter): FinanceFilter {
  const days = Math.round((f.to.getTime() - f.from.getTime()) / DAY) + 1;
  const to = new Date(f.from.getTime() - DAY);
  const from = new Date(to.getTime() - (days - 1) * DAY);
  return { ...f, from, to };
}

/** Monta o DRE traduzido + cabeçalho (empresa, período, escopo) para tela, impressão e CSV. */
export async function getStatementView(companyId: string, filter: FinanceFilter, locale: string) {
  const prevFilter = previousPeriod(filter);
  const [statement, previous, company, truck, t, te, tf] = await Promise.all([
    getIncomeStatement(companyId, filter),
    getIncomeStatement(companyId, prevFilter),
    db.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true, usdotNumber: true, mcNumber: true } }),
    filter.truck !== "all" && filter.truck !== "overhead"
      ? db.truck.findFirst({ where: { id: filter.truck, companyId }, select: { unitNumber: true, make: true, model: true } })
      : null,
    getTranslations("incomeStatement"),
    getTranslations("enums.category"),
    getTranslations("filters"),
  ]);

  const rows = buildStatementRows(
    statement,
    {
      grossRevenue: t("grossRevenue"),
      totalRevenue: t("totalRevenue"),
      directCosts: t("directCosts"),
      totalDirect: t("totalDirect"),
      grossProfit: t("grossProfit"),
      operatingExpenses: t("operatingExpenses"),
      totalOperating: t("totalOperating"),
      netOperatingIncome: t("netOperatingIncome"),
      category: (c) => te(c),
    },
    previous,
  );

  const scope =
    filter.truck === "all"
      ? tf("allFleet")
      : filter.truck === "overhead"
        ? tf("overheadOnly")
        : truck
          ? `${truck.unitNumber} · ${[truck.make, truck.model].filter(Boolean).join(" ")}`
          : "—";

  return {
    rows,
    statement,
    previous,
    company,
    scope,
    periodLabel: `${formatDate(filter.from, locale)} – ${formatDate(filter.to, locale)}`,
    previousLabel: `${formatDate(prevFilter.from, locale)} – ${formatDate(prevFilter.to, locale)}`,
  };
}
