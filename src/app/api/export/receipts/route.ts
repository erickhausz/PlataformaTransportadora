import { NextResponse, type NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { toCsv } from "@/lib/finance/statement-rows";
import { apiUser } from "@/server/api-auth";
import { signedReceiptUrl } from "@/server/receipts/storage";
import type { Prisma } from "@/generated/prisma/client";

// Links dos comprovantes no relatório valem 7 dias (tempo para o contador baixar)
const LINK_SECONDS = 7 * 24 * 60 * 60;
const isoRe = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pacote para fechamento do IFTA (trimestral) e contabilidade do IRS:
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&state=TX (opcional)&receiptsOnly=1 (opcional).
 * CSV com o resumo de combustível por estado e todas as despesas do período,
 * cada uma com o link temporário do comprovante.
 */
export async function GET(request: NextRequest) {
  const user = await apiUser("finance:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!isoRe.test(from) || !isoRe.test(to) || from > to) return NextResponse.json({ error: "invalid_period" }, { status: 400 });
  const rawState = (sp.get("state") ?? "").toUpperCase();
  const state = /^[A-Z]{2}$/.test(rawState) ? rawState : "";

  const where: Prisma.TransactionWhereInput = {
    companyId: user.companyId,
    type: "EXPENSE",
    status: { not: "VOID" },
    date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
    ...(/^[A-Z]{2}$/.test(state) ? { fuelState: state } : {}),
    ...(sp.get("receiptsOnly") === "1" ? { receiptPath: { not: null } } : {}),
  };
  const [rows, company, t, te] = await Promise.all([
    db.transaction.findMany({
      where,
      include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    db.company.findUniqueOrThrow({ where: { id: user.companyId }, select: { name: true, usdotNumber: true } }),
    getTranslations("receipts"),
    getTranslations("enums.category"),
  ]);

  // IFTA: galões e valor de combustível por estado
  const ifta = new Map<string, { gallons: number; amount: number; count: number }>();
  for (const r of rows.filter((x) => x.category === "FUEL")) {
    const key = r.fuelState?.trim() || "??";
    const cur = ifta.get(key) ?? { gallons: 0, amount: 0, count: 0 };
    cur.gallons += num(r.gallons);
    cur.amount += num(r.amount);
    cur.count += 1;
    ifta.set(key, cur);
  }

  const links = await Promise.all(rows.map((r) => (r.receiptPath ? signedReceiptUrl(r.receiptPath, { seconds: LINK_SECONDS }).catch(() => "") : Promise.resolve(""))));

  const csv = toCsv([
    [company.name, company.usdotNumber ? `USDOT ${company.usdotNumber}` : ""],
    [t("exportTitle"), `${from} → ${to}`, state ? `${t("state")}: ${state}` : t("allStates")],
    [],
    [t("iftaSummary")],
    [t("state"), t("gallons"), `${t("amount")} (USD)`, t("purchases")],
    ...[...ifta.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([st, v]) => [st, v.gallons.toFixed(3), Math.round(v.amount * 100) / 100, String(v.count)]),
    [],
    [t("expenseDetail")],
    [t("date"), t("vendor"), t("category"), t("description"), `${t("amount")} (USD)`, t("state"), t("gallons"), "$/gal", t("truck"), t("trailer"), t("reference"), t("receiptLink")],
    ...rows.map((r, i) => [
      r.date.toISOString().slice(0, 10),
      r.vendor ?? "",
      te(r.category),
      r.description,
      num(r.amount),
      r.fuelState?.trim() ?? "",
      r.gallons === null ? null : num(r.gallons).toFixed(3),
      r.pricePerGallon === null ? null : num(r.pricePerGallon).toFixed(3),
      r.truck?.unitNumber ?? "",
      r.trailer?.unitNumber ?? "",
      r.reference ?? "",
      links[i] || (r.receiptPath ? t("linkUnavailable") : t("noReceipt")),
    ]),
  ]);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-ifta_${from}_${to}${state ? `_${state}` : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
