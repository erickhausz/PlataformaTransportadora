"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { runAction, type ActionResult } from "@/server/action-utils";
import { DriverUnauthorizedError, assertDriver, clearDriverSession, loginWithPin } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { applyRouteStatus } from "@/server/routes/status";
import { DVIR_ITEMS } from "@/lib/dvir";

/** runAction + sessão do motorista expirada vira erro amigável. */
function driverAction<T>(fn: () => Promise<ActionResult<T>>) {
  return runAction(async () => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof DriverUnauthorizedError) return { ok: false, error: "driverApp.sessionExpired" };
      throw e;
    }
  });
}

const geo = {
  lat: z.number().min(-90).max(90).nullable().default(null),
  lon: z.number().min(-180).max(180).nullable().default(null),
  accuracy: z.number().min(0).nullable().default(null),
};

// ─── Login ──────────────────────────────────────────────────────

export async function driverLogin(input: { driverId: string; pin: string }): Promise<ActionResult> {
  return runAction(async () => {
    const res = await loginWithPin(String(input.driverId ?? ""), String(input.pin ?? ""));
    return res.ok ? { ok: true } : { ok: false, error: `driverApp.login.${res.error}` };
  });
}

export async function driverLogout() {
  await clearDriverSession();
  redirect("/driver/login");
}

// ─── Check-in / check-out (detention) ───────────────────────────

const EVENT_ORDER = ["PICKUP_CHECK_IN", "PICKUP_CHECK_OUT", "DELIVERY_CHECK_IN", "DELIVERY_CHECK_OUT"] as const;
const eventSchema = z.object({ routeId: z.string().min(1), type: z.enum(EVENT_ORDER), ...geo });

/**
 * Registra chegada/saída com horário do servidor (o relógio do celular pode estar errado)
 * e o GPS do navegador. Saída da coleta põe a carga em trânsito; saída da entrega a marca
 * como entregue, o que confirma os lançamentos previstos no financeiro.
 */
export async function recordRouteEvent(input: z.input<typeof eventSchema>): Promise<ActionResult> {
  return driverAction(async () => {
    const driver = await assertDriver();
    const parsed = eventSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const d = parsed.data;

    const route = await db.route.findFirst({
      where: { id: d.routeId, companyId: driver.companyId, driverId: driver.id, status: { in: ["BOOKED", "IN_TRANSIT"] } },
      include: { events: { select: { type: true } } },
    });
    if (!route) return { ok: false, error: "driverApp.noActiveRoute" };
    const done = new Set(route.events.map((e) => e.type));
    if (done.has(d.type)) return { ok: false, error: "driverApp.alreadyRecorded" };
    const idx = EVENT_ORDER.indexOf(d.type);
    // Saída exige a chegada correspondente (sem ela não há como medir a espera)
    if (idx % 2 === 1 && !done.has(EVENT_ORDER[idx - 1])) return { ok: false, error: "driverApp.checkInFirst" };

    const now = new Date();
    await db.routeEvent.create({
      data: { companyId: driver.companyId, routeId: route.id, driverId: driver.id, type: d.type, at: now, lat: d.lat, lon: d.lon, accuracyM: d.accuracy },
    });
    // Última posição conhecida: alimenta o mapa do link de rastreio do broker
    if (d.lat !== null && d.lon !== null) {
      await db.route.update({ where: { id: route.id }, data: { lastKnownLocation: { lat: d.lat, lon: d.lon }, lastLocationUpdatedAt: now } });
    }
    if (d.type === "PICKUP_CHECK_OUT" && route.status === "BOOKED") await applyRouteStatus(driver.companyId, route.id, "IN_TRANSIT", null);
    if (d.type === "DELIVERY_CHECK_OUT") {
      await db.route.update({ where: { id: route.id }, data: { deliveryDate: now } });
      await applyRouteStatus(driver.companyId, route.id, "DELIVERED", null);
    }

    revalidatePath("/driver");
    revalidatePath(`/routes/${route.id}`);
    revalidatePath("/reconciliation");
    return { ok: true };
  });
}

// ─── Odômetro e estados (IFTA) ─────────────────────────────────

const odometerSchema = z.object({ type: z.enum(["ODOMETER_START", "ODOMETER_END"]), odometer: z.number().int().min(0).max(9_999_999), ...geo });

