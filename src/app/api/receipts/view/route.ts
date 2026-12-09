import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { apiUser } from "@/server/api-auth";
import { SIGNED_URL_SECONDS, belongsToCompany, signedReceiptUrl } from "@/server/receipts/storage";

/**
 * GET ?id={transactionId} (ou ?path= para um arquivo recém-enviado ainda sem lançamento)
 * → { url, mime, name, expiresIn }: URL assinada válida por 60 minutos.
 * Com &download=1 a URL força o download com o nome original.
 */
export async function GET(request: NextRequest) {
  const user = await apiUser("finance:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const id = sp.get("id");
  let receipt: { path: string; mime: string | null; name: string | null } | null = null;
  if (id) {
    const tx = await db.transaction.findFirst({
      where: { id, companyId: user.companyId },
      select: { receiptPath: true, receiptMime: true, receiptName: true },
    });
    if (tx?.receiptPath) receipt = { path: tx.receiptPath, mime: tx.receiptMime, name: tx.receiptName };
  } else {
    const path = sp.get("path");
    if (path && belongsToCompany(path, user.companyId)) receipt = { path, mime: sp.get("mime"), name: null };
  }
  if (!receipt) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const url = await signedReceiptUrl(receipt.path, { download: sp.get("download") === "1" ? (receipt.name ?? "receipt") : undefined });
    return NextResponse.json({ url, mime: receipt.mime, name: receipt.name, expiresIn: SIGNED_URL_SECONDS });
  } catch (e) {
    console.error("[receipts/view]", (e as Error).message);
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
