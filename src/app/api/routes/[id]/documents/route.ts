import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { apiUser } from "@/server/api-auth";
import { ACCEPTED_MIME, StorageNotConfiguredError, uploadDocument } from "@/server/receipts/storage";

const MAX_BYTES = 4.4 * 1024 * 1024;
// Fatura e POD digital são gerados pelo sistema; o escritório anexa os demais (ou um POD em papel)
const KINDS = ["RATE_CON", "BOL", "POD", "OTHER"] as const;

/**
 * Escritório: anexa documento à carga (multipart: file, kind).
 * Rate Con vai para documents/{companyId}/rate-cons/; os demais para .../routes/{routeId}/.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("routes:write");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = String(form?.get("kind") ?? "") as (typeof KINDS)[number];
  if (!(file instanceof File) || !KINDS.includes(kind)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!ACCEPTED_MIME.includes(mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });
  if (!(await db.route.count({ where: { id, companyId: user.companyId } }))) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const folder = kind === "RATE_CON" ? `${user.companyId}/rate-cons` : `${user.companyId}/routes/${id}`;
    const path = await uploadDocument(folder, { bytes: Buffer.from(await file.arrayBuffer()), mime });
    await db.routeDocument.create({ data: { companyId: user.companyId, routeId: id, kind, path, name: file.name.slice(0, 200) || `${kind}.pdf`, mime } });
    revalidatePath(`/routes/${id}`);
    revalidatePath("/driver");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[routes/documents]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}
