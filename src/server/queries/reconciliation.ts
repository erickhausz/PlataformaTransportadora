import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { dwellFor, type Dwell } from "@/lib/detention";

const DAY = 86_400_000;

/** Contador do menu: gastos aguardando conciliação + defeitos de DVIR em aberto. */
export async function countOfficeAlerts(companyId: string, { finance }: { finance: boolean }) {
  const [expenses, defects] = await Promise.all([
    finance ? db.driverExpense.count({ where: { companyId, status: "PENDING_REVIEW" } }) : 0,
    db.dvirInspection.count({ where: { companyId, hasDefects: true, resolvedAt: null } }),
  ]);
  return expenses + defects;
}

export async function listExpensesForReview(companyId: string) {
  const [pending, recent, cards] = await Promise.all([
    db.driverExpense.findMany({
      where: { companyId, status: "PENDING_REVIEW" },
      include: { driver: { select: { firstName: true, lastName: true } }, truck: { select: { id: true, unitNumber: true } }, route: { select: { loadNumber: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.driverExpense.findMany({
      where: { companyId, status: { not: "PENDING_REVIEW" }, reviewedAt: { gte: new Date(Date.now() - 30 * DAY) } },
      include: { driver: { select: { firstName: true, lastName: true } } },
      orderBy: { reviewedAt: "desc" },
      take: 15,
    }),
    db.paymentCard.findMany({ where: { companyId, last4: { not: null } }, select: { name: true, last4: true } }),
  ]);
  const cardByLast4 = new Map(cards.map((c) => [c.last4!.trim(), c.name]));
  // Notas que vieram na mesma foto (uma linha por nota): "nota 1 de 2"
  const samePhoto = new Map<string, string[]>();
  for (const e of pending) samePhoto.set(e.receiptPath, [...(samePhoto.get(e.receiptPath) ?? []), e.id]);

  // Possível duplicidade: mesmo valor no mesmo dia (±1) já lançado ou enviado de novo pelo motorista
  const dupes = new Map<string, string>();
  for (const e of pending) {
    if (e.amount === null || !e.date) continue;
    const from = new Date(e.date.getTime() - DAY);
    const to = new Date(e.date.getTime() + DAY);
    const [tx, other] = await Promise.all([
      db.transaction.findFirst({ where: { companyId, type: "EXPENSE", amount: e.amount, date: { gte: from, lte: to }, status: { not: "VOID" } }, select: { description: true, date: true } }),
      db.driverExpense.findFirst({ where: { companyId, id: { not: e.id }, amount: e.amount, date: { gte: from, lte: to }, status: { not: "REJECTED" } }, select: { vendor: true, date: true } }),
    ]);
    const hit = tx ? `${tx.description} · ${tx.date.toISOString().slice(0, 10)}` : other ? `${other.vendor ?? "—"} · ${other.date?.toISOString().slice(0, 10) ?? ""}` : null;
    if (hit) dupes.set(e.id, hit);
  }
  const dto = (e: (typeof pending)[number]) => ({
    id: e.id,
    driverName: `${e.driver.firstName} ${e.driver.lastName}`,
    truckId: e.truck?.id ?? e.truckId,
    truckUnit: e.truck?.unitNumber ?? null,
    loadNumber: e.route?.loadNumber ?? null,
    paidBy: e.paidBy,
    receiptName: e.receiptName,
    receiptMime: e.receiptMime,
    amount: e.amount === null ? null : num(e.amount),
    date: e.date?.toISOString().slice(0, 10) ?? null,
    vendor: e.vendor,
    category: e.category,
    state: e.state?.trim() ?? null,
    gallons: e.gallons === null ? null : num(e.gallons),
    pricePerGallon: e.pricePerGallon === null ? null : num(e.pricePerGallon),
    note: e.note,
    summary: (e.scan as { summary?: string } | null)?.summary ?? null,
    confidence: (e.scan as { confidence?: number } | null)?.confidence ?? null,
    ...cardHints(e.scan as ScanHints | null, cardByLast4),
    duplicateOf: dupes.get(e.id) ?? null,
    scannedOdometer: (e.scan as { odometer?: number | null } | null)?.odometer ?? null,
    photoPart: (samePhoto.get(e.receiptPath)?.length ?? 1) > 1 ? { n: samePhoto.get(e.receiptPath)!.indexOf(e.id) + 1, total: samePhoto.get(e.receiptPath)!.length } : null,
    createdAt: e.createdAt.toISOString(),
  });
  return {
    pending: pending.map(dto),
    recent: recent.map((e) => ({
      id: e.id,
      status: e.status,
      driverName: `${e.driver.firstName} ${e.driver.lastName}`,
      amount: e.amount === null ? null : num(e.amount),
      vendor: e.vendor,
      rejectionReason: e.rejectionReason,
      reviewedAt: e.reviewedAt!.toISOString(),
      autoApproved: e.autoApproved,
    })),
  };
}
export type ReviewExpense = Awaited<ReturnType<typeof listExpensesForReview>>["pending"][number];

/** Cargas dos últimos 30 dias com espera acima de 2 h na coleta ou na entrega. */
export async function listDetention(companyId: string) {
  const routes = await db.route.findMany({
    where: { companyId, events: { some: { at: { gte: new Date(Date.now() - 30 * DAY) } } } },
    include: {
      events: { orderBy: { at: "asc" } },
      customer: { select: { name: true } },
      driver: { select: { firstName: true, lastName: true } },
      truck: { select: { unitNumber: true } },
    },
    orderBy: { pickupDate: "desc" },
  });
  return routes.flatMap((r) => {
    const stops = [dwellFor(r.events, "PICKUP"), dwellFor(r.events, "DELIVERY")].filter((d): d is Dwell => !!d && d.eligible);
    if (stops.length === 0) return [];
    const ev = (t: string) => r.events.find((e) => e.type === t);
    return [
      {
        routeId: r.id,
        loadNumber: r.loadNumber,
        customer: r.customer?.name ?? r.brokerName,
        lane: `${r.originCity}, ${r.originState.trim()} → ${r.destCity}, ${r.destState.trim()}`,
        driver: r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : null,
        truck: r.truck.unitNumber,
        detentionBilled: num(r.detentionLayover) > 0,
        stops: stops.map((s) => {
          const inEv = ev(`${s.stop}_CHECK_IN`);
          return { ...s, lat: inEv?.lat ?? null, lon: inEv?.lon ?? null };
        }),
      },
    ];
  });
}

export async function listOpenDefects(companyId: string) {
  const rows = await db.dvirInspection.findMany({
    where: { companyId, hasDefects: true, resolvedAt: null },
    include: { driver: { select: { firstName: true, lastName: true } }, truck: { select: { id: true, unitNumber: true } }, trailer: { select: { unitNumber: true } } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    driver: `${r.driver.firstName} ${r.driver.lastName}`,
    truckId: r.truck?.id ?? null,
    truck: r.truck?.unitNumber ?? null,
    trailer: r.trailer?.unitNumber ?? null,
    defects: Object.entries(r.items as Record<string, string>)
      .filter(([, v]) => v === "DEFECT")
      .map(([k]) => k),
    notes: r.notes,
    photos: r.photoPaths.length,
    odometer: r.odometer,
    createdAt: r.createdAt.toISOString(),
    inShopAt: r.inShopAt?.toISOString() ?? null,
  }));
}

type ScanHints = { cardLast4?: string | null; paymentType?: string | null; fuelType?: string | null };

/**
 * Pistas para a conciliação lidas do recibo. O final do cartão comparado com os cartões
 * cadastrados diz se o gasto foi no cartão da empresa ou no cartão pessoal do motorista
 * (que vira reembolso). Recibo sem final de cartão (dinheiro, foto cortada) fica sem pista.
 */
function cardHints(scan: ScanHints | null, cardByLast4: Map<string, string>) {
  const last4 = scan?.cardLast4 ?? null;
  const companyCard = last4 ? (cardByLast4.get(last4) ?? null) : null;
  return {
    cardLast4: last4,
    paymentType: scan?.paymentType ?? null,
    fuelType: scan?.fuelType ?? null,
    companyCard,
    suggestedPaidBy: !last4 ? null : companyCard ? ("COMPANY_CARD" as const) : ("DRIVER" as const),
  };
}

/**
 * Para ligar uma nota de oficina/pneus à manutenção: planos preventivos e defeitos de DVIR
 * em aberto de cada caminhão (a tela mostra só os do caminhão escolhido).
 */
export async function listMaintenanceLinks(companyId: string) {
  const [plans, defects] = await Promise.all([
    db.maintenanceSchedule.findMany({ where: { companyId, active: true }, select: { id: true, truckId: true, name: true }, orderBy: { name: "asc" } }),
    db.dvirInspection.findMany({
      where: { companyId, hasDefects: true, resolvedAt: null },
      select: { id: true, truckId: true, notes: true, createdAt: true, inShopAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return {
    plans: plans.map((p) => ({ id: p.id, truckId: p.truckId, name: p.name })),
    defects: defects
      .filter((d) => d.truckId)
      .map((d) => ({ id: d.id, truckId: d.truckId!, label: `${d.createdAt.toISOString().slice(0, 10)} · ${(d.notes ?? "").slice(0, 60)}`, inShop: !!d.inShopAt })),
  };
}
export type MaintenanceLinks = Awaited<ReturnType<typeof listMaintenanceLinks>>;
