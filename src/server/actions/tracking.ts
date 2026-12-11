"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { runAction, type ActionResult } from "@/server/action-utils";
import { newTrackingToken } from "@/server/tracking/token";

/** Token do link de rastreio da carga; cargas antigas (sem token) ganham um na primeira cópia. */
export async function getTrackingToken(routeId: string): Promise<ActionResult<{ token: string; enabled: boolean; showPod: boolean }>> {
  return runAction(async () => {
    const user = await assertPermission("routes:read");
    const r = await db.route.findFirst({ where: { id: routeId, companyId: user.companyId }, select: { trackingToken: true, trackingEnabled: true, trackingShowPod: true } });
    if (!r) return { ok: false, error: "validation.invalid" };
    let token = r.trackingToken;
    if (!token) {
      token = newTrackingToken();
      await db.route.update({ where: { id: routeId }, data: { trackingToken: token } });
    }
    return { ok: true, data: { token, enabled: r.trackingEnabled, showPod: r.trackingShowPod } };
  });
}

/** Liga/desliga o link público e a liberação do POD assinado para o broker. */
export async function setTracking(routeId: string, patch: { enabled?: boolean; showPod?: boolean }): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const data = {
      ...(typeof patch.enabled === "boolean" ? { trackingEnabled: patch.enabled } : {}),
      ...(typeof patch.showPod === "boolean" ? { trackingShowPod: patch.showPod } : {}),
    };
    const res = await db.route.updateMany({ where: { id: routeId, companyId: user.companyId }, data });
    if (!res.count) return { ok: false, error: "validation.invalid" };
    revalidatePath(`/routes/${routeId}`);
    return { ok: true };
  });
}
