"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { assertPermission } from "@/lib/session";
import { computeViability, estimateDays, estimateDaysFromHours, truckFixedMonthly, type ViabilityResult } from "@/lib/calc/route-viability";
import { getCompanyParams } from "@/server/queries/analyzer";
import { runAction, type ActionResult } from "@/server/action-utils";
import { Prisma, type RouteStatus, type TransactionCategory } from "@/generated/prisma/client";

const nonNeg = z.coerce.number().min(0).default(0);
const coords = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable().default(null);
const optionalLabel = z.string().trim().max(200).nullable().default(null);
const optionalHours = z.coerce.number().min(0).max(500).nullable().default(null);

const routeInputSchema = z.object({
  truckId: z.string().min(1),
  trailerId: z.string().nullable().default(null),
  driverId: z.string().nullable().default(null),
  originCity: z.string().trim().min(1),
  originState: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  destCity: z.string().trim().min(1),
  destState: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  loadNumber: z.string().trim().nullable().default(null),
  brokerName: z.string().trim().nullable().default(null),
  pickupDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  // Milhas com 1 casa decimal (vêm do roteador ou da edição manual)
  loadedMiles: z.coerce.number().positive().transform((v) => Math.round(v * 10) / 10),
  deadheadMiles: z.coerce.number().min(0).default(0).transform((v) => Math.round(v * 10) / 10),
  currentLocation: optionalLabel,
  currentCoords: coords,
  originLabel: optionalLabel,
  originCoords: coords,
  destinationLabel: optionalLabel,
  destinationCoords: coords,
  estimatedDriveHours: optionalHours,
  deadheadDriveHours: optionalHours,
  routingProvider: z.enum(["ors-hgv", "osrm"]).nullable().default(null),
  customerId: z.string().nullable().default(null),
  laneTemplateId: z.string().nullable().default(null),
  stops: z
    .array(
      z.object({
        label: z.string().trim().max(200),
        city: z.string().trim().max(120),
        state: z.string().trim().max(2),
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
      }),
    )
    .max(8)
    .default([]),
  grossRate: z.coerce.number().positive(),
  dieselPrice: z.coerce.number().positive(),
  estimatedDays: z.coerce.number().positive(),
  reeferHours: nonNeg,
  tolls: nonNeg,
  portFees: nonNeg,
  lumperFees: nonNeg,
  detentionLayover: nonNeg,
  escortPermits: nonNeg,
  otherCosts: nonNeg,
  dispatchFeePct: z.coerce.number().min(0).max(100).default(0),
  factoringFeePct: z.coerce.number().min(0).max(100).default(0),
  notes: z.string().trim().nullable().default(null),
});

export type RouteInput = z.input<typeof routeInputSchema>;
type ParsedRoute = z.output<typeof routeInputSchema>;

/**
 * Calcula a análise da carga no servidor (com os cadastros atuais) e devolve os campos
 * da rota prontos para gravar. Usado pela calculadora, pela geração da semana e ao
 * trocar caminhão/motorista na programação.
 */
