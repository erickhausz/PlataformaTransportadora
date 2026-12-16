"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { EXPENSE_CATEGORIES } from "@/lib/finance/categories";
import { Prisma } from "@/generated/prisma/client";
import { runAction, type ActionResult } from "@/server/action-utils";
import { hashPin, newAccessToken } from "@/server/driver/session";
import { deleteDocuments } from "@/server/receipts/storage";

// ─── Acesso do motorista ao app ─────────────────────────────────

export async function setDriverPin(driverId: string, pin: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    if (!/^\d{4}$/.test(pin)) return { ok: false, error: "driverAccess.pinInvalid" };
    const res = await db.driver.updateMany({
      where: { id: driverId, companyId: user.companyId },
      // PIN novo derruba sessões abertas (ex.: celular perdido)
      data: { pinHash: await hashPin(pin), failedPinCount: 0, pinLockedUntil: null, sessionVersion: { increment: 1 } },
    });
    if (!res.count) return { ok: false, error: "validation.invalid" };
    revalidatePath(`/fleet/drivers/${driverId}`);
    return { ok: true };
  });
}

/** Gera (ou troca) o link pessoal: o link antigo deixa de funcionar na hora. */
export async function regenerateDriverLink(driverId: string): Promise<ActionResult<{ token: string }>> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const token = newAccessToken();
    const res = await db.driver.updateMany({ where: { id: driverId, companyId: user.companyId }, data: { accessToken: token } });
    if (!res.count) return { ok: false, error: "validation.invalid" };
    revalidatePath(`/fleet/drivers/${driverId}`);
    return { ok: true, data: { token } };
  });
}

export async function revokeDriverAccess(driverId: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    // Revogar também desconecta o celular já logado (versão da sessão muda)
    await db.driver.updateMany({ where: { id: driverId, companyId: user.companyId }, data: { accessToken: null, pinHash: null, sessionVersion: { increment: 1 } } });
    revalidatePath(`/fleet/drivers/${driverId}`);
    return { ok: true };
  });
}

// ─── Porta-luvas digital ────────────────────────────────────────

export async function deleteVehicleDocument(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const doc = await db.vehicleDocument.findFirst({ where: { id, companyId: user.companyId } });
    if (!doc) return { ok: false, error: "validation.invalid" };
    await db.vehicleDocument.delete({ where: { id } });
    await deleteDocuments([doc.path]).catch(() => null);
    revalidatePath(doc.truckId ? `/fleet/trucks/${doc.truckId}` : `/fleet/trailers/${doc.trailerId}`);
    return { ok: true };
  });
}

// ─── DVIR ───────────────────────────────────────────────────────

export async function resolveInspection(id: string, note: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const insp = await db.dvirInspection.findFirst({ where: { id, companyId: user.companyId, resolvedAt: null } });
    if (!insp) return { ok: false, error: "validation.invalid" };
    await db.$transaction(async (tx) => {
      await tx.dvirInspection.update({ where: { id }, data: { resolvedAt: new Date(), resolvedNote: note.trim().slice(0, 500) || null } });
      if (insp.truckId) await releaseTruckIfClear(tx, insp.truckId);
    });
    revalidateMaintenance();
    return { ok: true };
  });
}

/**
 * Ordem de serviço do defeito: manda o caminhão para a oficina (sai de operação).
 * Ele volta sozinho quando o último defeito em aberto for resolvido.
 */
export async function sendDefectToShop(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const insp = await db.dvirInspection.findFirst({ where: { id, companyId: user.companyId, resolvedAt: null } });
    if (!insp) return { ok: false, error: "validation.invalid" };
    await db.$transaction(async (tx) => {
      await tx.dvirInspection.update({ where: { id }, data: { inShopAt: insp.inShopAt ?? new Date() } });
      if (insp.truckId) await tx.truck.update({ where: { id: insp.truckId }, data: { status: "IN_SHOP" } });
    });
    revalidateMaintenance();
    return { ok: true };
  });
}

