"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { DEFAULT_PLANS } from "@/lib/maintenance";
import {
  checkbox,
  formToObject,
  optionalDate,
  optionalNumber,
  optionalText,
  requiredText,
  runAction,
  zodFieldErrors,
  type ActionResult,
} from "@/server/action-utils";

const TYPES = ["PREVENTIVE", "REPAIR", "TIRES", "INSPECTION", "OTHER"] as const;
const intOrNull = optionalNumber.transform((v) => (v === null ? null : Math.round(v)));

function revalidate() {
  revalidatePath("/maintenance", "layout");
  revalidatePath("/finance", "layout");
  revalidatePath("/dashboard");
}

async function ownTruck(companyId: string, truckId: string) {
  return db.truck.findFirst({ where: { id: truckId, companyId }, select: { id: true, unitNumber: true, odometer: true } });
}

// ─── Planos preventivos ─────────────────────────────────────────

const planSchema = z
  .object({
    id: optionalText,
    truckId: requiredText,
    name: requiredText,
    type: z.enum(TYPES).default("PREVENTIVE"),
    intervalMiles: intOrNull,
    intervalDays: intOrNull,
    lastDoneAt: optionalDate,
    lastDoneOdometer: intOrNull,
    notes: optionalText,
  })
  .refine((d) => (d.intervalMiles ?? 0) > 0 || (d.intervalDays ?? 0) > 0, { path: ["intervalMiles"], message: "maintenance.intervalRequired" });

export async function savePlan(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const parsed = planSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const { id, ...data } = parsed.data;
    if (!(await ownTruck(user.companyId, data.truckId))) return { ok: false, error: "validation.invalid" };

    if (id) await db.maintenanceSchedule.update({ where: { id, companyId: user.companyId }, data });
    else await db.maintenanceSchedule.create({ data: { ...data, companyId: user.companyId } });
    revalidate();
    return { ok: true };
  });
}

export async function deletePlan(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    await db.maintenanceSchedule.delete({ where: { id, companyId: user.companyId } });
    revalidate();
    return { ok: true };
  });
}

/** Cria os planos padrão de caminhão classe 8 (sem duplicar os que já existem pelo nome). */
export async function addDefaultPlans(truckId: string, names: Record<string, string>): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    if (!(await ownTruck(user.companyId, truckId))) return { ok: false, error: "validation.invalid" };
    const existing = new Set((await db.maintenanceSchedule.findMany({ where: { truckId }, select: { name: true } })).map((p) => p.name));
    const toCreate = DEFAULT_PLANS.map((p) => ({ ...p, name: names[p.key] ?? p.key })).filter((p) => !existing.has(p.name));
    if (toCreate.length) {
      await db.maintenanceSchedule.createMany({
        data: toCreate.map((p) => ({
          companyId: user.companyId,
          truckId,
          name: p.name,
          type: p.type,
          intervalMiles: p.intervalMiles,
          intervalDays: p.intervalDays,
        })),
      });
    }
    revalidate();
    return { ok: true, data: { count: toCreate.length } };
  });
}

/** Aplica os planos padrão em todos os caminhões em operação de uma vez (sem duplicar pelo nome). */
export async function addDefaultPlansToAll(names: Record<string, string>): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const trucks = await db.truck.findMany({ where: { companyId: user.companyId, status: { in: ["ACTIVE", "IN_SHOP"] } }, select: { id: true } });
    const existing = await db.maintenanceSchedule.findMany({ where: { companyId: user.companyId }, select: { truckId: true, name: true } });
    const has = new Set(existing.map((p) => `${p.truckId}|${p.name}`));
    const data = trucks.flatMap((t) =>
      DEFAULT_PLANS.map((p) => ({ ...p, name: names[p.key] ?? p.key }))
        .filter((p) => !has.has(`${t.id}|${p.name}`))
        .map((p) => ({ companyId: user.companyId, truckId: t.id, name: p.name, type: p.type, intervalMiles: p.intervalMiles, intervalDays: p.intervalDays })),
    );
    if (data.length) await db.maintenanceSchedule.createMany({ data });
    revalidate();
    return { ok: true, data: { count: data.length } };
  });
}

// ─── Serviços executados ────────────────────────────────────────