async function buildRouteData(companyId: string, d: ParsedRoute) {
  const [truck, trailer, driver, company, customer] = await Promise.all([
    db.truck.findFirst({ where: { id: d.truckId, companyId } }),
    d.trailerId ? db.trailer.findFirst({ where: { id: d.trailerId, companyId } }) : null,
    d.driverId ? db.driver.findFirst({ where: { id: d.driverId, companyId } }) : null,
    getCompanyParams(companyId),
    d.customerId ? db.customer.findFirst({ where: { id: d.customerId, companyId }, select: { id: true, name: true } }) : null,
  ]);
  if (!truck || (d.trailerId && !trailer) || (d.driverId && !driver) || (d.customerId && !customer)) return null;

  const truckParams = {
    mpg: num(truck.mpg),
    maintenanceReservePerMile: num(truck.maintenanceReservePerMile),
    fixedMonthly: truckFixedMonthly({
      truckPaymentMonthly: num(truck.truckPaymentMonthly),
      primaryInsuranceMonthly: num(truck.primaryInsuranceMonthly),
      cargoInsuranceMonthly: num(truck.cargoInsuranceMonthly),
      eldMonthly: num(truck.eldMonthly),
      irpMonthly: num(truck.irpMonthly),
      ucrMonthly: num(truck.ucrMonthly),
      hvut2290Monthly: num(truck.hvut2290Monthly),
      otherFixedMonthly: num(truck.otherFixedMonthly),
    }),
  };
  const result = computeViability(
    d,
    truckParams,
    trailer
      ? { monthlyPayment: num(trailer.monthlyPayment), reeferGallonsPerHour: trailer.reeferGallonsPerHour === null ? null : num(trailer.reeferGallonsPerHour) }
      : null,
    driver
      ? {
          payModel: driver.payModel,
          payPerLoadedMile: driver.payPerLoadedMile === null ? null : num(driver.payPerLoadedMile),
          payPerEmptyMile: driver.payPerEmptyMile === null ? null : num(driver.payPerEmptyMile),
          payPercentOfGross: driver.payPercentOfGross === null ? null : num(driver.payPercentOfGross),
          payFlatAmount: driver.payFlatAmount === null ? null : num(driver.payFlatAmount),
        }
      : null,
    company,
  );

  return {
    truckId: truck.id,
    trailerId: trailer?.id ?? null,
    driverId: driver?.id ?? null,
    customerId: customer?.id ?? null,
    laneTemplateId: d.laneTemplateId,
    loadNumber: d.loadNumber || null,
    // Com cliente cadastrado, o nome dele é o broker da carga
    brokerName: customer?.name ?? (d.brokerName || null),
    originCity: d.originCity,
    originState: d.originState,
    destCity: d.destCity,
    destState: d.destState,
    pickupDate: d.pickupDate ? new Date(`${d.pickupDate}T12:00:00.000Z`) : null,
    estimatedDays: d.estimatedDays,
    loadedMiles: d.loadedMiles,
    deadheadMiles: d.deadheadMiles,
    currentLocation: d.currentCoords ? d.currentLocation : null,
    currentCoords: d.currentCoords ?? Prisma.DbNull,
    originLabel: d.originLabel,
    originCoords: d.originCoords ?? Prisma.DbNull,
    destinationLabel: d.destinationLabel,
    destinationCoords: d.destinationCoords ?? Prisma.DbNull,
    stops: d.stops.length ? d.stops : Prisma.DbNull,
    estimatedDriveHours: d.estimatedDriveHours,
    deadheadDriveHours: d.deadheadDriveHours,
    routingProvider: d.routingProvider,
    grossRate: d.grossRate,
    dieselPricePerGallon: d.dieselPrice,
    mpgSnapshot: truckParams.mpg,
    reeferHours: trailer?.reeferGallonsPerHour ? d.reeferHours : 0,
    tolls: d.tolls,
    portFees: d.portFees,
    lumperFees: d.lumperFees,
    detentionLayover: d.detentionLayover,
    escortPermits: d.escortPermits,
    otherCosts: d.otherCosts,
    dispatchFeePct: d.dispatchFeePct,
    factoringFeePct: d.factoringFeePct,
    notes: d.notes || null,
    ...snapshot(result),
  };
}


/**
 * Salva a simulação. O resultado é RECALCULADO no servidor com os cadastros atuais
 * (o cliente só envia os inputs), e gravado como snapshot na rota.
 */
export async function saveRoute(input: RouteInput, book: boolean, mode?: "DRAFT" | "PLANNED"): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const parsed = routeInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "analyzer.invalid" };
    const d = parsed.data;

    const built = await buildRouteData(user.companyId, d);
    if (!built) return { ok: false, error: "analyzer.invalid" };
    const status = book ? "BOOKED" : (mode ?? "DRAFT");

    const route = await db.$transaction(async (tx) => {
      const created = await tx.route.create({
        data: {
          ...built,
          companyId: user.companyId,
          createdById: user.id,
          status,
          approvedAt: book ? new Date() : null,
        },
      });
      if (book) await createProjectedEntries(tx, created.id, user.id);
      return created;
    });

    revalidatePath("/routes");
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true, data: { id: route.id } };
  });
}

