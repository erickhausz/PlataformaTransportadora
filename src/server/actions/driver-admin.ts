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
      data: { pinHash: await hashPin(pin), failedPinCount: 0, pinLockedUntil: null },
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
    await db.driver.updateMany({ where: { id: driverId, companyId: user.companyId }, data: { accessToken: null, pinHash: null } });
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
    const res = await db.dvirInspection.updateMany({
      where: { id, companyId: user.companyId, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedNote: note.trim().slice(0, 500) || null },
    });
    if (!res.count) return { ok: false, error: "validation.invalid" };
    revalidatePath("/reconciliation");
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

// ─── Conciliação dos gastos do motorista ────────────────────────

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
    await db.$transaction(async (tx) => {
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
    });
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
