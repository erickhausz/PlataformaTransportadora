import { NextResponse, type NextRequest } from "next/server";
import { apiUser } from "@/server/api-auth";
import { parseLang } from "@/server/billing/text";
import { pdfResponse, renderSettlementPdf } from "@/server/billing/render";

export const runtime = "nodejs";

/** GET ?lang=en|pt&download=1 → Settlement Statement do acerto fechado. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("finance:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const lang = parseLang(request.nextUrl.searchParams.get("lang"));
  const res = await renderSettlementPdf(user.companyId, id, lang);
  if (!res) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const name = `${res.settlement.number}_${res.settlement.driver.lastName}_${lang.toUpperCase()}.pdf`;
  return pdfResponse(res.pdf, name, request.nextUrl.searchParams.get("download") === "1");
}