function snapshot(r: ViabilityResult) {
  return {
    fuelGallons: r.fuelGallons,
    fuelCost: r.fuelCost,
    reeferFuelCost: r.reeferFuelCost,
    driverPay: r.driverPay,
    maintenanceCost: r.maintenanceCost,
    fixedCostShare: r.fixedCostShare,
    dispatchFee: r.dispatchFee,
    factoringFee: r.factoringFee,
    totalCost: r.totalCost,
    netProfit: r.netProfit,
    marginPct: r.marginPct,
    grossRpm: r.grossRpm,
    realRpm: r.realRpm,
    cpm: r.cpm,
    viability: r.viability,
  };
}

/**
 * Lançamentos previstos de uma carga fechada: receita do frete + custos diretos da viagem.
 * Custos fixos rateados e reserva de manutenção NÃO são lançados: os fixos entram pelas
 * despesas recorrentes e a manutenção pelos reparos reais, evitando contar duas vezes.
 */
async function createProjectedEntries(tx: Prisma.TransactionClient, routeId: string, userId: string) {
  const r = await tx.route.findUniqueOrThrow({ where: { id: routeId } });
  // Prazo de pagamento do cliente cadastrado (padrão 30 dias)
  const terms = r.customerId
    ? (await tx.customer.findUnique({ where: { id: r.customerId }, select: { paymentTermsDays: true } }))?.paymentTermsDays
    : null;
  const lane = `${r.originCity}, ${r.originState.trim()} → ${r.destCity}, ${r.destState.trim()}`;
  const date = r.pickupDate ?? new Date();
  const base = {
    companyId: r.companyId,
    routeId: r.id,
    truckId: r.truckId,
    trailerId: r.trailerId,
    driverId: r.driverId,
    createdById: userId,
    status: "PROJECTED" as const,
    date,
  };

  const lines: { category: TransactionCategory; amount: number; description: string; gallons?: number }[] = [
    { category: "FUEL", amount: num(r.fuelCost) + num(r.reeferFuelCost), description: `Diesel · ${lane}`, gallons: num(r.fuelGallons) },
    { category: "DRIVER_PAYROLL", amount: num(r.driverPay), description: `Driver pay · ${lane}` },
    { category: "TOLLS", amount: num(r.tolls), description: `Tolls · ${lane}` },
    { category: "PORT_TERMINAL_FEES", amount: num(r.portFees), description: `Port fees · ${lane}` },
    { category: "LUMPER_FEES", amount: num(r.lumperFees), description: `Lumper · ${lane}` },
    { category: "DETENTION_LAYOVER", amount: num(r.detentionLayover), description: `Detention/layover · ${lane}` },
    { category: "ESCORT_PERMITS", amount: num(r.escortPermits), description: `Escort/permits · ${lane}` },
    { category: "OTHER_EXPENSE", amount: num(r.otherCosts), description: `Other load costs · ${lane}` },
    { category: "DISPATCH_FEES", amount: num(r.dispatchFee), description: `Dispatch fee · ${lane}` },
    { category: "FACTORING_FEES", amount: num(r.factoringFee), description: `Factoring fee · ${lane}` },
  ];

  await tx.transaction.createMany({
    data: [
      {
        ...base,
        type: "INCOME",
        category: "FREIGHT_REVENUE",
        amount: r.grossRate,
        description: `Freight · ${lane}${r.loadNumber ? ` · #${r.loadNumber}` : ""}`,
        vendor: r.brokerName,
        reference: r.loadNumber,
        channel: num(r.factoringFeePct) > 0 ? "FACTORING" : "DIRECT",
        // Broker paga em ~30 dias da entrega; com factoring o adiantamento sai em ~2 dias
        dueDate: addDaysUtc(r.deliveryDate ?? date, num(r.factoringFeePct) > 0 ? 2 : (terms ?? 30)),
      },
      ...lines
        .filter((l) => l.amount > 0)
        .map((l) => ({
          ...base,
          type: "EXPENSE" as const,
          category: l.category,
          amount: Math.round(l.amount * 100) / 100,
          description: l.description,
          gallons: l.gallons ?? null,
          // Motorista só é vinculado à própria folha, para não poluir filtros por motorista
          driverId: l.category === "DRIVER_PAYROLL" ? r.driverId : null,
          dueDate: date,
        })),
    ],
  });
}

// Status que ainda não geram lançamentos no financeiro
const NO_ENTRIES = new Set<RouteStatus>(["PLANNED", "DRAFT", "CANCELLED"]);

