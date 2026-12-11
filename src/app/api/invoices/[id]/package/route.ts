import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { apiUser } from "@/server/api-auth";
import { downloadDocument } from "@/server/receipts/storage";
import { parseLang } from "@/server/billing/text";
import { pdfResponse, renderInvoicePdf, renderPodPdf } from "@/server/billing/render";
import { mergeDocuments, type MergePart } from "@/server/billing/merge";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET ?lang=en|pt → pacote único para factoring/broker, nesta ordem:
 * Fatura + Rate Con + BOL(s) + POD assinado (o digital é gerado de novo; senão os PODs anexados).
 * Arquivos que não puderam entrar (ex.: foto HEIC) voltam no cabeçalho X-Skipped-Files.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("finance:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const lang = parseLang(request.nextUrl.searchParams.get("lang"));

  const invoice = await renderInvoicePdf(user.companyId, id, lang);
  if (!invoice) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const routeId = invoice.invoice.routeId;

  const [docs, podSigned] = await Promise.all([
    db.routeDocument.findMany({ where: { routeId, companyId: user.companyId, kind: { in: ["RATE_CON", "BOL", "POD"] } }, orderBy: { createdAt: "asc" } }),
    db.podSignature.findFirst({ where: { routeId, companyId: user.companyId }, select: { documentId: true } }),
  ]);
  const load = async (kind: string) =>
    Promise.all(
      docs
        // POD digital: usa a versão renderizada no idioma pedido em vez do PDF guardado
        .filter((d) => d.kind === kind && !(kind === "POD" && podSigned && d.id === podSigned.documentId))
        .map(async (d): Promise<MergePart | null> => {
          const bytes = await downloadDocument(d.path).catch(() => null);
          return bytes ? { bytes, mime: d.mime, name: d.name } : null;
        }),
    );

  try {
    const [rateCons, bols, pods] = await Promise.all([load("RATE_CON"), load("BOL"), load("POD")]);
    const podPdf = podSigned ? await renderPodPdf(user.companyId, routeId, lang) : null;
    const parts: MergePart[] = [
      { bytes: invoice.pdf, mime: "application/pdf", name: `${invoice.invoice.number}.pdf` },
      ...rateCons.filter((p): p is MergePart => !!p),
      ...bols.filter((p): p is MergePart => !!p),
      ...(podPdf ? [{ bytes: podPdf, mime: "application/pdf", name: "POD.pdf" }] : []),
      ...pods.filter((p): p is MergePart => !!p),
    ];
    const { pdf, skipped } = await mergeDocuments(parts);
    const res = pdfResponse(pdf, `${invoice.invoice.number}_package${invoice.shipment.loadNumber ? `_${invoice.shipment.loadNumber}` : ""}.pdf`, true);
    if (skipped.length) res.headers.set("X-Skipped-Files", encodeURIComponent(skipped.join(", ")));
    return res;
  } catch (e) {
    console.error("[invoice package]", (e as Error).message);
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
