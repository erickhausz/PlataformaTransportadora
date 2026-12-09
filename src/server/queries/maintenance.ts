import "server-only";
import { db } from "@/lib/db";
import { num, round2 } from "@/lib/format";
import { planState, STATUS_RANK, type PlanState } from "@/lib/maintenance";
import type { MaintenanceType } from "@/generated/prisma/enums";

const ACTIVE_ROUTE = ["IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"] as const;
const COST_WINDOW_DAYS = 180;
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export interface PlanView extends PlanState {
  id: string;
  truckId: string;
  truckUnit: string;
  name: string;
  type: MaintenanceType;
  intervalMiles: number | null;
  intervalDays: number | null;
  lastDoneAt: string | null;
  lastDoneOdometer: number | null;
  notes: string | null;
}

export interface TruckMaintenanceView {
  id: string;
  unitNumber: string;
  label: string;
  odometer: number | null;
  odometerUpdatedAt: string | null;
  milesSinceReading: number;
  estimatedOdometer: number | null;
  reservePerMile: number;
  /** Custo real de manutenção + pneus por milha nos últimos 180 dias */
  actualCpm: number | null;
  spendWindow: number;
  milesWindow: number;
  plans: PlanView[];
  worst: PlanView["status"] | null;
}

/**
 * Visão de manutenção da frota (ou de um caminhão):
 * odômetro estimado = última leitura + milhas das cargas rodadas depois dela.
 */
export async function getMaintenanceView(companyId: string, truckId?: string) {
  const today = new Date().toISOString().slice(0, 10);
  const windowStart = new Date(Date.now() - COST_WINDOW_DAYS * 86_400_000);

  const trucks = await db.truck.findMany({
    where: { companyId, ...(truckId ? { id: truckId } : { status: { not: "SOLD" } }) },
    include: { maintenancePlans: { where: { active: true }, orderBy: { name: "asc" } } },
    orderBy: { unitNumber: "asc" },
  });
  const ids = trucks.map((t) => t.id);

  const [routes, spend, recent] = await Promise.all([
    db.route.findMany({
      where: { companyId, truckId: { in: ids }, status: { in: [...ACTIVE_ROUTE] } },
      select: { truckId: true, pickupDate: true, loadedMiles: true, deadheadMiles: true },
    }),
    db.transaction.groupBy({
      by: ["truckId"],
      where: {
        companyId,
        truckId: { in: ids },
        category: { in: ["REPAIRS_MAINTENANCE", "TIRES"] },
        status: "CONFIRMED",
        date: { gte: windowStart },
      },
      _sum: { amount: true },
    }),
    db.maintenanceRecord.findMany({
      where: { companyId, truckId: { in: ids } },
      include: { truck: { select: { unitNumber: true } }, schedule: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: truckId ? 200 : 25,
    }),
  ]);

  const views: TruckMaintenanceView[] = trucks.map((t) => {
    const mine = routes.filter((r) => r.truckId === t.id);
    // Leitura sem data: assume que foi feita no cadastro do caminhão
    const readingAt = t.odometerUpdatedAt ?? t.createdAt;
    const milesSince = mine
      .filter((r) => r.pickupDate && r.pickupDate > readingAt && r.pickupDate <= new Date())
      .reduce((s, r) => s + num(r.loadedMiles) + num(r.deadheadMiles), 0);
    const milesWindow = mine
      .filter((r) => r.pickupDate && r.pickupDate >= windowStart)
      .reduce((s, r) => s + num(r.loadedMiles) + num(r.deadheadMiles), 0);
    const estimated = t.odometer != null ? Math.round(t.odometer + milesSince) : null;
    const spendWindow = num(spend.find((s) => s.truckId === t.id)?._sum.amount);

    const plans: PlanView[] = t.maintenancePlans
      .map((p) => ({
        id: p.id,
        truckId: t.id,
        truckUnit: t.unitNumber,
        name: p.name,
        type: p.type,
        intervalMiles: p.intervalMiles,
        intervalDays: p.intervalDays,
        lastDoneAt: iso(p.lastDoneAt),
        lastDoneOdometer: p.lastDoneOdometer,
        notes: p.notes,
        ...planState({ intervalMiles: p.intervalMiles, intervalDays: p.intervalDays, lastDoneAt: iso(p.lastDoneAt), lastDoneOdometer: p.lastDoneOdometer }, estimated, today),
      }))
      .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.progress - a.progress);

    return {
      id: t.id,
      unitNumber: t.unitNumber,
      label: [t.year, t.make, t.model].filter(Boolean).join(" "),
      odometer: t.odometer,
      odometerUpdatedAt: iso(t.odometerUpdatedAt),
      milesSinceReading: Math.round(milesSince),
      estimatedOdometer: estimated,
      reservePerMile: num(t.maintenanceReservePerMile),
      actualCpm: milesWindow > 0 ? Math.round((spendWindow / milesWindow) * 1000) / 1000 : null,
      spendWindow: round2(spendWindow),
      milesWindow: Math.round(milesWindow),
      plans,
      worst: plans.length ? plans[0].status : null,
    };
  });

  const alerts = views
    .flatMap((v) => v.plans)
    .filter((p) => p.status === "OVERDUE" || p.status === "DUE_SOON")
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.progress - a.progress);

  const records = recent.map((r) => ({
    id: r.id,
    truckId: r.truckId,
    truckUnit: r.truck.unitNumber,
    date: iso(r.date)!,
    odometer: r.odometer,
    type: r.type,
    description: r.description,
    planName: r.schedule?.name ?? null,
    vendor: r.vendor,
    invoiceNumber: r.invoiceNumber,
    cost: num(r.cost),
    downtimeDays: r.downtimeDays === null ? null : num(r.downtimeDays),
    transactionId: r.transactionId,
  }));

  return { trucks: views, alerts, records, windowDays: COST_WINDOW_DAYS };
}

export type MaintenanceRecordView = Awaited<ReturnType<typeof getMaintenanceView>>["records"][number];

/** Contagem de alertas para o dashboard. */
export async function getMaintenanceAlertCount(companyId: string) {
  const { alerts } = await getMaintenanceView(companyId);
  return { overdue: alerts.filter((a) => a.status === "OVERDUE").length, dueSoon: alerts.filter((a) => a.status === "DUE_SOON").length };
}
