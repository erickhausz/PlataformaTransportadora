"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { typeOf } from "@/lib/finance/categories";
import { statementFor } from "@/lib/finance/credit-card";
import {
  formToObject,
  optionalDate,
  optionalNumber,
  optionalText,
  requiredText,
  runAction,
  stateCode,
  zodFieldErrors,
  type ActionResult,
} from "@/server/action-utils";
import type { TransactionCategory } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { belongsToCompany, deleteReceipt } from "@/server/receipts/storage";

const CATEGORIES = [
  "FREIGHT_REVENUE", "LUMPER_REIMBURSEMENT", "DETENTION_REVENUE", "TONU_REVENUE", "FUEL_SURCHARGE", "OTHER_INCOME",
  "FUEL", "DRIVER_PAYROLL", "TOLLS", "PORT_TERMINAL_FEES", "LUMPER_FEES", "DETENTION_LAYOVER", "ESCORT_PERMITS",
  "DISPATCH_FEES", "FACTORING_FEES", "REPAIRS_MAINTENANCE", "TIRES", "PARTS_SUPPLIES", "SCALE_FEES", "MEALS_PER_DIEM", "INSURANCE", "EQUIPMENT_PAYMENT", "TRAILER_RENTAL",
  "ELD_TELEMATICS", "LICENSES_PERMITS", "TAXES_IFTA_2290", "ADMINISTRATIVE", "OTHER_EXPENSE",
] as const satisfies readonly TransactionCategory[];

const ref = z.preprocess((v) => (v === "" || v === "none" || v === undefined ? null : v), z.string().nullable());

const txSchema = z.object({
  id: optionalText,
  category: z.enum(CATEGORIES),
  status: z.enum(["PROJECTED", "CONFIRMED", "VOID"]).default("CONFIRMED"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.required"),
  paidAt: optionalDate,
  dueDate: optionalDate,
  amount: z.coerce.number().positive("validation.positive"),
  description: requiredText,
  vendor: optionalText,
  reference: optionalText,
  channel: z.preprocess((v) => (v === "" || v === "none" ? null : v), z.enum(["DIRECT", "FACTORING", "CARD", "ACH", "CHECK", "CASH", "OTHER"]).nullable()),
  truckId: ref,
  trailerId: ref,
  driverId: ref,
  cardId: ref,
  gallons: optionalNumber,
  fuelState: stateCode,
  pricePerGallon: optionalNumber,
  // Comprovante já enviado ao Storage por /api/receipts/upload ("" = remover)
  receiptPath: optionalText,
  receiptName: optionalText,
  receiptMime: optionalText,
  receiptScan: optionalText,
});

/** Apaga do Storage arquivos que deixaram de estar vinculados (falha não bloqueia o lançamento). */
async function dropReceipts(paths: (string | null | undefined)[]) {
  await Promise.all(paths.filter((p): p is string => !!p).map((p) => deleteReceipt(p).catch(() => null)));
}

export async function saveTransaction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = txSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const { id, date, receiptPath, receiptName, receiptMime, receiptScan, ...d } = parsed.data;
    if (receiptPath && !belongsToCompany(receiptPath, user.companyId)) return { ok: false, error: "validation.invalid" };
    let scanJson: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull;
    try {
      if (receiptScan) scanJson = JSON.parse(receiptScan) as Prisma.InputJsonValue;
    } catch {
      scanJson = Prisma.DbNull;
    }

    // Vínculos precisam pertencer à mesma empresa
    const card = d.cardId
      ? await db.paymentCard.findFirst({ where: { id: d.cardId, companyId: user.companyId }, select: { closingDay: true, dueDay: true } })
      : null;
    if (d.cardId && !card) return { ok: false, error: "validation.invalid" };

    const [truckOk, trailerOk, driverOk] = await Promise.all([
      d.truckId ? db.truck.count({ where: { id: d.truckId, companyId: user.companyId } }) : 1,
      d.trailerId ? db.trailer.count({ where: { id: d.trailerId, companyId: user.companyId } }) : 1,
      d.driverId ? db.driver.count({ where: { id: d.driverId, companyId: user.companyId } }) : 1,
    ]);
    if (!truckOk || !trailerOk || !driverOk) return { ok: false, error: "validation.invalid" };

    const data = {
      ...d,
      // O tipo é derivado da categoria: impossível lançar "Diesel" como receita
      type: typeOf(d.category),
      date: new Date(`${date}T00:00:00.000Z`),
      // Compra no cartão vence com a fatura; sem cartão e sem vencimento, vence na data de competência
      dueDate: card
        ? new Date(`${statementFor(date, card).dueDate}T00:00:00.000Z`)
        : (d.dueDate ?? new Date(`${date}T00:00:00.000Z`)),
      channel: card ? ("CARD" as const) : d.channel,
      // Lançamento com baixa registrada já é realizado
      status: d.paidAt && d.status === "PROJECTED" ? ("CONFIRMED" as const) : d.status,
      gallons: d.category === "FUEL" ? d.gallons : null,
      fuelState: d.category === "FUEL" ? d.fuelState : null,
      pricePerGallon: d.category === "FUEL" ? (d.pricePerGallon ?? (d.gallons ? Math.round((d.amount / d.gallons) * 1000) / 1000 : null)) : null,
      receiptPath: receiptPath ?? null,
      receiptName: receiptPath ? receiptName : null,
      receiptMime: receiptPath ? receiptMime : null,
      ...(receiptScan !== null || !receiptPath ? { receiptScan: receiptPath ? scanJson : Prisma.DbNull } : {}),
    };

    if (id) {
      const prev = await db.transaction.findFirst({ where: { id, companyId: user.companyId }, select: { receiptPath: true } });
      await db.transaction.update({ where: { id, companyId: user.companyId }, data });
      if (prev?.receiptPath && prev.receiptPath !== receiptPath) await dropReceipts([prev.receiptPath]);
    } else await db.transaction.create({ data: { ...data, companyId: user.companyId, createdById: user.id } });

    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const tx = await db.transaction.delete({ where: { id, companyId: user.companyId } });
    await dropReceipts([tx.receiptPath]);
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}

