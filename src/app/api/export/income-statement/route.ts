import { NextResponse, type NextRequest } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { parseFinanceFilter, toIsoDate } from "@/lib/finance/period";
import { toCsv } from "@/lib/finance/statement-rows";
import { getStatementView } from "@/server/queries/statement";

export async function GET(request: NextRequest) {
  // Route Handlers não passam pelo layout: a autorização é refeita aqui
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { companyId: true, role: true } });
  if (!user || !can(user.role, "finance:read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const filter = parseFinanceFilter(Object.fromEntries(request.nextUrl.searchParams), "ytd");
  const locale = await getLocale();
  const [view, t] = await Promise.all([getStatementView(user.companyId, filter, locale), getTranslations("incomeStatement")]);

  const csv = toCsv([
    [view.company.name],
    [t("title")],
    [`${t("periodLabel")}: ${view.periodLabel}`],
    [`${t("scope")}: ${view.scope}`],
    [t("comparedTo", { period: view.previousLabel })],
    [],
    [t("account"), `${t("amount")} (USD)`, t("pctOfRevenue"), `${t("previous")} (USD)`, `${t("change")} (%)`],
    ...view.rows.map((r) => [r.kind === "line" ? `  ${r.label}` : r.label, r.amount, r.pct, r.prevAmount, r.change]),
    [],
    [t("milesDriven"), view.statement.miles, null, view.previous.miles, null],
  ]);

  const filename = `income-statement_${toIsoDate(filter.from)}_${toIsoDate(filter.to)}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
