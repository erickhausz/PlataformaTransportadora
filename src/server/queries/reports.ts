import "server-only";
import { db } from "@/lib/db";
import { num, round2 } from "@/lib/format";
import type { FinanceFilter } from "@/lib/finance/period";
import type { Prisma } from "@/generated/prisma/client";

const DAY = 86_400_000;
// Cargas que viraram operação real (rascunho e cancelada ficam de fora)
const OPERATED = ["BOOKED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"] as const;

function routeWhere(companyId: string, f: FinanceFilter): Prisma.RouteWhereInput {
  return {
    companyId,
    status: { in: [...OPERATED] },
    pickupDate: { gte: f.from, lte: new Date(f.to.getTime() + DAY - 1) },
    ...(f.truck === "all" || f.truck === "overhead" ? {} : { truckId: f.truck }),
  };
}

export interface PerformanceRow {
  key: string;
  label: string;
  sublabel?: string | null;
  loads: number;
  miles: number;
  deadheadPct: number;
  gross: number;
  profit: number;
  margin: number;
  rpm: number;
  profitPerMile: number;
  /** Extras por relatório (pagamento do motorista, prazo médio do broker…) */
  extra?: Record<string, number | null>;
}

function finish(acc: Map<string, { label: string; sublabel?: string | null; loads: number; loaded: number; deadhead: number; gross: number; profit: number; extra?: Record<string, number | null> }>): PerformanceRow[] {
  return [...acc.entries()].map(([key, a]) => {
    const miles = a.loaded + a.deadhead;
    return {
      key,
      label: a.label,
      sublabel: a.sublabel,
      loads: a.loads,
      miles: Math.round(miles),
      deadheadPct: miles > 0 ? round2((a.deadhead / miles) * 100) : 0,
      gross: round2(a.gross),
      profit: round2(a.profit),
      margin: a.gross > 0 ? round2((a.profit / a.gross) * 100) : 0,
      rpm: miles > 0 ? Math.round((a.gross / miles) * 1000) / 1000 : 0,
      profitPerMile: miles > 0 ? Math.round((a.profit / miles) * 1000) / 1000 : 0,
      extra: a.extra,
    };
  });
}

/**
 * Relatórios de desempenho a partir das cargas operadas no período.
 * O lucro é o estimado na análise da carga (snapshot), comparável entre rotas,
 * brokers e motoristas porque usa a mesma regra de rateio para todos.
 */
