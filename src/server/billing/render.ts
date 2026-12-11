import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { downloadDocument } from "@/server/receipts/storage";
import { loadCompanyProfile, renderPdf } from "./common";
import { loadShipment } from "./shipment";
import { PodDocument } from "./pod-document";
import { InvoiceDocument, type InvoiceLine } from "./invoice-document";
import { SettlementDocument } from "./settlement-document";
import type { SettlementDetails } from "./settlement-calc";
import type { DocLang } from "./text";

/** POD da carga renderizado a partir da assinatura gravada (qualquer idioma, a qualquer momento). */
export async function renderPodPdf(companyId: string, routeId: string, lang: DocLang) {
  const sig = await db.podSignature.findFirst({ where: { routeId, companyId } });
  if (!sig) return null;
  const [company, shipment, signature, photos] = await Promise.all([
    loadCompanyProfile(companyId),
    loadShipment(companyId, routeId),
    downloadDocument(sig.signaturePath),
    // Fotos da ocorrência: só JPEG/PNG entram no PDF (o app já envia JPEG comprimido)
    Promise.all(sig.osdPhotoPaths.filter((p) => /\.(jpe?g|png)$/i.test(p)).map((p) => downloadDocument(p).catch(() => null))),
  ]);
  if (!shipment) return null;
  const checkIn = shipment.events.find((e) => e.type === "DELIVERY_CHECK_IN")?.at ?? null;
  return renderPdf(PodDocument, {
    company,
    shipment,
    lang,
    pod: {
      receiverName: sig.receiverName,
      signedAt: sig.signedAt,
      lat: sig.lat,
      lon: sig.lon,
      accuracyM: sig.accuracyM,
      osdTypes: sig.osdTypes,
      osdNotes: sig.osdNotes,
      signature,
      photos: (photos.filter((p) => p !== null) as Buffer[]).slice(0, 6),
      deliveryCheckIn: checkIn,
    },
  });
}

export async function renderInvoicePdf(companyId: string, invoiceId: string, lang: DocLang) {
  const inv = await db.invoice.findFirst({ where: { id: invoiceId, companyId } });
  if (!inv) return null;
  const [company, shipment] = await Promise.all([loadCompanyProfile(companyId), loadShipment(companyId, inv.routeId)]);
  if (!shipment) return null;
  const pdf = await renderPdf(InvoiceDocument, {
    company,
    shipment,
    lang,
    invoice: {
      number: inv.number,
      issuedAt: inv.issuedAt,
      dueDate: inv.dueDate,
      termsDays: inv.termsDays,
      billToName: inv.billToName,
      billToInfo: inv.billToInfo,
      lines: inv.lines as InvoiceLine[],
      total: num(inv.total),
      notes: inv.notes,
    },
  });
  return { pdf, invoice: inv, shipment };
}

export async function renderSettlementPdf(companyId: string, id: string, lang: DocLang) {
  const s = await db.driverSettlement.findFirst({ where: { id, companyId }, include: { driver: true } });
  if (!s) return null;
  const company = await loadCompanyProfile(companyId);
  const details = s.details as unknown as SettlementDetails & { payBasis?: string };
  const pdf = await renderPdf(SettlementDocument, {
    company,
    lang,
    data: {
      number: s.number,
      periodStart: s.periodStart,
      periodEnd: s.periodEnd,
      paidAt: s.paidAt,
      driverName: `${s.driver.firstName} ${s.driver.lastName}`,
      driverType: s.driver.type,
      payBasis: details.payBasis ?? "",
      details,
      earnings: num(s.earnings),
      reimbursements: num(s.reimbursements),
      deductions: num(s.deductions),
      netPay: num(s.netPay),
      notes: s.notes,
    },
  });
  return { pdf, settlement: s };
}

/** Resposta HTTP de PDF (inline para conferir, ou download). */
export function pdfResponse(pdf: Buffer | Uint8Array, filename: string, download: boolean) {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.\-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
