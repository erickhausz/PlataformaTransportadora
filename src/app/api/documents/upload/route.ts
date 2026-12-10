import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { VEHICLE_DOC_TYPES } from "@/lib/dvir";
import { apiUser } from "@/server/api-auth";
import { ACCEPTED_MIME, StorageNotConfiguredError, uploadDocument } from "@/server/receipts/storage";

const MAX_BYTES = 4.4 * 1024 * 1024;

/**
 * Escritório: documento do porta-luvas digital de um caminhão ou trailer
 * (multipart: file, type, truckId | trailerId, expiresAt opcional).
 */
export async function POST(request: NextRequest) {
  const user = await apiUser("fleet:write");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const type = String(form?.get("type") ?? "");
  const truckId = (form?.get("truckId") as string) || null;
  const trailerId = (form?.get("trailerId") as string) || null;
  const expiresAt = String(form?.get("expiresAt") ?? "");
  if (!(file instanceof File) || !(VEHICLE_DOC_TYPES as readonly string[]).includes(type) || (!truckId && !trailerId)) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!ACCEPTED_MIME.includes(mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });

  const owner = truckId
    ? await db.truck.count({ where: { id: truckId, companyId: user.companyId } })
    : await db.trailer.count({ where: { id: trailerId!, companyId: user.companyId } });
  if (!owner) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const path = await uploadDocument(`${user.companyId}/vehicles`, { bytes: Buffer.from(await file.arrayBuffer()), mime });
    await db.vehicleDocument.create({
      data: {
        companyId: user.companyId,
        truckId,
        trailerId: truckId ? null : trailerId,
        type: type as (typeof VEHICLE_DOC_TYPES)[number],
        name: file.name.slice(0, 200),
        path,
        mime,
        size: file.size,
        expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(expiresAt) ? new Date(`${expiresAt}T00:00:00Z`) : null,
      },
    });
    revalidatePath(truckId ? `/fleet/trucks/${truckId}` : `/fleet/trailers/${trailerId}`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[documents/upload]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}