export async function getPerformanceReports(companyId: string, f: FinanceFilter) {
  const routes = await db.route.findMany({
    where: routeWhere(companyId, f),
    select: {
      id: true,
      originCity: true,
      originState: true,
      destCity: true,
      destState: true,
      brokerName: true,
      loadedMiles: true,
      deadheadMiles: true,
      grossRate: true,
      netProfit: true,
      driverPay: true,
      driver: { select: { id: true, firstName: true, lastName: true, type: true } },
      truck: { select: { unitNumber: true } },
    },
  });

  type Acc = { label: string; sublabel?: string | null; loads: number; loaded: number; deadhead: number; gross: number; profit: number; extra?: Record<string, number | null> };
  const lanes = new Map<string, Acc>();
  const brokers = new Map<string, Acc>();
  const drivers = new Map<string, Acc>();
  const add = (map: Map<string, Acc>, key: string, init: () => Acc, r: (typeof routes)[number]) => {
    const a = map.get(key) ?? init();
    a.loads++;
    a.loaded += num(r.loadedMiles);
    a.deadhead += num(r.deadheadMiles);
    a.gross += num(r.grossRate);
    a.profit += num(r.netProfit);
    map.set(key, a);
    return a;
  };

  for (const r of routes) {
    const from = `${r.originCity}, ${r.originState.trim()}`;
    const to = `${r.destCity}, ${r.destState.trim()}`;
    add(lanes, `${from}→${to}`, () => ({ label: `${from} → ${to}`, loads: 0, loaded: 0, deadhead: 0, gross: 0, profit: 0 }), r);

    const broker = r.brokerName?.trim() || "—";
    add(brokers, broker, () => ({ label: broker, loads: 0, loaded: 0, deadhead: 0, gross: 0, profit: 0 }), r);

    if (r.driver) {
      const a = add(
        drivers,
        r.driver.id,
        () => ({ label: `${r.driver!.firstName} ${r.driver!.lastName}`, sublabel: r.driver!.type, loads: 0, loaded: 0, deadhead: 0, gross: 0, profit: 0, extra: { pay: 0 } }),
        r,
      );
      a.extra!.pay = (a.extra!.pay ?? 0) + num(r.driverPay);
    }
  }

  // Prazo médio de pagamento e saldo em aberto por broker (fretes das cargas do período)
  const freight = await db.transaction.findMany({
    where: { companyId, category: "FREIGHT_REVENUE", status: { not: "VOID" }, routeId: { in: routes.map((r) => r.id) } },
    select: { date: true, paidAt: true, dueDate: true, amount: true, vendor: true },
  });
  const today = Date.now();
  for (const [name, a] of brokers) {
    const mine = freight.filter((t) => (t.vendor?.trim() || "—") === name);
    const paid = mine.filter((t) => t.paidAt);
    const days = paid.map((t) => (t.paidAt!.getTime() - t.date.getTime()) / DAY);
    a.extra = {
      daysToPay: days.length ? Math.round(days.reduce((s, d) => s + d, 0) / days.length) : null,
      open: round2(mine.filter((t) => !t.paidAt).reduce((s, t) => s + num(t.amount), 0)),
      overdue: round2(mine.filter((t) => !t.paidAt && t.dueDate && t.dueDate.getTime() < today).reduce((s, t) => s + num(t.amount), 0)),
    };
  }

  const driverRows = finish(drivers).map((d) => ({ ...d, extra: { ...d.extra, pay: round2(d.extra?.pay ?? 0), payPct: d.gross > 0 ? round2(((d.extra?.pay ?? 0) / d.gross) * 100) : 0 } }));

  return {
    loads: routes.length,
    lanes: finish(lanes),
    brokers: finish(brokers),
    drivers: driverRows,
  };
}

export const AGING_BUCKETS = ["current", "d1_30", "d31_60", "d61_90", "d90"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** Idade dos recebíveis em aberto (todos, independente do período), por broker/cliente. */
export async function getReceivablesAging(companyId: string) {
  const open = await db.transaction.findMany({
    where: { companyId, type: "INCOME", paidAt: null, status: { not: "VOID" } },
    select: { amount: true, dueDate: true, date: true, vendor: true },
  });
  const today = Date.now();
  const bucketOf = (due: Date): AgingBucket => {
    const late = Math.floor((today - due.getTime()) / DAY);
    if (late <= 0) return "current";
    if (late <= 30) return "d1_30";
    if (late <= 60) return "d31_60";
    if (late <= 90) return "d61_90";
    return "d90";
  };

  const byClient = new Map<string, Record<AgingBucket, number> & { total: number }>();
  const totals = Object.fromEntries(AGING_BUCKETS.map((b) => [b, 0])) as Record<AgingBucket, number>;
  for (const t of open) {
    const name = t.vendor?.trim() || "—";
    const row = byClient.get(name) ?? { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0, total: 0 };
    const b = bucketOf(t.dueDate ?? t.date);
    row[b] += num(t.amount);
    row.total += num(t.amount);
    totals[b] += num(t.amount);
    byClient.set(name, row);
  }
  const rows = [...byClient.entries()]
    .map(([name, r]) => ({ name, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round2(v)])) }) as { name: string; total: number } & Record<AgingBucket, number>)
    .sort((a, b) => b.total - a.total);
  return {
    rows,
    totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, round2(v)])) as Record<AgingBucket, number>,
    total: round2(rows.reduce((s, r) => s + r.total, 0)),
  };
}
