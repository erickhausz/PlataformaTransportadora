import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { pdfResponse, renderPodPdf } from "@/server/billing/render";

export const runtime = "nodejs";

/** POD assinado pelo link público, só quando o escritório liberou (trackingShowPod). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const route = /^[\w-]{20,40}$/.test(token)
    ? await db.route.findUnique({ where: { trackingToken: token }, select: { id: true, companyId: true, loadNumber: true, trackingEnabled: true, trackingShowPod: true } })
    : null;
  if (!route || !route.trackingEnabled || !route.trackingShowPod) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const pdf = await renderPodPdf(route.companyId, route.id, "en").catch(() => null);
  if (!pdf) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return pdfResponse(pdf, `POD_${route.loadNumber ?? route.id.slice(-6)}.pdf`, true);
}