function addDaysUtc(d: Date, days: number) {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

const ROUTE_STATUSES = ["PLANNED", "DRAFT", "BOOKED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID", "CANCELLED"] as const;

/**
 * Muda o status da carga e sincroniza o financeiro (regime de competência):
 * - DRAFT → qualquer status ativo: cria os lançamentos previstos;
 * - DELIVERED/INVOICED/PAID: a receita foi ganha na entrega, então os previstos viram realizados;
 * - PAID: registra também a data de recebimento da receita (caixa);
 * - CANCELLED: anula os previstos (realizados são mantidos para auditoria).
 */
export async function updateRouteStatus(id: string, status: RouteStatus): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    if (!(ROUTE_STATUSES as readonly string[]).includes(status)) return { ok: false, error: "validation.invalid" };

    const route = await db.route.findFirst({ where: { id, companyId: user.companyId } });
    if (!route) return { ok: false, error: "validation.invalid" };

    await db.$transaction(async (tx) => {
      await tx.route.update({
        where: { id },
        data: { status, approvedAt: route.approvedAt ?? (!NO_ENTRIES.has(status) ? new Date() : null) },
      });

      const hasEntries = (await tx.transaction.count({ where: { routeId: id } })) > 0;
      if (!NO_ENTRIES.has(status) && !hasEntries) {
        await createProjectedEntries(tx, id, user.id);
      }
      if (status === "DELIVERED" || status === "INVOICED" || status === "PAID") {
        await tx.transaction.updateMany({ where: { routeId: id, status: "PROJECTED" }, data: { status: "CONFIRMED" } });
      }
      if (status === "PAID") {
        await tx.transaction.updateMany({ where: { routeId: id, type: "INCOME", paidAt: null }, data: { paidAt: new Date() } });
      }
      if (status === "CANCELLED") {
        await tx.transaction.updateMany({ where: { routeId: id, status: "PROJECTED" }, data: { status: "VOID" } });
      }
      // Voltar uma carga cancelada para ativa reabre os lançamentos anulados
      if (route.status === "CANCELLED" && !NO_ENTRIES.has(status)) {
        await tx.transaction.updateMany({ where: { routeId: id, status: "VOID" }, data: { status: "PROJECTED" } });
      }
    });

    revalidatePath("/routes");
    revalidatePath("/dashboard");
    revalidatePath("/finance", "layout");
    return { ok: true };
  });
}

/** Exclui uma carga e apenas os lançamentos ainda não realizados. */
export async function deleteRoute(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const route = await db.route.findFirst({ where: { id, companyId: user.companyId } });
    if (!route) return { ok: false, error: "validation.invalid" };
    await db.$transaction([
      db.transaction.deleteMany({ where: { routeId: id, status: { in: ["PROJECTED", "VOID"] } } }),
      db.route.delete({ where: { id } }),
    ]);
    revalidatePath("/routes");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}

// ─── Programação da semana ──────────────────────────────────────

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Converte uma rota fixa + data em entrada da calculadora (mesmos campos da tela). */
async function laneToInput(companyId: string, laneId: string, date: string, override: { truckId?: string | null; driverId?: string | null; trailerId?: string | null } = {}) {
  const lane = await db.laneTemplate.findFirst({ where: { id: laneId, companyId }, include: { customer: true } });
  if (!lane) return null;
  const truckId = override.truckId ?? lane.defaultTruckId;
  if (!truckId) return { lane, input: null };
  const [company, diesel] = await Promise.all([
    getCompanyParams(companyId),
    db.dieselPrice.findFirst({ where: { companyId }, orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }] }),
  ]);
  const hours = lane.estimatedDriveHours === null ? null : num(lane.estimatedDriveHours);
  const miles = num(lane.loadedMiles) + num(lane.deadheadMiles);
  const input: RouteInput = {
    truckId,
    trailerId: override.trailerId !== undefined ? override.trailerId : lane.defaultTrailerId,
    driverId: override.driverId !== undefined ? override.driverId : lane.defaultDriverId,
    customerId: lane.customerId,
    laneTemplateId: lane.id,
    originCity: lane.originCity,
    originState: lane.originState.trim(),
    destCity: lane.destCity,
    destState: lane.destState.trim(),
    originLabel: lane.originLabel,
    originCoords: (lane.originCoords as { lat: number; lon: number } | null) ?? null,
    destinationLabel: lane.destinationLabel,
    destinationCoords: (lane.destinationCoords as { lat: number; lon: number } | null) ?? null,
    stops: (Array.isArray(lane.stops) ? lane.stops : []) as RouteInput["stops"],
    pickupDate: date,
    loadedMiles: num(lane.loadedMiles),
    deadheadMiles: num(lane.deadheadMiles),
    estimatedDriveHours: hours,
    grossRate: num(lane.grossRate),
    dieselPrice: diesel ? num(diesel.pricePerGallon) : 3.8,
    // Mesma regra da calculadora: horas de direção a 11 h/dia, senão milhas/dia
    estimatedDays: hours ? estimateDaysFromHours(hours) : estimateDays(miles, company.avgMilesPerDay),
    tolls: num(lane.tolls),
    portFees: num(lane.portFees),
    lumperFees: num(lane.lumperFees),
    otherCosts: num(lane.otherCosts),
    factoringFeePct: num(lane.customer.defaultFactoringPct),
    dispatchFeePct: company.defaultDispatchPct,
  };
  return { lane, input };
}

