import { NextResponse, type NextRequest } from "next/server";
import { apiUser } from "@/server/api-auth";
import { parseLang } from "@/server/billing/text";
import { pdfResponse, renderPodPdf } from "@/server/billing/render";

export const runtime = "nodejs";

/** GET ?lang=en|pt&download=1 → POD digital da carga, gerado a partir da assinatura gravada. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("routes:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const lang = parseLang(request.nextUrl.searchParams.get("lang"));
  const pdf = await renderPodPdf(user.companyId, id, lang).catch((e) => {
    console.error("[pod pdf]", (e as Error).message);
    return null;
  });
  if (!pdf) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return pdfResponse(pdf, `POD_${id.slice(-6).toUpperCase()}_${lang.toUpperCase()}.pdf`, request.nextUrl.searchParams.get("download") === "1");
}
