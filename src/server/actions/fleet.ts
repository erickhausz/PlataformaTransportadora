"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { round2 } from "@/lib/format";
import { assertPermission } from "@/lib/session";
import {
  checkbox,
  formToObject,
  money,
  optionalDate,
  optionalNumber,
  optionalText,
  requiredText,
  runAction,
  stateCode,
  zodFieldErrors,
  type ActionResult,
} from "@/server/action-utils";

const ASSET_STATUS = ["ACTIVE", "INACTIVE", "IN_SHOP", "SOLD"] as const;

/** Exclusão bloqueada por FK (registro com histórico) vira mensagem amigável. */
function isForeignKeyError(e: unknown) {
  return typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2003";
}

// ─── Caminhões ──────────────────────────────────────────────────

const truckSchema = z.object({
  id: optionalText,
  unitNumber: requiredText,
  vin: optionalText,
  plate: optionalText,
  plateState: stateCode,
  year: optionalNumber,
  make: optionalText,
  model: optionalText,
  status: z.enum(ASSET_STATUS).default("ACTIVE"),
  odometer: optionalNumber,
  mpg: z.coerce.number().positive("validation.positive"),
  truckPaymentMonthly: money,
  primaryInsuranceMonthly: money,
  cargoInsuranceMonthly: money,
  eldMonthly: money,
  // Itens anuais: o usuário digita o valor do ano, gravamos o equivalente mensal
  irpAnnual: money,
  ucrAnnual: money,
  hvut2290Annual: money,
  otherFixedMonthly: money,
  maintenanceReservePerMile: money,
  annualInspectionExpiresAt: optionalDate,
  irpExpiresAt: optionalDate,
  insuranceExpiresAt: optionalDate,
  iftaDecalExpiresAt: optionalDate,
  notes: optionalText,
});

export async function saveTruck(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const parsed = truckSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };

    const { id, irpAnnual, ucrAnnual, hvut2290Annual, year, odometer, ...rest } = parsed.data;
    const data = {
      ...rest,
      year: year ? Math.trunc(year) : null,
      odometer: odometer ? Math.trunc(odometer) : null,
      irpMonthly: round2(irpAnnual / 12),
      ucrMonthly: round2(ucrAnnual / 12),
      hvut2290Monthly: round2(hvut2290Annual / 12),
    };

    const duplicate = await db.truck.findFirst({
      where: { companyId: user.companyId, unitNumber: data.unitNumber, NOT: id ? { id } : undefined },
      select: { id: true },
    });
    if (duplicate) return { ok: false, error: "validation.invalid", fieldErrors: { unitNumber: "validation.invalid" } };

    // Leitura nova de odômetro: marca a data para a estimativa da manutenção recomeçar daqui
    const current = id ? await db.truck.findFirst({ where: { id, companyId: user.companyId }, select: { odometer: true } }) : null;
    const odometerChanged = data.odometer != null && data.odometer !== (current?.odometer ?? null);
    const withReading = odometerChanged ? { ...data, odometerUpdatedAt: new Date() } : data;

    if (id) await db.truck.update({ where: { id, companyId: user.companyId }, data: withReading });
    else await db.truck.create({ data: { ...withReading, companyId: user.companyId } });

    revalidatePath("/fleet/trucks");
    return { ok: true };
  });
}

export async function deleteTruck(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    try {
      await db.truck.delete({ where: { id, companyId: user.companyId } });
    } catch (e) {
      if (isForeignKeyError(e)) return { ok: false, error: "trucks.inUse" };
      throw e;
    }
    revalidatePath("/fleet/trucks");
    return { ok: true };
  });
}

// ─── Trailers ───────────────────────────────────────────────────

const TRAILER_TYPES = ["DRY_VAN", "REEFER", "FLATBED", "STEP_DECK", "CHASSIS_CONTAINER", "TANKER", "CONESTOGA", "OTHER"] as const;

const trailerSchema = z.object({
  id: optionalText,
  unitNumber: requiredText,
  type: z.enum(TRAILER_TYPES),
  vin: optionalText,
  plate: optionalText,
  plateState: stateCode,
  year: optionalNumber,
  make: optionalText,
  lengthFt: optionalNumber,
  status: z.enum(ASSET_STATUS).default("ACTIVE"),
  monthlyPayment: money,
  reeferGallonsPerHour: optionalNumber,
  annualInspectionExpiresAt: optionalDate,
  irpExpiresAt: optionalDate,
  insuranceExpiresAt: optionalDate,
  notes: optionalText,
});

