import "server-only";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { BILLING_TEXT, type DocLang } from "./text";
import { DocFooter, DocHeader, MUTED, NAVY, base, fmtDate, money, pdfText, type CompanyProfile } from "./common";
import type { SettlementDetails } from "./settlement-calc";

export type SettlementPdfData = {
  number: string;
  periodStart: Date;
  periodEnd: Date;
  paidAt: Date;
  driverName: string;
  driverType: "COMPANY_DRIVER" | "OWNER_OPERATOR";
  payBasis: string;
  details: SettlementDetails;
  earnings: number;
  reimbursements: number;
  deductions: number;
  netPay: number;
  notes: string | null;
};

function Section({ title, head, rows, total, totalLabel, empty }: { title: string; head: string[]; rows: string[][]; total: string; totalLabel: string; empty: string }) {
  const widths = head.length === 4 ? [78, 0, 150, 80] : [78, 0, 80];
  const cell = (i: number) => (widths[i] ? { width: widths[i] } : { flex: 1 });
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={[base.h2, { marginTop: 0 }]}>{title}</Text>
      <View style={base.tableHead}>
        {head.map((h, i) => (
          <Text key={h} style={[cell(i), i === head.length - 1 ? { textAlign: "right" } : {}]}>
            {h}
          </Text>
        ))}
      </View>
      {rows.length === 0 ? (
        <Text style={[base.tableRow, { color: MUTED }]}>{empty}</Text>
      ) : (
        rows.map((r, ri) => (
          <View key={ri} style={base.tableRow} wrap={false}>
            {r.map((v, i) => (
              <Text key={i} style={[cell(i), i === r.length - 1 ? { textAlign: "right", fontFamily: "Helvetica-Bold" } : {}]}>
                {pdfText(v)}
              </Text>
            ))}
          </View>
        ))
      )}
      <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingVertical: 4, paddingHorizontal: 6 }}>
        <Text style={{ color: MUTED, marginRight: 12 }}>{totalLabel}</Text>
        <Text style={{ fontFamily: "Helvetica-Bold", width: 80, textAlign: "right" }}>{total}</Text>
      </View>
    </View>
  );
}

/** Settlement Statement: cargas pagas, reembolsos aprovados, deduções e líquido. */
export function SettlementDocument({ company, data, lang }: { company: CompanyProfile; data: SettlementPdfData; lang: DocLang }) {
  const t = BILLING_TEXT[lang];
  const ts = t.settlement;
  const fmt = (d: Date | string | null) => fmtDate(d, t.locale);

  return (
    <Document title={`${ts.title} ${data.number}`} author={company.name}>
      <Page size="LETTER" style={base.page}>
        <DocHeader
          company={company}
          t={t}
          title={ts.title}
          meta={[
            [ts.number, data.number],
            [ts.period, `${fmt(data.periodStart)} – ${fmt(data.periodEnd)}`],
            [ts.paidOn, fmt(data.paidAt)],
          ]}
        />

        <View style={[base.box, { marginTop: 12, flexDirection: "row", justifyContent: "space-between" }]}>
          <View>
            <Text style={base.label}>{ts.payee}</Text>
            <Text style={{ fontSize: 12, fontFamily: "Helvetica-Bold", color: NAVY }}>{data.driverName}</Text>
            <Text style={{ color: MUTED }}>{data.driverType === "OWNER_OPERATOR" ? ts.ownerOperator : ts.companyDriver}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={base.label}>{ts.payModel}</Text>
            <Text style={base.strong}>{data.payBasis}</Text>
          </View>
        </View>

        <Section
          title={ts.earnings}
          head={[ts.date, ts.lane, ts.basis, ts.amount]}
          rows={data.details.loads.map((l) => [fmt(l.date), `${l.loadNumber ? `#${l.loadNumber} · ` : ""}${l.lane}`, l.basis, money(l.amount)])}
          total={money(data.earnings)}
          totalLabel={ts.totalEarnings}
          empty={ts.none}
        />
        <Section
          title={ts.reimbursements}
          head={[ts.date, ts.description, ts.amount]}
          rows={data.details.reimbursements.map((r) => [fmt(r.date), [r.vendor, r.description].filter(Boolean).join(" · "), money(r.amount)])}
          total={money(data.reimbursements)}
          totalLabel={ts.totalReimb}
          empty={ts.none}
        />
        <Section
          title={ts.deductions}
          head={[ts.date, ts.description, ts.amount]}
          rows={data.details.deductions.map((d) => [fmt(data.periodEnd), d.description, `-${money(d.amount)}`])}
          total={data.deductions ? `-${money(data.deductions)}` : money(0)}
          totalLabel={ts.totalDed}
          empty={ts.none}
        />

        <View style={base.totalRow} wrap={false}>
          <Text style={base.totalText}>{ts.net}</Text>
          <Text style={base.totalText}>{money(data.netPay)}</Text>
        </View>
        {data.notes && <Text style={{ marginTop: 8 }}>{data.notes}</Text>}
        <Text style={{ marginTop: 10, color: MUTED, fontSize: 8 }}>{ts.footer}</Text>

        <DocFooter left={`${company.name} · ${data.number} · ${data.driverName}`} />
      </Page>
    </Document>
  );
}