/** Lança o odômetro e atualiza a quilometragem do caminhão (base da manutenção preventiva). */
export async function logOdometer(input: z.input<typeof odometerSchema>): Promise<ActionResult> {
  return driverAction(async () => {
    const driver = await assertDriver();
    const parsed = odometerSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const ctx = await getDriverContext(driver);
    if (!ctx.truck) return { ok: false, error: "driverApp.noTruck" };
    // Odômetro não volta: valor menor que o registrado costuma ser erro de digitação
    if (ctx.truck.odometer && parsed.data.odometer < ctx.truck.odometer) return { ok: false, error: "driverApp.odometerLower" };

    await db.$transaction([
      db.driverLog.create({
        data: {
          companyId: driver.companyId,
          driverId: driver.id,
          truckId: ctx.truck.id,
          routeId: ctx.route?.id ?? null,
          type: parsed.data.type,
          odometer: parsed.data.odometer,
          lat: parsed.data.lat,
          lon: parsed.data.lon,
        },
      }),
      db.truck.update({ where: { id: ctx.truck.id }, data: { odometer: parsed.data.odometer, odometerUpdatedAt: new Date() } }),
    ]);
    revalidatePath("/driver/expenses");
    revalidatePath("/maintenance", "layout");
    return { ok: true };
  });
}

const stateSchema = z.object({ state: z.string().regex(/^[A-Z]{2}$/), odometer: z.number().int().min(0).max(9_999_999).nullable().default(null), ...geo });

/** Passagem de estado: data/hora, GPS e odômetro opcional para o relatório trimestral do IFTA. */
export async function logStateEntry(input: z.input<typeof stateSchema>): Promise<ActionResult> {
  return driverAction(async () => {
    const driver = await assertDriver();
    const parsed = stateSchema.safeParse({ ...input, state: String(input.state ?? "").toUpperCase() });
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const ctx = await getDriverContext(driver);
    await db.driverLog.create({
      data: {
        companyId: driver.companyId,
        driverId: driver.id,
        truckId: ctx.truck?.id ?? null,
        routeId: ctx.route?.id ?? null,
        type: "STATE_ENTRY",
        state: parsed.data.state,
        odometer: parsed.data.odometer,
        lat: parsed.data.lat,
        lon: parsed.data.lon,
      },
    });
    revalidatePath("/driver/expenses");
    return { ok: true };
  });
}

// ─── Inspeção DVIR ──────────────────────────────────────────────

const dvirSchema = z.object({
  kind: z.enum(["PRE_TRIP", "POST_TRIP"]),
  items: z.record(z.enum(DVIR_ITEMS), z.enum(["OK", "DEFECT"])),
  notes: z.string().trim().max(1000).nullable().default(null),
  photoPaths: z.array(z.string()).max(6).default([]),
  odometer: z.number().int().min(0).max(9_999_999).nullable().default(null),
});

/** Inspeção pré/pós-viagem. Defeito exige observação e foto, e gera alerta no escritório. */
export async function submitInspection(input: z.input<typeof dvirSchema>): Promise<ActionResult> {
  return driverAction(async () => {
    const driver = await assertDriver();
    const parsed = dvirSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const d = parsed.data;
    if (DVIR_ITEMS.some((k) => !d.items[k])) return { ok: false, error: "driverApp.dvir.incomplete" };
    const hasDefects = DVIR_ITEMS.some((k) => d.items[k] === "DEFECT");
    if (hasDefects && (!d.notes || d.photoPaths.length === 0)) return { ok: false, error: "driverApp.dvir.defectNeedsProof" };
    // Só arquivos que o próprio upload gerou: pasta da empresa + UUID (sem "..", sem outra pasta)
    const dvirPath = new RegExp(`^${driver.companyId}/dvir/[0-9a-f-]{36}\\.(jpg|jpeg|png|webp|heic|heif)$`);
    if (d.photoPaths.some((p) => !dvirPath.test(p))) return { ok: false, error: "validation.invalid" };

    const ctx = await getDriverContext(driver);
    if (!ctx.truck) return { ok: false, error: "driverApp.noTruck" };
    await db.dvirInspection.create({
      data: {
        companyId: driver.companyId,
        driverId: driver.id,
        truckId: ctx.truck.id,
        trailerId: ctx.trailer?.id ?? null,
        kind: d.kind,
        items: d.items as Prisma.InputJsonValue,
        hasDefects,
        notes: d.notes,
        photoPaths: d.photoPaths,
        odometer: d.odometer,
      },
    });
    revalidatePath("/driver/inspection");
    revalidatePath("/reconciliation");
    return { ok: true };
  });
}
