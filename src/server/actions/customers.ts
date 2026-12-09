"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";
import { checkbox, formToObject, money, optionalText, requiredText, runAction, zodFieldErrors, type ActionResult } from "@/server/action-utils";

function revalidate() {
  revalidatePath("/customers", "layout");
  revalidatePath("/planner");
  revalidatePath("/analyzer");
}

// ─── Clientes ───────────────────────────────────────────────────

const customerSchema = z.object({
  id: optionalText,
  name: requiredText,
  type: z.enum(["BROKER", "SHIPPER"]).default("BROKER"),
  mcNumber: optionalText,
  contactName: optionalText,
  email: optionalText,
  phone: optionalText,
  paymentTermsDays: z.coerce.number().int().min(0, "validation.positive").max(180, "validation.invalid"),
  defaultFactoringPct: money.pipe(z.number().max(100, "validation.invalid")),
  notes: optionalText,
  active: checkbox,
});

export async function saveCustomer(_prev: ActionResult | null, formData: FormData): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const parsed = customerSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const { id, ...data } = parsed.data;
    const dup = await db.customer.findFirst({ where: { companyId: user.companyId, name: data.name, NOT: id ? { id } : undefined }, select: { id: true } });
    if (dup) return { ok: false, error: "customers.duplicate", fieldErrors: { name: "customers.duplicate" } };

    const saved = id
      ? await db.customer.update({ where: { id, companyId: user.companyId }, data })
      : await db.customer.create({ data: { ...data, companyId: user.companyId } });
    revalidate();
    return { ok: true, data: { id: saved.id } };
  });
}

/** Exclui o cliente e suas rotas fixas; cargas já feitas ficam, só perdem o vínculo. */
export async function deleteCustomer(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    await db.customer.delete({ where: { id, companyId: user.companyId } });
    revalidate();
    return { ok: true };
  });
}

// ─── Rotas fixas ────────────────────────────────────────────────

const coords = z.object({ lat: z.number(), lon: z.number() }).nullable().default(null);
const weekdays = z.array(z.number().int().min(0).max(6)).max(7);

const laneFromAnalyzerSchema = z.object({
  customerId: z.string().nullable().default(null),
  newCustomerName: z.string().trim().max(120).nullable().default(null),
  name: z.string().trim().max(120).nullable().default(null),
  weekdays,
  pickupTime: z.string().trim().max(10).nullable().default(null),
  originLabel: z.string().min(1),
  originCity: z.string().min(1),
  originState: z.string().length(2),
  originCoords: coords,
  destinationLabel: z.string().min(1),
  destCity: z.string().min(1),
  destState: z.string().length(2),
  destinationCoords: coords,
  stops: z.array(z.object({ label: z.string(), city: z.string(), state: z.string(), lat: z.number(), lon: z.number() })).max(8).default([]),
  loadedMiles: z.number().positive(),
  deadheadMiles: z.number().min(0).default(0),
  estimatedDriveHours: z.number().min(0).nullable().default(null),
  grossRate: z.number().positive(),
  tolls: z.number().min(0).default(0),
  portFees: z.number().min(0).default(0),
  lumperFees: z.number().min(0).default(0),
  otherCosts: z.number().min(0).default(0),
  defaultTruckId: z.string().nullable().default(null),
  defaultTrailerId: z.string().nullable().default(null),
  defaultDriverId: z.string().nullable().default(null),
});

/**
 * Salva a rota da calculadora como rota fixa de um cliente (existente ou criado na hora),
 * com os dias da semana em que ela se repete.
 */
export async function saveLaneFromAnalyzer(input: z.input<typeof laneFromAnalyzerSchema>): Promise<ActionResult<{ id: string; customerId: string }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const parsed = laneFromAnalyzerSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const { customerId, newCustomerName, ...d } = parsed.data;

    let custId = customerId;
    if (!custId) {
      if (!newCustomerName) return { ok: false, error: "customers.pickCustomer" };
      const existing = await db.customer.findFirst({ where: { companyId: user.companyId, name: newCustomerName }, select: { id: true } });
      custId = existing?.id ?? (await db.customer.create({ data: { companyId: user.companyId, name: newCustomerName } })).id;
    } else if (!(await db.customer.count({ where: { id: custId, companyId: user.companyId } }))) {
      return { ok: false, error: "validation.invalid" };
    }

    const lane = await db.laneTemplate.create({
      data: {
        ...d,
        companyId: user.companyId,
        customerId: custId,
        originCoords: d.originCoords ?? Prisma.DbNull,
        destinationCoords: d.destinationCoords ?? Prisma.DbNull,
        stops: d.stops.length ? d.stops : Prisma.DbNull,
        weekdays: [...new Set(d.weekdays)].sort(),
      },
    });
    revalidate();
    return { ok: true, data: { id: lane.id, customerId: custId } };
  });
}

const ref = z.preprocess((v) => (v === "" || v === "none" || v === undefined ? null : v), z.string().nullable());

const laneEditSchema = z.object({
  id: requiredText,
  name: optionalText,
  grossRate: z.coerce.number().positive("validation.positive"),
  tolls: money,
  portFees: money,
  lumperFees: money,
  otherCosts: money,
  pickupTime: optionalText,
  defaultTruckId: ref,
  defaultTrailerId: ref,
  defaultDriverId: ref,
  active: checkbox,
  notes: optionalText,
});

/** Edição da rota fixa: frete, custos, dias, horário e equipamento padrão (o trajeto não muda). */
export async function updateLane(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const raw = formToObject(formData);
    const parsed = laneEditSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const days = formData.getAll("weekdays").map(Number).filter((n) => n >= 0 && n <= 6);
    const { id, ...data } = parsed.data;
    await db.laneTemplate.update({ where: { id, companyId: user.companyId }, data: { ...data, weekdays: [...new Set(days)].sort() } });
    revalidate();
    return { ok: true };
  });
}

export async function deleteLane(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    await db.laneTemplate.delete({ where: { id, companyId: user.companyId } });
    revalidate();
    return { ok: true };
  });
}