/** Caminhão na oficina volta a ACTIVE quando não sobra defeito de DVIR em aberto. */
async function releaseTruckIfClear(tx: Prisma.TransactionClient, truckId: string) {
  const open = await tx.dvirInspection.count({ where: { truckId, hasDefects: true, resolvedAt: null } });
  if (open) return;
  await tx.truck.updateMany({ where: { id: truckId, status: "IN_SHOP" }, data: { status: "ACTIVE" } });
}

function revalidateMaintenance() {
  revalidatePath("/reconciliation");
  revalidatePath("/maintenance", "layout");
  revalidatePath("/dispatch");
  revalidatePath("/", "layout");
}

// ─── Conciliação dos gastos do motorista ────────────────────────

class AlreadyReviewedError extends Error {}

const approveSchema = z.object({
  amount: z.number().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vendor: z.string().trim().max(120).nullable(),
  description: z.string().trim().min(1).max(200),
  category: z.enum(EXPENSE_CATEGORIES),
  paidBy: z.enum(["COMPANY_CARD", "DRIVER"]),
  truckId: z.string().nullable(),
  state: z.string().regex(/^[A-Z]{2}$/).nullable(),
  gallons: z.number().positive().nullable(),
  pricePerGallon: z.number().positive().nullable(),
  // Nota de oficina/pneus: vira registro de manutenção (plano cumprido, defeito resolvido, odômetro)
  scheduleId: z.string().nullable().default(null),
  inspectionId: z.string().nullable().default(null),
  odometer: z.number().int().min(0).max(3_000_000).nullable().default(null),
});

/**
 * Aprova o gasto e lança no financeiro (entra no P&L/balancete). Pago pelo motorista:
 * a despesa fica em aberto como reembolso a pagar a ele; no cartão da empresa, já paga.
 */
