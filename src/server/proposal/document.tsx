import "server-only";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { ACCESSORIALS, PROPOSAL_TEXT, QUOTE_VALID_DAYS, type ProposalLang } from "./text";

const NAVY = "#16254b";
const GOLD = "#b57e34";
const MUTED = "#5b6475";
const LINE = "#e3e6ec";

const s = StyleSheet.create({
  page: { paddingTop: 26, paddingBottom: 40, paddingHorizontal: 40, fontSize: 8.6, fontFamily: "Helvetica", color: "#1b2230", lineHeight: 1.32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 2, borderBottomColor: GOLD, paddingBottom: 8 },
  logo: { width: 84, height: 53, objectFit: "contain" },
  titleBox: { alignItems: "flex-end" },
  title: { fontSize: 17, fontFamily: "Helvetica-Bold", color: NAVY, lineHeight: 1.2, marginBottom: 4 },
  meta: { fontSize: 9, color: MUTED, marginTop: 2 },
  metaStrong: { fontFamily: "Helvetica-Bold", color: "#1b2230" },
  parties: { flexDirection: "row", gap: 16, marginTop: 9 },
  party: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8 },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 3 },
  partyName: { fontSize: 11, fontFamily: "Helvetica-Bold", color: NAVY },
  intro: { marginTop: 8 },
  h2: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: NAVY, marginTop: 8, marginBottom: 3 },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 2 },
  // Dados do transporte em duas colunas (cabe tudo numa página)
  detailGrid: { flexDirection: "row", flexWrap: "wrap", columnGap: 18 },
  detailCell: { width: "48%", flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 2 },
  cellLabel: { width: "45%", color: MUTED },
  cellValue: { width: "55%", fontFamily: "Helvetica-Bold" },
  priceBox: { borderWidth: 1, borderColor: NAVY, borderRadius: 6, marginTop: 4 },
  priceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3.5, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: LINE },
  priceTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: NAVY,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
  },
  totalText: { color: "#ffffff", fontSize: 12, fontFamily: "Helvetica-Bold" },
  bullet: { flexDirection: "row", marginBottom: 1.5 },
  bulletDot: { width: 10, color: GOLD, fontFamily: "Helvetica-Bold" },
  bulletText: { flex: 1 },
  signs: { flexDirection: "row", gap: 24, marginTop: 22 },
  signBox: { flex: 1, borderTopWidth: 1, borderTopColor: "#1b2230", paddingTop: 4, fontSize: 8.5, color: MUTED },
  footerLeft: { position: "absolute", bottom: 22, left: 40, fontSize: 7.5, color: MUTED },
  cols: { flexDirection: "row", gap: 18 },
  col: { flex: 1 },
  footerLine: { position: "absolute", bottom: 34, left: 40, right: 40, borderTopWidth: 1, borderTopColor: LINE },
});

export type ProposalData = {
  number: string;
  date: Date;
  company: { name: string; usdot: string | null; mc: string | null };
  customer: { name: string | null; contact: string | null; email: string | null; phone: string | null; terms: number };
  origin: string;
  stops: string[];
  destination: string;
  pickupDate: Date | null;
  equipment: string;
  loadedMiles: number;
  transitDays: number;
  reference: string | null;
  rate: number;
};

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Bullets({ items }: { items: readonly string[] }) {
  return (
    <View>
      {items.map((it, i) => (
        <View key={i} style={s.bullet} wrap={false}>
          <Text style={s.bulletDot}>•</Text>
          <Text style={s.bulletText}>{it}</Text>
        </View>
      ))}
    </View>
  );
}

