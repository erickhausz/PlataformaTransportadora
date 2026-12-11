import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { Prisma, type RouteStatus, type TransactionCategory } from "@/generated/prisma/client";

function addDaysUtc(d: Date, days: number) {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

/** Status sem lançamentos no financeiro (ainda não é carga fechada, ou foi cancelada). */
export const NO_ENTRIES = new Set<RouteStatus>(["PLANNED", "DRAFT", "CANCELLED"]);

/**
 * Lançamentos previstos de uma carga fechada: receita do frete + custos diretos da viagem.
 * Custos fixos rateados e reserva de manutenção NÃO são lançados: os fixos entram pelas
 * despesas recorrentes e a manutenção pelos reparos reais, evitando contar duas vezes.
 */
export async function createProjectedEntries(tx: Prisma.TransactionClient, routeId: string, userId: string | null) {
  const r = await tx.route.findUniqueOrThrow({ where: { id: routeId } });
  // Prazo de pagamento do cliente cadastrado (padrão 30 dias)
  const terms = r.customerId ? (await tx.customer.findUnique({ where: { id: r.customerId }, select: { paymentTermsDays: true } }))?.paymentTermsDays : null;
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

/**
 * Muda o status da carga e sincroniza o financeiro (regime de competência). Usada pelo
 * escritório (updateRouteStatus) e pelo app do motorista (check-out na coleta/entrega).
 */
export async function applyRouteStatus(companyId: string, id: string, status: RouteStatus, userId: string | null) {
  const route = await db.route.findFirst({ where: { id, companyId } });
  if (!route) return { ok: false as const, error: "validation.invalid" };

  await db.$transaction(async (tx) => {
    await tx.route.update({
      where: { id },
      data: {
        status,
        approvedAt: route.approvedAt ?? (!NO_ENTRIES.has(status) ? new Date() : null),
        // Horário real da mudança, mesmo quando é o escritório que move a carga (linha do tempo do broker)
        ...(status === "IN_TRANSIT" && !route.inTransitAt ? { inTransitAt: new Date() } : {}),
        ...(status === "DELIVERED" && !route.deliveryDate ? { deliveryDate: new Date() } : {}),
      },
    });

    const hasEntries = (await tx.transaction.count({ where: { routeId: id } })) > 0;
    if (!NO_ENTRIES.has(status) && !hasEntries) {
      await createProjectedEntries(tx, id, userId);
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

  return { ok: true as const };
}
