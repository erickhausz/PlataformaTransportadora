import { NextResponse, type NextRequest } from "next/server";
import { apiUser } from "@/server/api-auth";
import { parseLang } from "@/server/billing/text";
import { pdfResponse, renderInvoicePdf } from "@/server/billing/render";

export const runtime = "nodejs";

/** GET ?lang=en|pt&download=1 → Freight Invoice em PDF (sempre a partir dos dados congelados). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("finance:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const lang = parseLang(request.nextUrl.searchParams.get("lang"));
  const res = await renderInvoicePdf(user.companyId, id, lang);
  if (!res) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return pdfResponse(res.pdf, `${res.invoice.number}_${lang.toUpperCase()}.pdf`, request.nextUrl.searchParams.get("download") === "1");
}