export async function approveExpense(id: string, input: z.input<typeof approveSchema>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = approveSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const d = parsed.data;
    const exp = await db.driverExpense.findFirst({ where: { id, companyId: user.companyId, status: "PENDING_REVIEW" }, include: { driver: true } });
    if (!exp) return { ok: false, error: "reconciliation.alreadyReviewed" };
    if (d.truckId && !(await db.truck.count({ where: { id: d.truckId, companyId: user.companyId } }))) return { ok: false, error: "validation.invalid" };

    const date = new Date(`${d.date}T00:00:00Z`);
    const fuel = d.category === "FUEL";
    const driverPaid = d.paidBy === "DRIVER";
    const isMaintenance = d.category === "REPAIRS_MAINTENANCE" || d.category === "TIRES";
    if (d.scheduleId && !(d.truckId && (await db.maintenanceSchedule.count({ where: { id: d.scheduleId, truckId: d.truckId, companyId: user.companyId } })))) {
      return { ok: false, error: "validation.invalid" };
    }
    const inspection = d.inspectionId
      ? await db.dvirInspection.findFirst({ where: { id: d.inspectionId, companyId: user.companyId, truckId: d.truckId ?? undefined, resolvedAt: null } })
      : null;
    if (d.inspectionId && !inspection) return { ok: false, error: "validation.invalid" };
    const truck = d.truckId ? await db.truck.findFirst({ where: { id: d.truckId }, select: { odometer: true } }) : null;
    try {
    await db.$transaction(async (tx) => {
      // Clique duplo / dois revisores: só um consegue tirar o gasto da fila
      const claimed = await tx.driverExpense.updateMany({ where: { id, companyId: user.companyId, status: "PENDING_REVIEW" }, data: { status: "APPROVED" } });
      if (!claimed.count) throw new AlreadyReviewedError();
      const t = await tx.transaction.create({
        data: {
          companyId: user.companyId,
          type: "EXPENSE",
          category: d.category,
          status: "CONFIRMED",
          date,
          dueDate: date,
          paidAt: driverPaid ? null : date,
          amount: d.amount,
          description: driverPaid ? `${d.description} · reimburse ${exp.driver.firstName} ${exp.driver.lastName}` : d.description,
          vendor: d.vendor,
          channel: driverPaid ? null : "CARD",
          reimbursable: driverPaid,
          truckId: d.truckId,
          driverId: exp.driverId,
          routeId: exp.routeId,
          createdById: user.id,
          gallons: fuel ? d.gallons : null,
          fuelState: fuel ? d.state : null,
          pricePerGallon: fuel ? (d.pricePerGallon ?? (d.gallons ? Math.round((d.amount / d.gallons) * 1000) / 1000 : null)) : null,
          receiptPath: exp.receiptPath,
          receiptName: exp.receiptName,
          receiptMime: exp.receiptMime,
          receiptScan: exp.scan ?? Prisma.DbNull,
        },
      });
      await tx.driverExpense.update({
        where: { id },
        data: {
          status: "APPROVED",
          paidBy: d.paidBy,
          amount: d.amount,
          date,
          vendor: d.vendor,
          category: d.category,
          state: d.state,
          gallons: d.gallons,
          pricePerGallon: d.pricePerGallon,
          reviewedAt: new Date(),
          reviewedById: user.id,
          rejectionReason: null,
          transactionId: t.id,
        },
      });

      // Oficina/pneus com caminhão: lança o serviço na manutenção sem digitar de novo
      if (isMaintenance && d.truckId) {
        const record = await tx.maintenanceRecord.create({
          data: {
            companyId: user.companyId,
            truckId: d.truckId,
            scheduleId: d.scheduleId,
            transactionId: t.id,
            date,
            odometer: d.odometer,
            type: d.category === "TIRES" ? "TIRES" : d.scheduleId ? "PREVENTIVE" : "REPAIR",
            description: d.description,
            vendor: d.vendor,
            cost: d.amount,
            // Tempo parado: da ida para a oficina até a nota do reparo
            downtimeDays: inspection?.inShopAt ? Math.max(0, Math.round(((date.getTime() - inspection.inShopAt.getTime()) / 86_400_000) * 10) / 10) : null,
          },
        });
        if (d.scheduleId) {
          await tx.maintenanceSchedule.update({ where: { id: d.scheduleId }, data: { lastDoneAt: date, ...(d.odometer != null ? { lastDoneOdometer: d.odometer } : {}) } });
        }
        if (inspection) {
          await tx.dvirInspection.update({
            where: { id: inspection.id },
            data: { resolvedAt: new Date(), resolvedNote: `${d.vendor ?? ""} ${d.description}`.trim().slice(0, 500), maintenanceRecordId: record.id },
          });
          await releaseTruckIfClear(tx, d.truckId);
        }
      }
      // Odômetro lido no recibo (diesel ou oficina) atualiza o caminhão se for maior que o atual
      if (d.truckId && d.odometer != null && (truck?.odometer == null || d.odometer > truck.odometer)) {
        await tx.truck.update({ where: { id: d.truckId }, data: { odometer: d.odometer, odometerUpdatedAt: date } });
      }
    });
    } catch (e) {
      if (e instanceof AlreadyReviewedError) return { ok: false, error: "reconciliation.alreadyReviewed" };
      throw e;
    }
    if (isMaintenance || d.odometer != null) revalidateMaintenance();
    revalidatePath("/reconciliation");
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    revalidatePath("/driver/expenses");
    return { ok: true };
  });
}

export async function rejectExpense(id: string, reason: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const r = reason.trim();
    if (r.length < 3) return { ok: false, error: "reconciliation.reasonRequired" };
    const res = await db.driverExpense.updateMany({
      where: { id, companyId: user.companyId, status: "PENDING_REVIEW" },
      data: { status: "REJECTED", rejectionReason: r.slice(0, 300), reviewedAt: new Date(), reviewedById: user.id },
    });
    if (!res.count) return { ok: false, error: "reconciliation.alreadyReviewed" };
    revalidatePath("/reconciliation");
    revalidatePath("/driver/expenses");
    return { ok: true };
  });
}