/** Proposta de frete em PDF (carta US Letter) com a identidade da CSL Deliveries. */
export function ProposalDocument({ data, lang, logo }: { data: ProposalData; lang: ProposalLang; logo: Buffer | null }) {
  const t = PROPOSAL_TEXT[lang];
  const locale = lang === "pt" ? "pt-BR" : lang === "es" ? "es-US" : "en-US";
  const fmtDate = (d: Date) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(d);
  const validUntil = new Date(data.date.getTime() + QUOTE_VALID_DAYS * 86_400_000);
  const customerName = data.customer.name ?? (lang === "pt" ? "seu time" : lang === "es" ? "su equipo" : "your team");
  const vars = { customer: customerName, company: data.company.name, terms: data.customer.terms, validDays: QUOTE_VALID_DAYS };
  const rpm = data.loadedMiles > 0 ? data.rate / data.loadedMiles : 0;

  const details: [string, string][] = [
    [t.origin, data.origin],
    ...(data.stops.length ? ([[t.stops, data.stops.join("  ·  ")]] as [string, string][]) : []),
    [t.destination, data.destination],
    [t.pickupDate, data.pickupDate ? fmtDate(data.pickupDate) : "—"],
    [t.equipment, data.equipment],
    [t.loadedMiles, `${Math.round(data.loadedMiles).toLocaleString("en-US")} mi`],
    [t.transit, t.days(Math.max(1, Math.ceil(data.transitDays)))],
    ...(data.reference ? ([[t.reference, data.reference]] as [string, string][]) : []),
  ];

  return (
    <Document title={`${t.title} ${data.number}`} author={data.company.name} language={locale}>
      <Page size="LETTER" style={s.page}>
        <View style={s.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf não aceita alt */}
          {logo ? <Image src={logo} style={s.logo} /> : <Text style={s.title}>{data.company.name}</Text>}
          <View style={s.titleBox}>
            <Text style={s.title}>{t.title}</Text>
            <Text style={s.meta}>
              {t.proposalNo} <Text style={s.metaStrong}>{data.number}</Text>
            </Text>
            <Text style={s.meta}>
              {t.date}: {fmtDate(data.date)}
            </Text>
            <Text style={s.meta}>
              {t.validUntil}: <Text style={s.metaStrong}>{fmtDate(validUntil)}</Text>
            </Text>
          </View>
        </View>

        <View style={s.parties}>
          <View style={s.party}>
            <Text style={s.label}>{t.preparedFor}</Text>
            <Text style={s.partyName}>{data.customer.name ?? "—"}</Text>
            {data.customer.contact && (
              <Text>
                {t.attention} {data.customer.contact}
              </Text>
            )}
            {data.customer.email && <Text style={{ color: MUTED }}>{data.customer.email}</Text>}
            {data.customer.phone && <Text style={{ color: MUTED }}>{data.customer.phone}</Text>}
          </View>
          <View style={s.party}>
            <Text style={s.label}>{t.carrier}</Text>
            <Text style={s.partyName}>{data.company.name}</Text>
            <Text style={{ color: MUTED }}>
              {[data.company.usdot && `${t.usdot} ${data.company.usdot}`, data.company.mc && `${t.mc} ${data.company.mc}`].filter(Boolean).join("  ·  ")}
            </Text>
          </View>
        </View>

        <Text style={s.intro}>{t.intro(vars)}</Text>

        <Text style={s.h2}>{t.shipment}</Text>
        <View style={s.detailGrid}>
          {details.map(([k, v]) => (
            <View key={k} style={s.detailCell} wrap={false}>
              <Text style={s.cellLabel}>{k}</Text>
              <Text style={s.cellValue}>{v}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h2}>{t.pricing}</Text>
        <View style={s.priceBox} wrap={false}>
          <View style={s.priceRow}>
            <Text>{t.linehaul}</Text>
            <Text style={{ fontFamily: "Helvetica-Bold" }}>{money(data.rate)}</Text>
          </View>
          <View style={s.priceRow}>
            <Text style={{ color: MUTED }}>{t.perMile}</Text>
            <Text style={{ color: MUTED }}>{`$${rpm.toFixed(2)}/mi`}</Text>
          </View>
          {data.stops.length > 0 && (
            <View style={s.priceRow}>
              <Text style={{ color: MUTED }}>{t.stopsIncluded(data.stops.length)}</Text>
              <Text style={{ color: MUTED }}>✓</Text>
            </View>
          )}
          <View style={s.priceTotal}>
            <Text style={s.totalText}>{t.total}</Text>
            <Text style={s.totalText}>{money(data.rate)}</Text>
          </View>
        </View>

        <View style={s.cols}>
          <View style={s.col}>
            <Text style={s.h2}>{t.accessorials}</Text>
            <Bullets
              items={[
                t.acc.detention(ACCESSORIALS.detentionPerHour, ACCESSORIALS.freeHours),
                t.acc.layover(ACCESSORIALS.layoverPerDay),
                t.acc.tonu(ACCESSORIALS.tonu),
                t.acc.extraStop(ACCESSORIALS.extraStop),
                t.acc.lumper,
                t.acc.driverAssist(ACCESSORIALS.driverAssist),
              ]}
            />
          </View>
          <View style={s.col}>
            <Text style={s.h2}>{t.why}</Text>
            <Bullets items={t.whyItems} />
          </View>
        </View>

        <Text style={s.h2}>{t.terms}</Text>
        <Bullets items={t.termsItems(vars)} />

        <View wrap={false}>
          <Text style={s.h2}>{t.acceptance}</Text>
          <Text>{t.acceptanceText(vars)}</Text>
          <View style={s.signs}>
            <Text style={s.signBox}>{t.customerSign}</Text>
            <Text style={s.signBox}>
              {t.carrierSign} · {data.company.name}
            </Text>
          </View>
        </View>

        {/* Rodapé: elementos soltos com posição absoluta (fixed) repetem em toda página */}
        <View style={s.footerLine} fixed />
        <Text style={s.footerLeft} fixed>
          {`${data.company.name}${data.company.usdot ? ` · ${t.usdot} ${data.company.usdot}` : ""}${data.company.mc ? ` · ${t.mc} ${data.company.mc}` : ""} · ${data.number}`}
        </Text>
      </Page>
    </Document>
  );
}