/**
 * Gera as cargas programadas da semana a partir das rotas fixas ativas.
 * Idempotente: não duplica a carga de uma rota fixa no mesmo dia (unique laneTemplateId + data).
 */
export async function generateWeek(weekStart: string): Promise<ActionResult<{ created: number; skipped: number }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return { ok: false, error: "validation.invalid" };
    const start = new Date(`${weekStart}T00:00:00Z`);
    const lanes = await db.laneTemplate.findMany({ where: { companyId: user.companyId, active: true, customer: { active: true } } });

    let created = 0;
    let skipped = 0;
    for (let i = 0; i < 7; i++) {
      const day = new Date(start.getTime() + i * 86_400_000);
      const date = iso(day);
      for (const lane of lanes.filter((l) => l.weekdays.includes(day.getUTCDay()))) {
        const exists = await db.route.count({ where: { laneTemplateId: lane.id, pickupDate: new Date(`${date}T12:00:00.000Z`) } });
        if (exists) continue;
        const res = await laneToInput(user.companyId, lane.id, date);
        // Rota fixa sem caminhão padrão não pode ser calculada: fica para atribuir manualmente
        if (!res?.input) {
          skipped++;
          continue;
        }
        const parsed = routeInputSchema.safeParse(res.input);
        if (!parsed.success) {
          skipped++;
          continue;
        }
        const built = await buildRouteData(user.companyId, parsed.data);
        if (!built) {
          skipped++;
          continue;
        }
        await db.route.create({ data: { ...built, companyId: user.companyId, createdById: user.id, status: "PLANNED" } });
        created++;
      }
    }
    revalidatePath("/planner");
    revalidatePath("/routes");
    return { ok: true, data: { created, skipped } };
  });
}

/**
 * Troca caminhão, motorista, trailer ou dia de uma carga que ainda não saiu (programada,
 * rascunho ou fechada) e recalcula a análise (MPG, rateio e pagamento mudam com o
 * equipamento e o motorista). Em carga fechada, os lançamentos previstos são refeitos.
 */
/** Cargas que ainda podem ser remanejadas: depois que o caminhão sai, só pelo status. */
const EDITABLE_STATUSES = new Set(["PLANNED", "DRAFT", "BOOKED"]);

