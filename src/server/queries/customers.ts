import "server-only";
import { db } from "@/lib/db";
import { num, round2 } from "@/lib/format";

const DAY = 86_400_000;
const OPERATED = ["BOOKED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"] as const;

export function toLaneDTO(l: Awaited<ReturnType<typeof db.laneTemplate.findMany>>[number] & { customer?: { name: string } }) {
  return {
    id: l.id,
    customerId: l.customerId,
    customerName: l.customer?.name ?? "",
    name: l.name,
    originLabel: l.originLabel,
    originCity: l.originCity,
    originState: l.originState.trim(),
    originCoords: l.originCoords as { lat: number; lon: number } | null,
    destinationLabel: l.destinationLabel,
    destCity: l.destCity,
    destState: l.destState.trim(),
    destinationCoords: l.destinationCoords as { lat: number; lon: number } | null,
    stops: (Array.isArray(l.stops) ? l.stops : []) as { label: string; city: string; state: string; lat: number; lon: number }[],
    loadedMiles: num(l.loadedMiles),
    deadheadMiles: num(l.deadheadMiles),
    estimatedDriveHours: l.estimatedDriveHours === null ? null : num(l.estimatedDriveHours),
    grossRate: num(l.grossRate),
    tolls: num(l.tolls),
    portFees: num(l.portFees),
    lumperFees: num(l.lumperFees),
    otherCosts: num(l.otherCosts),
    weekdays: l.weekdays,
    pickupTime: l.pickupTime,
    defaultTruckId: l.defaultTruckId,
    defaultTrailerId: l.defaultTrailerId,
    defaultDriverId: l.defaultDriverId,
    active: l.active,
    notes: l.notes,
  };
}
export type LaneDTO = ReturnType<typeof toLaneDTO>;

/** Clientes com rotas fixas e desempenho dos últimos 90 dias. */
export async function listCustomers(companyId: string) {
  const since = new Date(Date.now() - 90 * DAY);
  const [customers, stats] = await Promise.all([
    db.customer.findMany({
      where: { companyId },
      include: { _count: { select: { lanes: { where: { active: true } } } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    db.route.groupBy({
      by: ["customerId"],
      where: { companyId, customerId: { not: null }, status: { in: [...OPERATED] }, pickupDate: { gte: since } },
      _count: true,
      _sum: { grossRate: true, netProfit: true, loadedMiles: true, deadheadMiles: true },
    }),
  ]);
  return customers.map((c) => {
    const s = stats.find((x) => x.customerId === c.id);
    const miles = num(s?._sum.loadedMiles) + num(s?._sum.deadheadMiles);
    const gross = num(s?._sum.grossRate);
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      mcNumber: c.mcNumber,
      contactName: c.contactName,
      email: c.email,
      phone: c.phone,
      paymentTermsDays: c.paymentTermsDays,
      defaultFactoringPct: num(c.defaultFactoringPct),
      notes: c.notes,
      active: c.active,
      activeLanes: c._count.lanes,
      loads90: s?._count ?? 0,
      gross90: round2(gross),
      profit90: round2(num(s?._sum.netProfit)),
      rpm90: miles > 0 ? Math.round((gross / miles) * 1000) / 1000 : 0,
    };
  });
}
export type CustomerDTO = Awaited<ReturnType<typeof listCustomers>>[number];

export async function listLanes(companyId: string, opts: { activeOnly?: boolean; customerId?: string } = {}) {
  const rows = await db.laneTemplate.findMany({
    where: { companyId, ...(opts.activeOnly ? { active: true } : {}), ...(opts.customerId ? { customerId: opts.customerId } : {}) },
    include: { customer: { select: { name: true } } },
    orderBy: [{ customer: { name: "asc" } }, { originCity: "asc" }],
  });
  return rows.map(toLaneDTO);
}

// ─── Semana ─────────────────────────────────────────────────────

/** Segunda-feira da semana que contém a data (UTC). */
export function weekStartOf(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((dow + 6) % 7));
  return d;
}

/**
 * Cargas da semana (programadas, fechadas ou em andamento), resumo por caminhão e
 * conflitos: o mesmo caminhão com cargas cujos dias de viagem se sobrepõem.
 */
export async function getWeekPlan(companyId: string, weekStart: Date) {
  const weekEnd = new Date(weekStart.getTime() + 7 * DAY);
  const routes = await db.route.findMany({
    where: { companyId, pickupDate: { gte: weekStart, lt: weekEnd }, status: { notIn: ["CANCELLED", "DRAFT"] } },
    include: {
      customer: { select: { name: true } },
      truck: { select: { unitNumber: true } },
      driver: { select: { firstName: true, lastName: true } },
    },
    orderBy: [{ pickupDate: "asc" }, { createdAt: "asc" }],
  });

  const loads = routes.map((r) => ({
    id: r.id,
    status: r.status,
    date: r.pickupDate!.toISOString().slice(0, 10),
    customerName: r.customer?.name ?? r.brokerName ?? null,
    laneTemplateId: r.laneTemplateId,
    lane: `${r.originCity}, ${r.originState.trim()} → ${r.destCity}, ${r.destState.trim()}`,
    stopsCount: Array.isArray(r.stops) ? r.stops.length : 0,
    truckId: r.truckId,
    truckUnit: r.truck.unitNumber,
    driverId: r.driverId,
    driverName: r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : null,
    trailerId: r.trailerId,
    miles: num(r.loadedMiles) + num(r.deadheadMiles),
    days: num(r.estimatedDays),
    gross: num(r.grossRate),
    profit: num(r.netProfit),
    margin: num(r.marginPct),
    viability: r.viability,
  }));

  // Conflito: no mesmo caminhão, uma carga começa antes da anterior terminar
  const conflicts = new Set<string>();
  const byTruck = new Map<string, typeof loads>();
  for (const l of loads) byTruck.set(l.truckId, [...(byTruck.get(l.truckId) ?? []), l]);
  for (const list of byTruck.values()) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const prevEnd = Date.parse(prev.date) + Math.max(1, Math.ceil(prev.days)) * DAY;
      if (Date.parse(sorted[i].date) < prevEnd) {
        conflicts.add(prev.id);
        conflicts.add(sorted[i].id);
      }
    }
  }

  const trucks = [...byTruck.entries()].map(([truckId, list]) => ({
    truckId,
    unit: list[0].truckUnit,
    loads: list.length,
    days: list.reduce((s, l) => s + Math.max(1, Math.ceil(l.days)), 0),
    miles: Math.round(list.reduce((s, l) => s + l.miles, 0)),
    gross: round2(list.reduce((s, l) => s + l.gross, 0)),
    profit: round2(list.reduce((s, l) => s + l.profit, 0)),
  }));

  return { loads: loads.map((l) => ({ ...l, conflict: conflicts.has(l.id) })), trucks };
}
export type WeekLoad = Awaited<ReturnType<typeof getWeekPlan>>["loads"][number];