/** Previsto → realizado (o valor pode ter sido ajustado antes pela edição). */
export async function confirmTransaction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    await db.transaction.update({
      where: { id, companyId: user.companyId, status: "PROJECTED" },
      data: { status: "CONFIRMED", paidAt: new Date() },
    });
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}

// ─── Baixas ─────────────────────────────────────────────────────

const settleSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  channel: z.enum(["DIRECT", "FACTORING", "CARD", "ACH", "CHECK", "CASH", "OTHER"]).nullable().optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  // Valor efetivamente pago/recebido: só permitido em baixa individual
  amount: z.number().positive().optional(),
});

/**
 * Dá baixa (registra pagamento/recebimento) em um ou vários lançamentos.
 * Lançamento previsto vira realizado. Anulados e já baixados são ignorados.
 */
export async function settleTransactions(input: z.input<typeof settleSchema>): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = settleSchema.safeParse(input);
    if (!parsed.success || (parsed.data.amount !== undefined && parsed.data.ids.length !== 1)) {
      return { ok: false, error: "validation.invalid" };
    }
    const { ids, paidAt, channel, reference, amount } = parsed.data;
    const res = await db.transaction.updateMany({
      where: { id: { in: ids }, companyId: user.companyId, paidAt: null, status: { not: "VOID" } },
      data: {
        paidAt: new Date(`${paidAt}T00:00:00.000Z`),
        status: "CONFIRMED",
        ...(channel ? { channel } : {}),
        ...(reference ? { reference } : {}),
        ...(amount !== undefined ? { amount } : {}),
      },
    });
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true, data: { count: res.count } };
  });
}

/** Estorna a baixa: o lançamento volta a ficar em aberto (continua realizado na competência). */
export async function unsettleTransaction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    await db.transaction.update({ where: { id, companyId: user.companyId }, data: { paidAt: null } });
    revalidatePath("/finance", "layout");
    return { ok: true };
  });
}

export async function deleteTransactions(ids: string[]): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) return { ok: false, error: "validation.invalid" };
    const files = await db.transaction.findMany({ where: { id: { in: ids }, companyId: user.companyId, receiptPath: { not: null } }, select: { receiptPath: true } });
    const res = await db.transaction.deleteMany({ where: { id: { in: ids }, companyId: user.companyId } });
    await dropReceipts(files.map((f) => f.receiptPath));
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true, data: { count: res.count } };
  });
}
