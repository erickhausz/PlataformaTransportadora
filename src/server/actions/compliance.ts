"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { DRIVER_EXPIRY_FIELDS, TRAILER_EXPIRY_FIELDS, TRUCK_EXPIRY_FIELDS } from "@/lib/compliance";
import { runAction, type ActionResult } from "@/server/action-utils";

const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("driver"), id: z.string().min(1), field: z.enum(DRIVER_EXPIRY_FIELDS), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ kind: z.literal("truck"), id: z.string().min(1), field: z.enum(TRUCK_EXPIRY_FIELDS), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ kind: z.literal("trailer"), id: z.string().min(1), field: z.enum(TRAILER_EXPIRY_FIELDS), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
]);

/** "Renovar / atualizar data" direto do alerta, sem abrir o cadastro inteiro. */
export async function updateExpiry(input: z.input<typeof schema>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const { kind, id, field, date } = parsed.data;
    const data = { [field]: new Date(`${date}T00:00:00Z`) };
    const where = { id, companyId: user.companyId };
    if (kind === "driver") await db.driver.update({ where, data });
    else if (kind === "truck") await db.truck.update({ where, data });
    else await db.trailer.update({ where, data });
    revalidatePath("/dashboard");
    revalidatePath("/dispatch");
    revalidatePath("/driver/documents");
    revalidatePath(`/fleet/${kind}s/${id}`);
    return { ok: true };
  });
}

/**
 * Tira o caminhão de operação (oficina) ou devolve. Com defeito de DVIR em aberto ele não volta:
 * o defeito precisa ser resolvido na conciliação primeiro (exigência do 49 CFR 396.11).
 */
export async function setTruckOutOfService(truckId: string, outOfService: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("fleet:write");
    const truck = await db.truck.findFirst({ where: { id: truckId, companyId: user.companyId } });
    if (!truck) return { ok: false, error: "validation.invalid" };
    if (!outOfService) {
      const openDefects = await db.dvirInspection.count({ where: { truckId, hasDefects: true, resolvedAt: null } });
      if (openDefects) return { ok: false, error: "dispatch.resolveDefectsFirst" };
    }
    await db.truck.update({ where: { id: truckId }, data: { status: outOfService ? "IN_SHOP" : "ACTIVE" } });
    revalidatePath("/dispatch");
    revalidatePath("/fleet/trucks");
    return { ok: true };
  });
}
