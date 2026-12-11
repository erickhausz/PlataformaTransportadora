import "server-only";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { BILLING_TEXT, fill, type DocLang } from "./text";
import { DetailGrid, DocFooter, DocHeader, GOLD, MUTED, NAVY, base, fmtDate, money, pdfText, type CompanyProfile } from "./common";
import { shipmentRows, type Shipment } from "./shipment";

export const INVOICE_LINE_CODES = ["FREIGHT", "DETENTION", "LUMPER", "LAYOVER", "OTHER"] as const;
export type InvoiceLineCode = (typeof INVOICE_LINE_CODES)[number];
export type InvoiceLine = { code: InvoiceLineCode; description: string | null; amount: number };

export type InvoiceData = {
  number: string;
  issuedAt: Date;
  dueDate: Date;
  termsDays: number;
  billToName: string;
  billToInfo: string | null;
  lines: InvoiceLine[];
  total: number;
  notes: string | null;
};

/** Freight Invoice no padrão americano: cobrança, dados da carga, itens, total e Remit To. */
export function InvoiceDocument({ company, shipment, invoice, lang }: { company: CompanyProfile; shipment: Shipment; invoice: InvoiceData; lang: DocLang }) {
  const t = BILLING_TEXT[lang];
  const ti = t.invoice;
  const fmt = (d: Date | null) => fmtDate(d, t.locale);
  const lane = `${shipment.route.originCity}, ${shipment.route.originState.trim()} – ${shipment.route.destCity}, ${shipment.route.destState.trim()}`;
  const remitName = company.remitToName || company.name;
  const remitAddress = company.remitToAddress || company.addressLines.join("\n");

  return (
    <Document title={`${ti.title} ${invoice.number}`} author={company.name}>
      <Page size="LETTER" style={base.page}>
        <DocHeader
          company={company}
          t={t}
          title={ti.title}
          meta={[
            [ti.number, invoice.number],
            [ti.date, fmt(invoice.issuedAt)],
            [ti.due, fmt(invoice.dueDate)],
            [ti.terms, fill(ti.net, { days: invoice.termsDays })],
            [t.loadNo, shipment.loadNumber ?? "—"],
          ]}
        />

        <View style={{ flexDirection: "row", gap: 14, marginTop: 12 }}>
          <View style={[base.box, { flex: 1 }]}>
            <Text style={base.label}>{ti.billTo}</Text>
            <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold", color: NAVY }}>{invoice.billToName}</Text>
            {invoice.billToInfo && <Text style={{ color: MUTED }}>{invoice.billToInfo}</Text>}
          </View>
          <View style={[base.box, { flex: 1, borderColor: company.remitToFactoring ? GOLD : "#e3e6ec" }]}>
            <Text style={base.label}>{ti.remitTo}</Text>
            <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold", color: NAVY }}>{remitName}</Text>
            {remitAddress && <Text style={{ color: MUTED }}>{remitAddress}</Text>}
          </View>
        </View>

        <Text style={base.h2}>{ti.shipment}</Text>
        <DetailGrid rows={shipmentRows(shipment, t, fmt)} />

        <View style={{ marginTop: 12 }} wrap={false}>
          <View style={base.tableHead}>
            <Text style={{ flex: 1 }}>{ti.description}</Text>
            <Text style={{ width: 100, textAlign: "right" }}>{ti.amount}</Text>
          </View>
          {invoice.lines.map((l, i) => (
            <View key={i} style={base.tableRow}>
              <Text style={{ flex: 1 }}>
                {fill(ti.lines[l.code], { lane })}
                {l.description ? ` — ${pdfText(l.description)}` : ""}
              </Text>
              <Text style={{ width: 100, textAlign: "right", fontFamily: "Helvetica-Bold" }}>{money(l.amount)}</Text>
            </View>
          ))}
          <View style={base.totalRow}>
            <Text style={base.totalText}>{ti.total}</Text>
            <Text style={base.totalText}>{money(invoice.total)}</Text>
          </View>
        </View>

        {company.remitToFactoring && (
          <Text style={{ marginTop: 10, padding: 6, borderWidth: 1, borderColor: GOLD, fontFamily: "Helvetica-Bold", fontSize: 8.5 }} wrap={false}>
            {ti.remitFactoring}
          </Text>
        )}

        {company.paymentInstructions && (
          <View wrap={false}>
            <Text style={base.h2}>{ti.instructions}</Text>
            <Text>{company.paymentInstructions}</Text>
          </View>
        )}

        {invoice.notes && <Text style={{ marginTop: 10 }}>{invoice.notes}</Text>}
        <Text style={{ marginTop: 12, color: MUTED }}>{ti.attached}</Text>
        <Text style={{ marginTop: 4, fontFamily: "Helvetica-Bold", color: NAVY }}>{ti.thanks}</Text>

        <DocFooter left={`${company.name} · ${invoice.number}${company.mc ? ` · ${t.mc} ${company.mc}` : ""}`} />
      </Page>
    </Document>
  );
}
