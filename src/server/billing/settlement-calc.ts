import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { computeDriverPay, type DriverParams } from "@/lib/calc/route-viability";
import { laneOf } from "./common";

export type SettlementLoad = { routeId: string; date: string; loadNumber: string | null; lane: string; basis: string; amount: number; payrollTxId: string | null };
export type SettlementReimbursement = { expenseId: string; transactionId: string | null; date: string; vendor: string | null; description: string; amount: number };
export type SettlementDeduction = { description: string; amount: number };
export type SettlementDetails = { loads: SettlementLoad[]; reimbursements: SettlementReimbursement[]; deductions: SettlementDeduction[] };

const r2 = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);

function driverParams(d: { payModel: DriverParams["payModel"]; payPerLoadedMile: unknown; payPerEmptyMile: unknown; payPercentOfGross: unknown; payFlatAmount: unknown }): DriverParams {
  const n = (v: unknown) => (v === null || v === undefined ? null : num(v as never));
  return { payModel: d.payModel, payPerLoadedMile: n(d.payPerLoadedMile), payPerEmptyMile: n(d.payPerEmptyMile), payPercentOfGross: n(d.payPercentOfGross), payFlatAmount: n(d.payFlatAmount) };
}

/** Texto do cálculo da comissão de uma carga, ex.: "780 mi × $0.65 + 40 DH × $0.50". */
function basisOf(p: DriverParams, load: { loadedMiles: number; deadheadMiles: number; grossRate: number; estimatedDays: number }) {
  switch (p.payModel) {
    case "PER_MILE": {
      const loaded = `${Math.round(load.loadedMiles)} mi × ${usd(p.payPerLoadedMile ?? 0)}`;
      const emptyRate = p.payPerEmptyMile ?? p.payPerLoadedMile ?? 0;
      return load.deadheadMiles > 0 ? `${loaded} + ${Math.round(load.deadheadMiles)} DH × ${usd(emptyRate)}` : loaded;
    }
    case "PERCENT_OF_GROSS":
      return `${p.payPercentOfGross ?? 0}% × ${usd(load.grossRate)}`;
    case "FLAT_PER_DAY":
      return `${load.estimatedDays} d × ${usd(p.payFlatAmount ?? 0)}`;
    case "FLAT_PER_TRIP":
      return `Flat ${usd(p.payFlatAmount ?? 0)}`;
  }
}

/** Resumo da forma de pagamento do motorista para o cabeçalho do demonstrativo. */
export function payBasisLabel(p: DriverParams) {
  switch (p.payModel) {
    case "PER_MILE":
      return `${usd(p.payPerLoadedMile ?? 0)}/mi${p.payPerEmptyMile !== null && p.payPerEmptyMile !== p.payPerLoadedMile ? ` · DH ${usd(p.payPerEmptyMile)}/mi` : ""}`;
    case "PERCENT_OF_GROSS":
      return `${p.payPercentOfGross ?? 0}% of gross`;
    case "FLAT_PER_DAY":
      return `${usd(p.payFlatAmount ?? 0)}/day`;
    case "FLAT_PER_TRIP":
      return `${usd(p.payFlatAmount ?? 0)}/trip`;
  }
}

/**
 * Prévia do acerto de um motorista no período (datas inclusivas, UTC):
 * - ganhos: cargas entregues no período ainda não acertadas, com a comissão pelo cadastro atual;
 * - reembolsos: gastos pagos do bolso, aprovados na conciliação até o fim do período e ainda
 *   não reembolsados (um gasto aprovado tarde entra no acerto seguinte em vez de se perder).
 */
export async function buildSettlementPreview(companyId: string, driverId: string, start: string, end: string) {
  const driver = await db.driver.findFirst({ where: { id: driverId, companyId } });
  if (!driver) return null;
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(new Date(`${end}T00:00:00Z`).getTime() + 86_400_000);
  const params = driverParams(driver);

  const [routes, expenses] = await Promise.all([
    db.route.findMany({
      where: {
        companyId,
        driverId,
        settlementId: null,
        status: { in: ["DELIVERED", "INVOICED", "PAID"] },
        // Entregue pelo app tem deliveryDate; marcada à mão no escritório usa a data da coleta
        OR: [{ deliveryDate: { gte: from, lt: to } }, { deliveryDate: null, pickupDate: { gte: from, lt: to } }],
      },
      include: { transactions: { where: { category: "DRIVER_PAYROLL", status: { not: "VOID" } }, select: { id: true } } },
      orderBy: [{ deliveryDate: "asc" }, { pickupDate: "asc" }],
    }),
    db.driverExpense.findMany({
      where: { companyId, driverId, status: "APPROVED", paidBy: "DRIVER", settlementId: null, date: { lt: to }, transaction: { paidAt: null } },
      orderBy: { date: "asc" },
    }),
  ]);

  const loads: SettlementLoad[] = routes.map((r) => {
    const load = { loadedMiles: num(r.loadedMiles), deadheadMiles: num(r.deadheadMiles), grossRate: num(r.grossRate), estimatedDays: num(r.estimatedDays) };
    return {
      routeId: r.id,
      date: iso(r.deliveryDate ?? r.pickupDate ?? r.createdAt),
      loadNumber: r.loadNumber,
      lane: laneOf(r),
      basis: basisOf(params, load),
      amount: r2(computeDriverPay(params, load)),
      payrollTxId: r.transactions[0]?.id ?? null,
    };
  });
  const reimbursements: SettlementReimbursement[] = expenses.map((e) => ({
    expenseId: e.id,
    transactionId: e.transactionId,
    date: iso(e.date ?? e.createdAt),
    vendor: e.vendor,
    description: e.note ?? e.category ?? "Expense",
    amount: r2(num(e.amount)),
  }));

  return {
    driver: { id: driver.id, name: `${driver.firstName} ${driver.lastName}`, type: driver.type, payBasis: payBasisLabel(params) },
    loads,
    reimbursements,
    earnings: r2(loads.reduce((s, l) => s + l.amount, 0)),
    reimbursementTotal: r2(reimbursements.reduce((s, x) => s + x.amount, 0)),
  };
}

export type SettlementPreview = NonNullable<Awaited<ReturnType<typeof buildSettlementPreview>>>;
