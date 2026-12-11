import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { dwellFor } from "@/lib/detention";
import { worstLevel, BLOCKING_DRIVER_FIELDS, type ComplianceLevel } from "@/lib/compliance";
import { ACCESSORIALS } from "@/server/proposal/text";
import { listComplianceItems } from "./compliance";

export type DispatchColumn = "AVAILABLE" | "TO_PICKUP" | "IN_TRANSIT" | "DELIVERED" | "OUT_OF_SERVICE";

type Docs = { RATE_CON: boolean; BOL: boolean; POD: boolean };

export type LoadCard = {
  type: "load";
  column: "TO_PICKUP" | "IN_TRANSIT" | "DELIVERED";
  routeId: string;
  truckId: string;
  truck: string;
  driver: string | null;
  driverCompliance: ComplianceLevel;
  driverBlocked: boolean;
  truckCompliance: ComplianceLevel;
  customer: string | null;
  loadNumber: string | null;
  origin: string;
  destination: string;
  gross: number;
  rpm: number;
  docs: Docs;
  pickupDate: string | null;
  atPickup: boolean;
  /** Progresso estimado da viagem (0–1) pelo tempo desde a saída da coleta. */
  progress: number | null;
  eta: string | null;
  late: boolean;
  hasInvoice: boolean;
  invoiceSuggestion: { detention: number; lumper: number };
};

export type TruckCard = {
  type: "truck";
  column: "AVAILABLE" | "OUT_OF_SERVICE";
  truckId: string;
  truck: string;
  driverId: string | null;
  driver: string | null;
  driverCompliance: ComplianceLevel;
  driverBlocked: boolean;
  truckCompliance: ComplianceLevel;
  lastCity: string | null;
  idleSince: string | null;
  /** Horas parado desde a última entrega (calculado no servidor). */
  idleHours: number | null;
  reason: "IN_SHOP" | "DVIR_DEFECT" | null;
  defectNote: string | null;
};

export type DispatchCard = LoadCard | TruckCard;

const HOUR = 3_600_000;

/**
 * Quadro de despacho: cada carga ativa e cada caminhão parado viram um card numa das 5 colunas.
 * - Indo para coleta: carga fechada (BOOKED) até sair da coleta;
 * - Em trânsito: saiu da coleta (IN_TRANSIT);
 * - Entregue: entregue e ainda sem fatura;
 * - Livre: caminhão ativo sem carga em trânsito nem coleta até amanhã;
 * - Fora de operação: caminhão na oficina ou com defeito de DVIR em aberto.
 */
