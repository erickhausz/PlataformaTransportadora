import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { dwellFor } from "@/lib/detention";
import type { DriverSession } from "./session";

/**
 * Carga ativa do motorista: primeiro a que está em trânsito; senão a próxima fechada.
 * O caminhão/trailer "atual" vem dela; sem carga, do caminhão padrão do motorista.
 */
// Cacheado por requisição: layout e página usam o mesmo contexto sem repetir consultas
export const getDriverContext = cache(async (driver: DriverSession) => {
  const route = await db.route.findFirst({
    where: { companyId: driver.companyId, driverId: driver.id, status: { in: ["IN_TRANSIT", "BOOKED"] } },
    orderBy: [{ status: "desc" }, { pickupDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    include: {
      customer: { select: { name: true } },
      truck: { select: { id: true, unitNumber: true, odometer: true } },
      trailer: { select: { id: true, unitNumber: true } },
      events: { orderBy: { at: "asc" } },
      documents: { orderBy: { createdAt: "desc" } },
      podSignature: { select: { id: true } },
      invoice: { select: { id: true } },
    },
  });

  const truckId = route?.truckId ?? driver.defaultTruckId;
  const [truck, trailer] = await Promise.all([
    truckId ? db.truck.findFirst({ where: { id: truckId, companyId: driver.companyId }, select: { id: true, unitNumber: true, odometer: true, odometerUpdatedAt: true, make: true, model: true } }) : null,
    route?.trailerId ? db.trailer.findFirst({ where: { id: route.trailerId, companyId: driver.companyId }, select: { id: true, unitNumber: true } }) : null,
  ]);

  return {
    truck,
    trailer,
    route: route
      ? {
          id: route.id,
          status: route.status,
          loadNumber: route.loadNumber,
          customer: route.customer?.name ?? route.brokerName,
          pickupDate: route.pickupDate?.toISOString().slice(0, 10) ?? null,
          origin: route.originLabel ?? `${route.originCity}, ${route.originState.trim()}`,
          destination: route.destinationLabel ?? `${route.destCity}, ${route.destState.trim()}`,
          originCoords: route.originCoords as { lat: number; lon: number } | null,
          destinationCoords: route.destinationCoords as { lat: number; lon: number } | null,
          stops: (Array.isArray(route.stops) ? route.stops : []) as { label: string; lat?: number; lon?: number }[],
          loadedMiles: num(route.loadedMiles),
          events: route.events.map((e) => ({ type: e.type, at: e.at.toISOString() })),
          // Rate Con e fatura mostram valores do frete: o motorista vê só o status deles
          documents: route.documents
            .filter((d) => d.kind !== "RATE_CON" && d.kind !== "INVOICE")
            .map((d) => ({ id: d.id, kind: d.kind, name: d.name, mime: d.mime, createdAt: d.createdAt.toISOString() })),
          docStatus: {
            RATE_CON: route.documents.some((d) => d.kind === "RATE_CON"),
            BOL: route.documents.some((d) => d.kind === "BOL"),
            POD: !!route.podSignature || route.documents.some((d) => d.kind === "POD"),
            INVOICE: !!route.invoice,
          },
          podSigned: !!route.podSignature,
        }
      : null,
  };
});

export type DriverContext = Awaited<ReturnType<typeof getDriverContext>>;

/**
 * Cargas do dia do motorista, na ordem de execução: as já entregues hoje (feitas), a que
 * está em andamento e as próximas fechadas (inclusive atrasadas de dias anteriores).
 * A ativa é a mesma de getDriverContext: em trânsito primeiro, senão a próxima fechada.
 */
export async function listDayLoads(driver: DriverSession) {
  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const endOfDay = new Date(startOfDay.getTime() + 86_400_000);
  const rows = await db.route.findMany({
    where: {
      companyId: driver.companyId,
      driverId: driver.id,
      OR: [
        { status: "IN_TRANSIT" },
        { status: "BOOKED", OR: [{ pickupDate: { lt: endOfDay } }, { pickupDate: null }] },
        { status: { in: ["DELIVERED", "INVOICED", "PAID"] }, deliveryDate: { gte: startOfDay, lt: endOfDay } },
      ],
    },
    include: { customer: { select: { name: true } } },
    orderBy: [{ pickupDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 12,
  });
  const rank = (s: string) => (s === "IN_TRANSIT" ? 1 : s === "BOOKED" ? 2 : 0);
  return [...rows]
    .sort((a, b) => rank(a.status) - rank(b.status))
    .map((r) => ({
      id: r.id,
      status: r.status,
      done: rank(r.status) === 0,
      customer: r.customer?.name ?? r.brokerName,
      loadNumber: r.loadNumber,
      origin: r.originLabel ?? `${r.originCity}, ${r.originState.trim()}`,
      destination: r.destinationLabel ?? `${r.destCity}, ${r.destState.trim()}`,
    }));
}
export type DayLoad = Awaited<ReturnType<typeof listDayLoads>>[number];

export async function listDriverExpenses(driver: DriverSession) {
  const rows = await db.driverExpense.findMany({ where: { driverId: driver.id }, orderBy: { createdAt: "desc" }, take: 30 });
  return rows.map((e) => ({
    id: e.id,
    status: e.status,
    paidBy: e.paidBy,
    amount: e.amount === null ? null : num(e.amount),
    vendor: e.vendor,
    date: e.date?.toISOString().slice(0, 10) ?? null,
    category: e.category,
    rejectionReason: e.rejectionReason,
    createdAt: e.createdAt.toISOString(),
  }));
}

export async function listDriverLogs(driver: DriverSession) {
  const rows = await db.driverLog.findMany({ where: { driverId: driver.id }, orderBy: { at: "desc" }, take: 10 });
  return rows.map((l) => ({ id: l.id, type: l.type, odometer: l.odometer, state: l.state?.trim() ?? null, at: l.at.toISOString() }));
}

export async function listDriverInspections(driver: DriverSession) {
  const rows = await db.dvirInspection.findMany({
    where: { driverId: driver.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    include: { truck: { select: { unitNumber: true } } },
  });
  return rows.map((r) => ({ id: r.id, kind: r.kind, hasDefects: r.hasDefects, resolved: !!r.resolvedAt, truck: r.truck?.unitNumber ?? null, createdAt: r.createdAt.toISOString() }));
}

/** Documentos ativos do caminhão e do trailer que o motorista dirige agora. */
export async function listGloveboxDocuments(companyId: string, truckId: string | null, trailerId: string | null) {
  if (!truckId && !trailerId) return [];
  const rows = await db.vehicleDocument.findMany({
    where: {
      companyId,
      active: true,
      OR: [...(truckId ? [{ truckId }] : []), ...(trailerId ? [{ trailerId }] : [])],
    },
    include: { truck: { select: { unitNumber: true } }, trailer: { select: { unitNumber: true } } },
    orderBy: [{ type: "asc" }, { createdAt: "desc" }],
  });
  return rows.map((d) => ({
    id: d.id,
    type: d.type,
    name: d.name,
    mime: d.mime,
    expiresAt: d.expiresAt?.toISOString().slice(0, 10) ?? null,
    vehicle: d.truck ? `Truck ${d.truck.unitNumber}` : d.trailer ? `Trailer ${d.trailer.unitNumber}` : "",
  }));
}

export { dwellFor };
