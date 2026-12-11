import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getDriverSession } from "@/server/driver/session";
import { applyRouteStatus } from "@/server/routes/status";
import { StorageNotConfiguredError, deleteDocuments, uploadDocument } from "@/server/receipts/storage";
import { renderPodPdf } from "@/server/billing/render";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TOTAL = 4.4 * 1024 * 1024;
const OSD = new Set(["OVER", "SHORT", "DAMAGED"]);
const coord = (v: FormDataEntryValue | null, max: number) => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) && Math.abs(n) <= max ? n : null;
};

/**
 * "Concluir entrega & gerar POD" (multipart): signature (PNG do canvas), receiverName,
 * osdTypes (lista separada por vírgula), osdNotes, photos (JPEG da avaria), lat/lon/accuracy, routeId.
 *
 * Grava a assinatura com o horário do SERVIDOR (o relógio do celular pode estar errado), gera o
 * PDF oficial do POD, anexa à carga e conclui a entrega: registra a chegada (se o motorista
 * esqueceu) e a saída, o que marca a carga como entregue e libera a fatura.
 */
export async function POST(request: NextRequest) {
  const driver = await getDriverSession();
  if (!driver) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const routeId = String(form.get("routeId") ?? "");
  const receiverName = String(form.get("receiverName") ?? "").trim().slice(0, 120);
  const signature = form.get("signature");
  const photos = form.getAll("photos").filter((p): p is File => p instanceof File && p.size > 0).slice(0, 4);
  const osdTypes = String(form.get("osdTypes") ?? "").split(",").map((s) => s.trim()).filter((s) => OSD.has(s));
  const osdNotes = String(form.get("osdNotes") ?? "").trim().slice(0, 1000) || null;
  if (!routeId || receiverName.length < 2 || !(signature instanceof File) || signature.type !== "image/png") return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (photos.some((p) => p.type !== "image/jpeg" && p.type !== "image/png")) return NextResponse.json({ error: "bad_type" }, { status: 415 });
  if (signature.size + photos.reduce((s, p) => s + p.size, 0) > MAX_TOTAL) return NextResponse.json({ error: "too_large" }, { status: 413 });
  // Avaria/falta precisa de descrição: é o que o broker exige para tratar a reclamação
  if (osdTypes.length && !osdNotes) return NextResponse.json({ error: "osd_notes" }, { status: 400 });

  const route = await db.route.findFirst({
    where: { id: routeId, companyId: driver.companyId, driverId: driver.id, status: { in: ["BOOKED", "IN_TRANSIT"] } },
    include: { events: { select: { type: true } }, podSignature: { select: { id: true } } },
  });
  if (!route) return NextResponse.json({ error: "no_route" }, { status: 409 });
  if (route.podSignature) return NextResponse.json({ error: "already_signed" }, { status: 409 });

  const lat = coord(form.get("lat"), 90);
  const lon = coord(form.get("lon"), 180);
  const accuracy = coord(form.get("accuracy"), 100_000);
  const folder = `${driver.companyId}/routes/${routeId}`;
  const uploaded: string[] = [];

  try {
    const signaturePath = await uploadDocument(folder, { bytes: Buffer.from(await signature.arrayBuffer()), mime: "image/png" });
    uploaded.push(signaturePath);
    const photoPaths: string[] = [];
    for (const p of photos) {
      const path = await uploadDocument(folder, { bytes: Buffer.from(await p.arrayBuffer()), mime: p.type });
      uploaded.push(path);
      photoPaths.push(path);
    }

    const now = new Date();
    const done = new Set(route.events.map((e) => e.type));
    // Sem coleta registrada, a carga entra em trânsito antes de ser entregue (mantém a ordem dos status)
    const missing = (["PICKUP_CHECK_IN", "PICKUP_CHECK_OUT", "DELIVERY_CHECK_IN"] as const).filter((t) => !done.has(t));
    await db.$transaction([
      ...missing.map((type) =>
        db.routeEvent.create({ data: { companyId: driver.companyId, routeId, driverId: driver.id, type, at: now, lat, lon, accuracyM: accuracy } }),
      ),
      db.podSignature.create({
        data: { companyId: driver.companyId, routeId, driverId: driver.id, receiverName, signaturePath, signedAt: now, lat, lon, accuracyM: accuracy, osdTypes, osdNotes, osdPhotoPaths: photoPaths },
      }),
    ]);

    // PDF oficial em inglês (padrão dos brokers); o escritório pode abrir em português depois
    const pdf = await renderPodPdf(driver.companyId, routeId, "en");
    if (pdf) {
      const path = await uploadDocument(folder, { bytes: Buffer.from(pdf), mime: "application/pdf" });
      const doc = await db.routeDocument.create({
        data: { companyId: driver.companyId, routeId, driverId: driver.id, kind: "POD", path, name: `POD_${route.loadNumber ?? routeId.slice(-6)}.pdf`.replace(/[^\w.\-]/g, "_"), mime: "application/pdf" },
      });
      await db.podSignature.update({ where: { routeId }, data: { documentId: doc.id } });
    }

    if (!done.has("DELIVERY_CHECK_OUT")) {
      await db.routeEvent.create({ data: { companyId: driver.companyId, routeId, driverId: driver.id, type: "DELIVERY_CHECK_OUT", at: now, lat, lon, accuracyM: accuracy } });
      await db.route.update({
        where: { id: routeId },
        data: { deliveryDate: now, ...(lat !== null && lon !== null ? { lastKnownLocation: { lat, lon }, lastLocationUpdatedAt: now } : {}) },
      });
      if (route.status === "BOOKED") await applyRouteStatus(driver.companyId, routeId, "IN_TRANSIT", null);
      await applyRouteStatus(driver.companyId, routeId, "DELIVERED", null);
    }

    revalidatePath("/driver");
    revalidatePath(`/routes/${routeId}`);
    revalidatePath("/routes");
    revalidatePath("/finance", "layout");
    return NextResponse.json({ ok: true });
  } catch (e) {
    // Assinatura não gravada: remove os arquivos soltos para não acumular lixo no bucket
    if (!(await db.podSignature.count({ where: { routeId } }))) await deleteDocuments(uploaded).catch(() => null);
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[driver/pod]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}