const recordSchema = z.object({
  truckId: requiredText,
  scheduleId: z.preprocess((v) => (v === "" || v === "none" ? null : v), z.string().nullable()),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.required"),
  odometer: intOrNull,
  type: z.enum(TYPES),
  description: requiredText,
  vendor: optionalText,
  invoiceNumber: optionalText,
  cost: z.coerce.number().min(0, "validation.positive"),
  downtimeDays: optionalNumber,
  notes: optionalText,
  paid: checkbox,
});

/**
 * Registra um serviço e, na mesma transação:
 * - cria a despesa no financeiro (Pneus ou Manutenção), já baixada se "pago" estiver marcado;
 * - atualiza o plano preventivo (última execução) quando o serviço é de um plano;
 * - atualiza o odômetro do caminhão se a leitura informada for maior que a atual.
 */
export async function saveRecord(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const parsed = recordSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const { paid, ...d } = parsed.data;

    const truck = await ownTruck(user.companyId, d.truckId);
    if (!truck) return { ok: false, error: "validation.invalid" };
    if (d.scheduleId && !(await db.maintenanceSchedule.count({ where: { id: d.scheduleId, truckId: d.truckId } }))) {
      return { ok: false, error: "validation.invalid" };
    }
    const date = new Date(`${d.date}T00:00:00.000Z`);

    await db.$transaction(async (tx) => {
      let transactionId: string | null = null;
      if (d.cost > 0) {
        const t = await tx.transaction.create({
          data: {
            companyId: user.companyId,
            createdById: user.id,
            truckId: d.truckId,
            type: "EXPENSE",
            category: d.type === "TIRES" ? "TIRES" : "REPAIRS_MAINTENANCE",
            status: "CONFIRMED",
            date,
            dueDate: date,
            paidAt: paid ? date : null,
            amount: d.cost,
            description: `${d.description} · ${truck.unitNumber}`,
            vendor: d.vendor,
            reference: d.invoiceNumber,
          },
        });
        transactionId = t.id;
      }

      await tx.maintenanceRecord.create({ data: { ...d, date, companyId: user.companyId, transactionId } });

      if (d.scheduleId) {
        await tx.maintenanceSchedule.update({
          where: { id: d.scheduleId },
          data: { lastDoneAt: date, ...(d.odometer != null ? { lastDoneOdometer: d.odometer } : {}) },
        });
      }
      if (d.odometer != null && (truck.odometer == null || d.odometer > truck.odometer)) {
        await tx.truck.update({ where: { id: d.truckId }, data: { odometer: d.odometer, odometerUpdatedAt: date } });
      }
    });

    revalidate();
    return { ok: true };
  });
}

/** Exclui o serviço e a despesa gerada por ele. */
export async function deleteRecord(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const rec = await db.maintenanceRecord.findFirst({ where: { id, companyId: user.companyId } });
    if (!rec) return { ok: false, error: "validation.invalid" };
    await db.$transaction(async (tx) => {
      await tx.maintenanceRecord.delete({ where: { id } });
      if (rec.transactionId) await tx.transaction.deleteMany({ where: { id: rec.transactionId, companyId: user.companyId } });

      // O plano volta para a execução anterior que ainda existe no histórico
      if (rec.scheduleId) {
        const plan = await tx.maintenanceSchedule.findUnique({ where: { id: rec.scheduleId } });
        const previous = await tx.maintenanceRecord.findFirst({
          where: { scheduleId: rec.scheduleId },
          orderBy: { date: "desc" },
          select: { date: true, odometer: true },
        });
        if (previous) {
          await tx.maintenanceSchedule.update({ where: { id: rec.scheduleId }, data: { lastDoneAt: previous.date, lastDoneOdometer: previous.odometer } });
        } else if (plan?.lastDoneAt?.getTime() === rec.date.getTime()) {
          await tx.maintenanceSchedule.update({ where: { id: rec.scheduleId }, data: { lastDoneAt: null, lastDoneOdometer: null } });
        }
      }
    });
    revalidate();
    return { ok: true };
  });
}

// ─── Odômetro ───────────────────────────────────────────────────

export async function updateOdometer(truckId: string, odometer: number): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    if (!Number.isFinite(odometer) || odometer < 0 || odometer > 5_000_000) return { ok: false, error: "validation.invalid" };
    if (!(await ownTruck(user.companyId, truckId))) return { ok: false, error: "validation.invalid" };
    await db.truck.update({ where: { id: truckId }, data: { odometer: Math.round(odometer), odometerUpdatedAt: new Date() } });
    revalidate();
    revalidatePath("/fleet/trucks");
    return { ok: true };
  });
}
