import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { apiUser } from "@/server/api-auth";
import { can } from "@/lib/permissions";
import { signedDocumentUrl, signedReceiptUrl } from "@/server/receipts/storage";

/**
 * Escritório: URL assinada (60 min) de documentos operacionais.
 * ?type=vehicle|route|dvir|expense &id=… (&i= índice da foto do DVIR) (&download=1)
 */
export async function GET(request: NextRequest) {
  const user = await apiUser("fleet:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const id = sp.get("id") ?? "";
  const type = sp.get("type");
  const companyId = user.companyId;

  let file: { path: string; mime: string; name: string; bucket: "documents" | "receipts" } | null = null;
  if (type === "vehicle") {
    const d = await db.vehicleDocument.findFirst({ where: { id, companyId } });
    if (d) file = { ...d, bucket: "documents" };
  } else if (type === "route") {
    const d = await db.routeDocument.findFirst({ where: { id, companyId } });
    if (d) file = { ...d, bucket: "documents" };
  } else if (type === "dvir") {
    const d = await db.dvirInspection.findFirst({ where: { id, companyId } });
    const path = d?.photoPaths[Number(sp.get("i") ?? 0)];
    if (path) file = { path, mime: "image/jpeg", name: "dvir.jpg", bucket: "documents" };
  } else if (type === "expense") {
    // Recibo é dado financeiro: o despacho (sem finance:read) não abre
    if (!can(user.role, "finance:read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const d = await db.driverExpense.findFirst({ where: { id, companyId } });
    if (d) file = { path: d.receiptPath, mime: d.receiptMime, name: d.receiptName, bucket: "receipts" };
  }
  if (!file) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const download = sp.get("download") === "1" ? file.name : undefined;
    const url = file.bucket === "documents" ? await signedDocumentUrl(file.path, 600, download) : await signedReceiptUrl(file.path, { download });
    return NextResponse.json({ url, mime: file.mime, name: file.name });
  } catch (e) {
    console.error("[documents/view]", (e as Error).message);
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
