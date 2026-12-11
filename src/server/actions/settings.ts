"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { assertPermission } from "@/lib/session";
import { EXPENSE_CATEGORIES } from "@/lib/finance/categories";
import { AUTO_APPROVE_CATEGORIES } from "@/lib/finance/auto-approve";
import { checkbox, formToObject, optionalText, requiredText, stateCode, runAction, zodFieldErrors, type ActionResult } from "@/server/action-utils";
import type { TransactionCategory } from "@/generated/prisma/enums";

const pct = z.coerce.number().min(0, "validation.positive").max(100, "validation.invalid");

const companySchema = z
  .object({
    name: requiredText,
    usdotNumber: optionalText,
    mcNumber: optionalText,
    fixedCostAllocation: z.enum(["PER_DAY", "PER_MILE"]),
    operatingDaysPerMonth: z.coerce.number().int().min(1, "validation.invalid").max(31, "validation.invalid"),
    expectedMilesPerMonth: z.coerce.number().int().min(1, "validation.invalid"),
    avgMilesPerDay: z.coerce.number().int().min(50, "validation.invalid").max(1200, "validation.invalid"),
    greenMarginPct: pct,
    yellowMarginPct: pct,
    defaultDispatchPct: pct,
    defaultFactoringPct: pct,
    // Perfil de faturamento (Freight Invoice)
    addressLine1: optionalText,
    addressLine2: optionalText,
    city: optionalText,
    state: stateCode,
    zip: optionalText,
    phone: optionalText,
    billingEmail: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().email("validation.invalid").nullable()),
    ein: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().regex(/^\d{2}-?\d{7}$/, "validation.invalid").nullable()),
    remitToFactoring: checkbox,
    remitToName: optionalText,
    remitToAddress: optionalText,
    paymentInstructions: optionalText,
    // Fast-track da conciliação
    autoApproveSmallExpenses: checkbox,
    autoApproveMaxAmount: z.coerce.number().min(0, "validation.positive").max(1000, "validation.invalid"),
    autoApproveCategories: z.array(z.enum(AUTO_APPROVE_CATEGORIES)).default([]),
  })
  .refine((d) => d.greenMarginPct >= d.yellowMarginPct, { path: ["greenMarginPct"], message: "validation.invalid" });

export async function saveCompanySettings(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    // Checkboxes de categoria repetem o mesmo nome: formToObject só guardaria o último
    const parsed = companySchema.safeParse({ ...formToObject(formData), autoApproveCategories: formData.getAll("autoApproveCategories") });
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    await db.company.update({ where: { id: user.companyId }, data: parsed.data });
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

// ─── Diesel ─────────────────────────────────────────────────────

const dieselSchema = z.object({
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.required"),
  pricePerGallon: z.coerce.number().positive("validation.positive").max(20, "validation.invalid"),
  region: optionalText,
  source: optionalText,
});

export async function addDieselPrice(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    const parsed = dieselSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const { effectiveDate, ...rest } = parsed.data;
    await db.dieselPrice.create({
      data: { ...rest, companyId: user.companyId, effectiveDate: new Date(`${effectiveDate}T00:00:00.000Z`) },
    });
    revalidatePath("/settings");
    revalidatePath("/analyzer");
    return { ok: true };
  });
}

export async function deleteDieselPrice(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    await db.dieselPrice.delete({ where: { id, companyId: user.companyId } });
    revalidatePath("/settings");
    return { ok: true };
  });
}

// ─── Custos recorrentes ─────────────────────────────────────────

const recurringSchema = z.object({
  id: optionalText,
  // Na edição: também corrige os lançamentos já gerados deste mês em diante que ainda não foram pagos
  applyToOpen: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
  category: z.enum(EXPENSE_CATEGORIES),
  description: requiredText,
  amount: z.coerce.number().positive("validation.positive"),
  dayOfMonth: z.coerce.number().int().min(1, "validation.invalid").max(28, "validation.invalid"),
  vendor: optionalText,
  truckId: z.preprocess((v) => (v === "" || v === "none" ? null : v), z.string().nullable()),
});