export async function reassignRoute(
  id: string,
  change: { truckId?: string; driverId?: string | null; trailerId?: string | null; pickupDate?: string },
): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const r = await db.route.findFirst({ where: { id, companyId: user.companyId } });
    if (!r || !EDITABLE_STATUSES.has(r.status)) return { ok: false, error: "routes.notEditable" };
    if (change.pickupDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(change.pickupDate)) return { ok: false, error: "validation.invalid" };

    const toNum = (v: unknown) => num(v as never);
    const input: RouteInput = {
      truckId: change.truckId ?? r.truckId,
      trailerId: change.trailerId !== undefined ? change.trailerId : r.trailerId,
      driverId: change.driverId !== undefined ? change.driverId : r.driverId,
      customerId: r.customerId,
      laneTemplateId: r.laneTemplateId,
      originCity: r.originCity,
      originState: r.originState.trim(),
      destCity: r.destCity,
      destState: r.destState.trim(),
      originLabel: r.originLabel,
      originCoords: (r.originCoords as { lat: number; lon: number } | null) ?? null,
      destinationLabel: r.destinationLabel,
      destinationCoords: (r.destinationCoords as { lat: number; lon: number } | null) ?? null,
      currentLocation: r.currentLocation,
      currentCoords: (r.currentCoords as { lat: number; lon: number } | null) ?? null,
      stops: (Array.isArray(r.stops) ? r.stops : []) as RouteInput["stops"],
      loadNumber: r.loadNumber,
      brokerName: r.brokerName,
      pickupDate: change.pickupDate ?? (r.pickupDate ? iso(r.pickupDate) : null),
      loadedMiles: toNum(r.loadedMiles),
      deadheadMiles: toNum(r.deadheadMiles),
      estimatedDriveHours: r.estimatedDriveHours === null ? null : toNum(r.estimatedDriveHours),
      deadheadDriveHours: r.deadheadDriveHours === null ? null : toNum(r.deadheadDriveHours),
      routingProvider: (r.routingProvider as "osrm" | "ors-hgv" | null) ?? null,
      grossRate: toNum(r.grossRate),
      dieselPrice: toNum(r.dieselPricePerGallon),
      estimatedDays: toNum(r.estimatedDays),
      reeferHours: toNum(r.reeferHours),
      tolls: toNum(r.tolls),
      portFees: toNum(r.portFees),
      lumperFees: toNum(r.lumperFees),
      detentionLayover: toNum(r.detentionLayover),
      escortPermits: toNum(r.escortPermits),
      otherCosts: toNum(r.otherCosts),
      dispatchFeePct: toNum(r.dispatchFeePct),
      factoringFeePct: toNum(r.factoringFeePct),
      notes: r.notes,
    };
    const parsed = routeInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const built = await buildRouteData(user.companyId, parsed.data);
    if (!built) return { ok: false, error: "validation.invalid" };
    await db.$transaction(async (tx) => {
      await tx.route.update({ where: { id }, data: built });
      // Carga fechada: os previstos refletem caminhão, data e custos antigos; refaz só os não realizados
      if (r.status === "BOOKED") {
        await tx.transaction.deleteMany({ where: { routeId: id, status: "PROJECTED" } });
        if (!(await tx.transaction.count({ where: { routeId: id } }))) await createProjectedEntries(tx, id, user.id);
      }
    });
    revalidatePath("/planner");
    revalidatePath("/routes");
    revalidatePath("/finance", "layout");
    return { ok: true };
  });
}

/** Programa uma rota fixa avulsa num dia específico (fora dos dias de costume). */
export async function planLaneOn(laneId: string, date: string, truckId?: string | null): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "validation.invalid" };
    const exists = await db.route.findFirst({ where: { laneTemplateId: laneId, pickupDate: new Date(`${date}T12:00:00.000Z`) }, select: { id: true } });
    if (exists) return { ok: false, error: "planner.alreadyPlanned" };
    const res = await laneToInput(user.companyId, laneId, date, { truckId });
    if (!res) return { ok: false, error: "validation.invalid" };
    if (!res.input) return { ok: false, error: "planner.needTruck" };
    const parsed = routeInputSchema.safeParse(res.input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const built = await buildRouteData(user.companyId, parsed.data);
    if (!built) return { ok: false, error: "validation.invalid" };
    const route = await db.route.create({ data: { ...built, companyId: user.companyId, createdById: user.id, status: "PLANNED" } });
    revalidatePath("/planner");
    return { ok: true, data: { id: route.id } };
  });
}

/** Confirma cargas programadas: viram "Fechada" e geram os lançamentos previstos. */
export async function confirmPlanned(ids: string[]): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const routes = await db.route.findMany({ where: { id: { in: ids }, companyId: user.companyId, status: "PLANNED" }, select: { id: true } });
    for (const r of routes) {
      await db.$transaction(async (tx) => {
        await tx.route.update({ where: { id: r.id }, data: { status: "BOOKED", approvedAt: new Date() } });
        await createProjectedEntries(tx, r.id, user.id);
      });
    }
    revalidatePath("/planner");
    revalidatePath("/routes");
    revalidatePath("/finance", "layout");
    return { ok: true, data: { count: routes.length } };
  });
}