export async function saveTrailer(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const parsed = trailerSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };

    const { id, year, lengthFt, reeferGallonsPerHour, ...rest } = parsed.data;
    const data = {
      ...rest,
      year: year ? Math.trunc(year) : null,
      lengthFt: lengthFt ? Math.trunc(lengthFt) : null,
      // Consumo de refrigeração só faz sentido para reefer
      reeferGallonsPerHour: rest.type === "REEFER" ? reeferGallonsPerHour : null,
    };

    const duplicate = await db.trailer.findFirst({
      where: { companyId: user.companyId, unitNumber: data.unitNumber, NOT: id ? { id } : undefined },
      select: { id: true },
    });
    if (duplicate) return { ok: false, error: "validation.invalid", fieldErrors: { unitNumber: "validation.invalid" } };

    if (id) await db.trailer.update({ where: { id, companyId: user.companyId }, data });
    else await db.trailer.create({ data: { ...data, companyId: user.companyId } });

    revalidatePath("/fleet/trailers");
    return { ok: true };
  });
}

export async function deleteTrailer(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    try {
      await db.trailer.delete({ where: { id, companyId: user.companyId } });
    } catch (e) {
      if (isForeignKeyError(e)) return { ok: false, error: "trailers.inUse" };
      throw e;
    }
    revalidatePath("/fleet/trailers");
    return { ok: true };
  });
}

// ─── Motoristas ─────────────────────────────────────────────────

const driverSchema = z
  .object({
    id: optionalText,
    firstName: requiredText,
    lastName: requiredText,
    email: optionalText,
    phone: optionalText,
    type: z.enum(["COMPANY_DRIVER", "OWNER_OPERATOR"]),
    cdlNumber: optionalText,
    cdlState: stateCode,
    cdlExpiresAt: optionalDate,
    medicalExpiresAt: optionalDate,
    clearinghouseExpiresAt: optionalDate,
    hiredAt: optionalDate,
    active: checkbox,
    defaultTruckId: optionalText,
    payModel: z.enum(["PER_MILE", "PERCENT_OF_GROSS", "FLAT_PER_DAY", "FLAT_PER_TRIP"]),
    payPerLoadedMile: optionalNumber,
    payPerEmptyMile: optionalNumber,
    payPercentOfGross: optionalNumber,
    payFlatAmount: optionalNumber,
    notes: optionalText,
  })
  // O campo do modelo escolhido é obrigatório; os demais são descartados
  .superRefine((d, ctx) => {
    const required: Record<typeof d.payModel, keyof typeof d> = {
      PER_MILE: "payPerLoadedMile",
      PERCENT_OF_GROSS: "payPercentOfGross",
      FLAT_PER_DAY: "payFlatAmount",
      FLAT_PER_TRIP: "payFlatAmount",
    };
    const field = required[d.payModel];
    if (d[field] === null || d[field] === undefined) {
      ctx.addIssue({ code: "custom", path: [field], message: "validation.required" });
    }
    if (d.payModel === "PERCENT_OF_GROSS" && (d.payPercentOfGross ?? 0) > 100) {
      ctx.addIssue({ code: "custom", path: ["payPercentOfGross"], message: "validation.invalid" });
    }
  });

export async function saveDriver(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const parsed = driverSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };

    const { id, ...d } = parsed.data;
    const data = {
      ...d,
      defaultTruckId: d.defaultTruckId && d.defaultTruckId !== "none" ? d.defaultTruckId : null,
      payPerLoadedMile: d.payModel === "PER_MILE" ? d.payPerLoadedMile : null,
      payPerEmptyMile: d.payModel === "PER_MILE" ? d.payPerEmptyMile : null,
      payPercentOfGross: d.payModel === "PERCENT_OF_GROSS" ? d.payPercentOfGross : null,
      payFlatAmount: d.payModel === "FLAT_PER_DAY" || d.payModel === "FLAT_PER_TRIP" ? d.payFlatAmount : null,
    };

    if (data.defaultTruckId) {
      const owns = await db.truck.count({ where: { id: data.defaultTruckId, companyId: user.companyId } });
      if (!owns) return { ok: false, error: "validation.invalid" };
    }

    if (id) await db.driver.update({ where: { id, companyId: user.companyId }, data });
    else await db.driver.create({ data: { ...data, companyId: user.companyId } });

    revalidatePath("/fleet/drivers");
    return { ok: true };
  });
}

export async function deleteDriver(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    try {
      await db.driver.delete({ where: { id, companyId: user.companyId } });
    } catch (e) {
      if (isForeignKeyError(e)) return { ok: false, error: "drivers.inUse" };
      throw e;
    }
    revalidatePath("/fleet/drivers");
    return { ok: true };
  });
}