export async function saveRecurring(_prev: ActionResult | null, formData: FormData): Promise<ActionResult<{ updated: number }>> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    const parsed = recurringSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    if (parsed.data.truckId && !(await db.truck.count({ where: { id: parsed.data.truckId, companyId: user.companyId } }))) {
      return { ok: false, error: "validation.invalid" };
    }
    const { id, applyToOpen, ...data } = parsed.data;
    if (!id) {
      await db.recurringExpense.create({ data: { ...data, companyId: user.companyId } });
      revalidatePath("/settings");
      return { ok: true };
    }

    await db.recurringExpense.update({ where: { id, companyId: user.companyId }, data });
    let updated = 0;
    if (applyToOpen) {
      // Só o que ainda está em aberto: o que já foi pago fica como o pagamento realmente aconteceu
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const open = await db.transaction.findMany({
        where: { companyId: user.companyId, recurringId: id, paidAt: null, status: { not: "VOID" }, date: { gte: monthStart } },
        select: { id: true, date: true },
      });
      for (const tx of open) {
        // Mesmo mês, novo dia de vencimento (mantém a regra de um lançamento por mês)
        const date = new Date(Date.UTC(tx.date.getUTCFullYear(), tx.date.getUTCMonth(), data.dayOfMonth));
        await db.transaction.update({
          where: { id: tx.id },
          data: { amount: data.amount, description: data.description, category: data.category, vendor: data.vendor, truckId: data.truckId, date, dueDate: date },
        });
      }
      updated = open.length;
      revalidatePath("/finance", "layout");
      revalidatePath("/dashboard");
    }
    revalidatePath("/settings");
    return { ok: true, data: { updated } };
  });
}

export async function toggleRecurring(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    await db.recurringExpense.update({ where: { id, companyId: user.companyId }, data: { active } });
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function deleteRecurring(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    await db.recurringExpense.delete({ where: { id, companyId: user.companyId } });
    revalidatePath("/settings");
    return { ok: true };
  });
}

/**
 * Gera os lançamentos do mês para todos os recorrentes ativos. Idempotente:
 * a unique (recurringId, date) + skipDuplicates impede duplicar se rodar de novo.
 */
export async function generateRecurringForMonth(month: string): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: "validation.invalid" };
    const items = await db.recurringExpense.findMany({ where: { companyId: user.companyId, active: true } });
    const res = await db.transaction.createMany({
      skipDuplicates: true,
      data: items.map((i) => ({
        companyId: user.companyId,
        recurringId: i.id,
        createdById: user.id,
        type: "EXPENSE" as const,
        category: i.category,
        status: "CONFIRMED" as const,
        date: new Date(`${month}-${String(i.dayOfMonth).padStart(2, "0")}T00:00:00.000Z`),
        amount: i.amount,
        description: i.description,
        vendor: i.vendor,
        truckId: i.truckId,
        trailerId: i.trailerId,
      })),
    });
    revalidatePath("/finance", "layout");
    revalidatePath("/dashboard");
    return { ok: true, data: { count: res.count } };
  });
}

/** Cria recorrentes a partir dos custos fixos cadastrados no caminhão (sem duplicar). */
export async function importTruckFixedCosts(truckId: string): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("settings:write");
    const truck = await db.truck.findFirst({ where: { id: truckId, companyId: user.companyId } });
    if (!truck) return { ok: false, error: "validation.invalid" };

    const map: { field: keyof typeof truck; category: TransactionCategory; label: string }[] = [
      { field: "truckPaymentMonthly", category: "EQUIPMENT_PAYMENT", label: "Truck payment" },
      { field: "primaryInsuranceMonthly", category: "INSURANCE", label: "Primary liability & physical damage" },
      { field: "cargoInsuranceMonthly", category: "INSURANCE", label: "Cargo insurance" },
      { field: "eldMonthly", category: "ELD_TELEMATICS", label: "ELD / telematics" },
      { field: "irpMonthly", category: "LICENSES_PERMITS", label: "IRP (monthly accrual)" },
      { field: "ucrMonthly", category: "LICENSES_PERMITS", label: "UCR (monthly accrual)" },
      { field: "hvut2290Monthly", category: "TAXES_IFTA_2290", label: "HVUT 2290 (monthly accrual)" },
      { field: "otherFixedMonthly", category: "OTHER_EXPENSE", label: "Other fixed" },
    ];
    const existing = await db.recurringExpense.findMany({ where: { companyId: user.companyId, truckId }, select: { description: true } });
    const have = new Set(existing.map((e) => e.description));

    const toCreate = map
      .map((m) => ({ ...m, amount: num(truck[m.field] as never) }))
      .filter((m) => m.amount > 0)
      .map((m) => ({ ...m, description: `${m.label} · ${truck.unitNumber}` }))
      .filter((m) => !have.has(m.description));

    if (toCreate.length) {
      await db.recurringExpense.createMany({
        data: toCreate.map((m) => ({
          companyId: user.companyId,
          truckId,
          category: m.category,
          description: m.description,
          amount: m.amount,
          dayOfMonth: 1,
        })),
      });
    }
    revalidatePath("/settings");
    return { ok: true, data: { count: toCreate.length } };
  });
}
