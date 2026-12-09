import "server-only";
import { db } from "@/lib/db";
import { num, round2 } from "@/lib/format";
import { sectionOf, INCOME_CATEGORIES, DIRECT_COST_CATEGORIES, OPERATING_EXPENSE_CATEGORIES } from "@/lib/finance/categories";
import { monthsBetween, type FinanceFilter } from "@/lib/finance/period";
import type { Prisma, TransactionCategory } from "@/generated/prisma/client";

/** Filtro base de lançamentos: empresa, período, escopo (frota/caminhão/overhead) e status. */
export function transactionWhere(companyId: string, f: FinanceFilter, opts: { ignoreTruck?: boolean } = {}): Prisma.TransactionWhereInput {
  return {
    companyId,
    date: { gte: f.from, lte: f.to },
    status: f.includeProjected ? { in: ["CONFIRMED", "PROJECTED"] } : "CONFIRMED",
    ...(opts.ignoreTruck || f.truck === "all" ? {} : f.truck === "overhead" ? { truckId: null } : { truckId: f.truck }),
  };
}

// Milhas rodadas no período: cargas que saíram do papel (fechadas em diante, exceto canceladas)
async function milesDriven(companyId: string, f: FinanceFilter) {
  if (f.truck === "overhead") return 0;
  const statuses = f.includeProjected
    ? (["BOOKED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"] as const)
    : (["IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"] as const);
  const agg = await db.route.aggregate({
    where: {
      companyId,
      status: { in: [...statuses] },
      pickupDate: { gte: f.from, lte: new Date(f.to.getTime() + 86_399_999) },
      ...(f.truck === "all" ? {} : { truckId: f.truck }),
    },
    _sum: { loadedMiles: true, deadheadMiles: true },
  });
  return num(agg._sum.loadedMiles) + num(agg._sum.deadheadMiles);
}

export interface IncomeStatement {
  revenue: { category: TransactionCategory; amount: number }[];
  direct: { category: TransactionCategory; amount: number }[];
  operating: { category: TransactionCategory; amount: number }[];
  totalRevenue: number;
  totalDirect: number;
  grossProfit: number;
  totalOperating: number;
  netOperatingIncome: number;
  miles: number;
}

export async function getIncomeStatement(companyId: string, f: FinanceFilter): Promise<IncomeStatement> {
  const [groups, miles] = await Promise.all([
    db.transaction.groupBy({ by: ["category"], where: transactionWhere(companyId, f), _sum: { amount: true } }),
    milesDriven(companyId, f),
  ]);
  const byCat = new Map(groups.map((g) => [g.category, num(g._sum.amount)]));
  // Linhas na ordem contábil fixa; categorias sem movimento ficam de fora
  const lines = (cats: readonly TransactionCategory[]) =>
    cats.map((category) => ({ category, amount: round2(byCat.get(category) ?? 0) })).filter((l) => l.amount !== 0);

  const revenue = lines(INCOME_CATEGORIES);
  const direct = lines(DIRECT_COST_CATEGORIES);
  const operating = lines(OPERATING_EXPENSE_CATEGORIES);
  const sum = (ls: { amount: number }[]) => round2(ls.reduce((s, l) => s + l.amount, 0));
  const totalRevenue = sum(revenue);
  const totalDirect = sum(direct);
  const totalOperating = sum(operating);
  return {
    revenue,
    direct,
    operating,
    totalRevenue,
    totalDirect,
    grossProfit: round2(totalRevenue - totalDirect),
    totalOperating,
    netOperatingIncome: round2(totalRevenue - totalDirect - totalOperating),
    miles,
  };
}

export async function getDashboard(companyId: string, f: FinanceFilter) {
  const [statement, rows, perTruck, trucks] = await Promise.all([
    getIncomeStatement(companyId, f),
    db.transaction.findMany({ where: transactionWhere(companyId, f), select: { date: true, type: true, amount: true } }),
    // Ranking sempre compara toda a frota, mesmo com um caminhão selecionado no filtro
    db.transaction.groupBy({
      by: ["truckId", "type"],
      where: transactionWhere(companyId, f, { ignoreTruck: true }),
      _sum: { amount: true },
    }),
    db.truck.findMany({ where: { companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
  ]);

  // Evolução mensal
  const months = monthsBetween(f.from, f.to);
  const monthly = new Map(months.map((m) => [m, { month: m, revenue: 0, expenses: 0, profit: 0 }]));
  for (const r of rows) {
    const key = r.date.toISOString().slice(0, 7);
    const bucket = monthly.get(key);
    if (!bucket) continue;
    if (r.type === "INCOME") bucket.revenue += num(r.amount);
    else bucket.expenses += num(r.amount);
  }
  const monthlySeries = [...monthly.values()].map((m) => ({
    month: m.month,
    revenue: round2(m.revenue),
    expenses: round2(m.expenses),
    profit: round2(m.revenue - m.expenses),
  }));

  // Ranking por caminhão (overhead à parte, não rateado)
  const unitById = new Map(trucks.map((t) => [t.id, t.unitNumber]));
  const rank = new Map<string, { id: string; unit: string; revenue: number; expenses: number }>();
  for (const g of perTruck) {
    const id = g.truckId ?? "overhead";
    const entry = rank.get(id) ?? { id, unit: g.truckId ? (unitById.get(g.truckId) ?? "?") : "overhead", revenue: 0, expenses: 0 };
    if (g.type === "INCOME") entry.revenue += num(g._sum.amount);
    else entry.expenses += num(g._sum.amount);
    rank.set(id, entry);
  }
  const ranking = [...rank.values()]
    .filter((r) => r.id !== "overhead")
    .map((r) => ({ ...r, revenue: round2(r.revenue), expenses: round2(r.expenses), profit: round2(r.revenue - r.expenses) }))
    .sort((a, b) => b.profit - a.profit);
  const overheadTotal = round2(rank.get("overhead")?.expenses ?? 0);

  // Despesas por categoria: top 7 + "Outros" (a paleta categórica tem 8 cores; nunca gerar uma 9ª)
  const expenseLines = [...statement.direct, ...statement.operating].sort((a, b) => b.amount - a.amount);
  const top = expenseLines.slice(0, 7);
  const rest = expenseLines.slice(7).reduce((s, l) => s + l.amount, 0);
  const byCategory: { category: TransactionCategory | "OTHER"; amount: number }[] = [
    ...top,
    ...(rest > 0 ? [{ category: "OTHER" as const, amount: round2(rest) }] : []),
  ];

  const expenses = round2(statement.totalDirect + statement.totalOperating);
  return {
    kpis: {
      revenue: statement.totalRevenue,
      expenses,
      netProfit: statement.netOperatingIncome,
      margin: statement.totalRevenue > 0 ? round2((statement.netOperatingIncome / statement.totalRevenue) * 100) : 0,
      miles: statement.miles,
      cpm: statement.miles > 0 ? Math.round((expenses / statement.miles) * 1000) / 1000 : null,
    },
    monthly: monthlySeries,
    ranking,
    overheadTotal,
    byCategory,
  };
}

export { sectionOf };