export async function getDispatchBoard(companyId: string, now = new Date()) {
  const horizon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2));
  const [trucks, routes, defects, lastDeliveries, compliance] = await Promise.all([
    db.truck.findMany({
      where: { companyId, status: { in: ["ACTIVE", "IN_SHOP"] } },
      include: { defaultDrivers: { where: { active: true }, select: { id: true, firstName: true, lastName: true }, take: 1 } },
      orderBy: { unitNumber: "asc" },
    }),
    db.route.findMany({
      where: { companyId, OR: [{ status: { in: ["BOOKED", "IN_TRANSIT"] } }, { status: "DELIVERED", invoice: null }] },
      include: {
        truck: { select: { unitNumber: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
        customer: { select: { name: true } },
        events: { select: { type: true, at: true } },
        documents: { select: { kind: true } },
        podSignature: { select: { id: true } },
        invoice: { select: { id: true } },
      },
      orderBy: [{ pickupDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
    db.dvirInspection.findMany({ where: { companyId, hasDefects: true, resolvedAt: null }, select: { truckId: true, notes: true }, orderBy: { createdAt: "desc" } }),
    db.route.findMany({
      where: { companyId, status: { in: ["DELIVERED", "INVOICED", "PAID"] } },
      orderBy: [{ deliveryDate: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      distinct: ["truckId"],
      select: { truckId: true, destCity: true, destState: true, deliveryDate: true, updatedAt: true },
    }),
    listComplianceItems(companyId, now),
  ]);

  const levelsOf = (kind: "driver" | "truck", id: string | null | undefined) => (id ? compliance.filter((c) => c.kind === kind && c.id === id) : []);
  const driverStatus = (id: string | null | undefined) => {
    const items = levelsOf("driver", id);
    return {
      driverCompliance: worstLevel(items.map((i) => i.level)),
      // CDL ou exame médico vencido: não pode dirigir
      driverBlocked: items.some((i) => BLOCKING_DRIVER_FIELDS.has(i.field) && i.days !== null && i.days < 0),
    };
  };
  const truckStatus = (id: string) => worstLevel(levelsOf("truck", id).map((i) => i.level));

  const cards: DispatchCard[] = [];
  const busy = new Set<string>();

  for (const r of routes) {
    const done = new Set(r.events.map((e) => e.type));
    const docs: Docs = {
      RATE_CON: r.documents.some((d) => d.kind === "RATE_CON"),
      BOL: r.documents.some((d) => d.kind === "BOL"),
      POD: !!r.podSignature || r.documents.some((d) => d.kind === "POD"),
    };
    const column = r.status === "DELIVERED" ? "DELIVERED" : r.status === "IN_TRANSIT" ? "IN_TRANSIT" : "TO_PICKUP";
    if (column !== "DELIVERED" && (r.status === "IN_TRANSIT" || !r.pickupDate || r.pickupDate < horizon)) busy.add(r.truckId);

    // Previsão: saída da coleta + tempo de direção (ou dias estimados), com 11 h/dia de HOS
    const left = r.events.find((e) => e.type === "PICKUP_CHECK_OUT")?.at ?? null;
    const driveHours = r.estimatedDriveHours !== null ? num(r.estimatedDriveHours) : num(r.estimatedDays) * 11;
    const tripMs = Math.max(1, (driveHours / 11) * 24 * HOUR);
    const eta = left ? new Date(left.getTime() + tripMs) : null;
    const progress = column === "IN_TRANSIT" && left ? Math.min(0.97, Math.max(0.03, (now.getTime() - left.getTime()) / tripMs)) : null;
    const late = column === "IN_TRANSIT" ? !!eta && eta < now : column === "TO_PICKUP" ? !!r.pickupDate && r.pickupDate.getTime() + 12 * HOUR < now.getTime() && !done.has("PICKUP_CHECK_IN") : false;
    const billable = (["PICKUP", "DELIVERY"] as const).reduce((s, st) => s + (dwellFor(r.events, st)?.billableMinutes ?? 0), 0);

    cards.push({
      type: "load",
      column,
      routeId: r.id,
      truckId: r.truckId,
      truck: r.truck.unitNumber,
      driver: r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : null,
      ...driverStatus(r.driver?.id),
      truckCompliance: truckStatus(r.truckId),
      customer: r.customer?.name ?? r.brokerName,
      loadNumber: r.loadNumber,
      origin: r.originLabel ?? `${r.originCity}, ${r.originState.trim()}`,
      destination: r.destinationLabel ?? `${r.destCity}, ${r.destState.trim()}`,
      gross: num(r.grossRate),
      rpm: num(r.grossRpm),
      docs,
      pickupDate: r.pickupDate?.toISOString() ?? null,
      atPickup: done.has("PICKUP_CHECK_IN") && !done.has("PICKUP_CHECK_OUT"),
      progress,
      eta: eta?.toISOString() ?? null,
      late,
      hasInvoice: !!r.invoice,
      invoiceSuggestion: { detention: Math.round((billable / 60) * ACCESSORIALS.detentionPerHour * 100) / 100, lumper: num(r.lumperFees) },
    });
  }

  const lastByTruck = new Map(lastDeliveries.map((l) => [l.truckId, l]));
  const defectByTruck = new Map<string, string | null>();
  for (const d of defects) if (d.truckId && !defectByTruck.has(d.truckId)) defectByTruck.set(d.truckId, d.notes);

  for (const t of trucks) {
    const defect = defectByTruck.has(t.id);
    const outOfService = t.status === "IN_SHOP" || defect;
    if (!outOfService && busy.has(t.id)) continue;
    const last = lastByTruck.get(t.id);
    const drv = t.defaultDrivers[0] ?? null;
    cards.push({
      type: "truck",
      column: outOfService ? "OUT_OF_SERVICE" : "AVAILABLE",
      truckId: t.id,
      truck: t.unitNumber,
      driverId: drv?.id ?? null,
      driver: drv ? `${drv.firstName} ${drv.lastName}` : null,
      ...driverStatus(drv?.id),
      truckCompliance: truckStatus(t.id),
      lastCity: last ? `${last.destCity}, ${last.destState.trim()}` : null,
      idleSince: last ? (last.deliveryDate ?? last.updatedAt).toISOString() : null,
      idleHours: last ? Math.max(0, Math.round((now.getTime() - (last.deliveryDate ?? last.updatedAt).getTime()) / HOUR)) : null,
      reason: t.status === "IN_SHOP" ? "IN_SHOP" : defect ? "DVIR_DEFECT" : null,
      defectNote: defectByTruck.get(t.id) ?? null,
    });
  }

  return { cards, alerts: compliance.filter((c) => c.level === "CRITICAL" || c.level === "WARNING").sort((a, b) => (a.days ?? 0) - (b.days ?? 0)) };
}
