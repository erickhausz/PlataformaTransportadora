"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { assertPermission } from "@/lib/session";
import { computeViability, truckFixedMonthly, type ViabilityResult } from "@/lib/calc/route-viability";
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

/**
 * Salva a simulação. O resultado é RECALCULADO no servidor com os cadastros atuais
 * (o cliente só envia os inputs), e gravado como snapshot na rota.
 */
export async function saveRoute(input: RouteInput, book: boolean): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const parsed = routeInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "analyzer.invalid" };
    const d = parsed.data;

    const [truck, trailer, driver, company] = await Promise.all([
      db.truck.findFirst({ where: { id: d.truckId, companyId: user.companyId } }),
      d.trailerId ? db.trailer.findFirst({ where: { id: d.trailerId, companyId: user.companyId } }) : null,
      d.driverId ? db.driver.findFirst({ where: { id: d.driverId, companyId: user.companyId } }) : null,
      getCompanyParams(user.companyId),
    ]);
    if (!truck || (d.trailerId && !trailer) || (d.driverId && !driver)) return { ok: false, error: "analyzer.invalid" };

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
      { ...d, dieselPrice: d.dieselPrice },
      truckParams,
      trailer
        ? {
            monthlyPayment: num(trailer.monthlyPayment),
            reeferGallonsPerHour: trailer.reeferGallonsPerHour === null ? null : num(trailer.reeferGallonsPerHour),
          }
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

    const route = await db.$transaction(async (tx) => {
      const created = await tx.route.create({
        data: {
          companyId: user.companyId,
          createdById: user.id,
          truckId: truck.id,
          trailerId: trailer?.id ?? null,
          driverId: driver?.id ?? null,
          status: book ? "BOOKED" : "DRAFT",
          approvedAt: book ? new Date() : null,
          loadNumber: d.loadNumber || null,
          brokerName: d.brokerName || null,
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
        dueDate: addDaysUtc(r.deliveryDate ?? date, num(r.factoringFeePct) > 0 ? 2 : 30),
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

function addDaysUtc(d: Date, days: number) {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

const ROUTE_STATUSES = ["DRAFT", "BOOKED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID", "CANCELLED"] as const;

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
        data: { status, approvedAt: route.approvedAt ?? (status !== "DRAFT" && status !== "CANCELLED" ? new Date() : null) },
      });

      const hasEntries = (await tx.transaction.count({ where: { routeId: id } })) > 0;
      if (status !== "DRAFT" && status !== "CANCELLED" && !hasEntries) {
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
      if (route.status === "CANCELLED" && status !== "CANCELLED" && status !== "DRAFT") {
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
