import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { getDriverSession } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { ACCEPTED_MIME, StorageNotConfiguredError, uploadDocument, uploadReceipt } from "@/server/receipts/storage";
import { scanReceipt, scannerEnabled } from "@/server/receipts/scanner";

export const maxDuration = 60;

// O app comprime fotos antes de enviar; o limite real da Vercel é ~4,5 MB por requisição
const MAX_BYTES = 4.4 * 1024 * 1024;
const KINDS = ["receipt", "bol", "pod", "dvir"] as const;
type Kind = (typeof KINDS)[number];

/**
 * Uploads do app do motorista (multipart: file, kind e campos do tipo):
 * - receipt: recibo de gasto → lê com IA e cria DriverExpense "em análise" (paidBy obrigatório);
 * - bol / pod: documento da carga ativa → RouteDocument no bucket "documents";
 * - dvir: foto de defeito → devolve o caminho para anexar à inspeção.
 */
export async function POST(request: NextRequest) {
  const driver = await getDriverSession();
  if (!driver) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind") as Kind | null;
  if (!(file instanceof File) || !kind || !KINDS.includes(kind)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!ACCEPTED_MIME.includes(mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });
  if (kind === "dvir" && mime === "application/pdf") return NextResponse.json({ error: "bad_type" }, { status: 415 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const name = file.name.slice(0, 200) || `${kind}.${mime === "application/pdf" ? "pdf" : "jpg"}`;

  try {
    if (kind === "dvir") {
      const path = await uploadDocument(`${driver.companyId}/dvir`, { bytes, mime });
      return NextResponse.json({ path });
    }

    const ctx = await getDriverContext(driver);

    if (kind === "bol" || kind === "pod") {
      const routeId = String(form?.get("routeId") ?? "");
      if (!ctx.route || ctx.route.id !== routeId) return NextResponse.json({ error: "no_route" }, { status: 409 });
      const path = await uploadDocument(`${driver.companyId}/routes/${routeId}`, { bytes, mime });
      const doc = await db.routeDocument.create({
        data: { companyId: driver.companyId, routeId, driverId: driver.id, kind: kind === "bol" ? "BOL" : "POD", path, name, mime },
      });
      revalidatePath("/driver");
      revalidatePath(`/routes/${routeId}`);
      return NextResponse.json({ id: doc.id });
    }

    // Recibo de gasto
    const paidBy = form?.get("paidBy") === "DRIVER" ? "DRIVER" : form?.get("paidBy") === "COMPANY_CARD" ? "COMPANY_CARD" : null;
    if (!paidBy) return NextResponse.json({ error: "invalid" }, { status: 400 });
    const note = String(form?.get("note") ?? "").trim().slice(0, 500) || null;
    const path = await uploadReceipt(driver.companyId, { bytes, mime });

    let scan = null;
    if (scannerEnabled()) {
      try {
        scan = await scanReceipt({ bytes, mime });
      } catch (e) {
        console.error("[driver/receipt scan]", (e as Error).message);
      }
    }
    const expense = await db.driverExpense.create({
      data: {
        companyId: driver.companyId,
        driverId: driver.id,
        truckId: ctx.truck?.id ?? null,
        routeId: ctx.route?.id ?? null,
        paidBy,
        note,
        receiptPath: path,
        receiptName: name,
        receiptMime: mime,
        scan: scan ?? Prisma.DbNull,
        amount: scan?.totalAmount ?? null,
        date: scan?.date ? new Date(`${scan.date}T00:00:00Z`) : null,
        vendor: scan?.vendor ?? null,
        category: scan?.category ?? null,
        state: scan?.state ?? null,
        gallons: scan?.gallons ?? null,
        pricePerGallon: scan?.pricePerGallon ?? null,
      },
    });
    revalidatePath("/driver/expenses");
    revalidatePath("/reconciliation");
    return NextResponse.json({ id: expense.id, scan });
  } catch (e) {
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[driver/upload]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}
