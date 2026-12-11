import "server-only";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { BILLING_TEXT, fill, type DocLang } from "./text";
import { DetailGrid, DocFooter, DocHeader, GOLD, LINE, MUTED, base, fmtDate, pdfText, type CompanyProfile } from "./common";
import { shipmentRows, type Shipment } from "./shipment";

export type PodData = {
  receiverName: string;
  signedAt: Date;
  lat: number | null;
  lon: number | null;
  accuracyM: number | null;
  osdTypes: string[];
  osdNotes: string | null;
  signature: Buffer;
  photos: Buffer[];
  deliveryCheckIn: Date | null;
};

/** Comprovante de entrega (POD) com assinatura do recebedor, carimbo de data/hora e GPS. */
export function PodDocument({ company, shipment, pod, lang }: { company: CompanyProfile; shipment: Shipment; pod: PodData; lang: DocLang }) {
  const t = BILLING_TEXT[lang];
  const tp = t.pod;
  const fmt = (d: Date | null) => fmtDate(d, t.locale);
  // Horário com fuso: sem saber o fuso do local da entrega, mostra UTC explícito (padrão de auditoria)
  const stamp = `${fmtDate(pod.signedAt, t.locale, true)} UTC`;
  const gps =
    pod.lat !== null && pod.lon !== null
      ? `${pod.lat.toFixed(5)}, ${pod.lon.toFixed(5)}${pod.accuracyM ? ` (${fill(tp.accuracy, { m: Math.round(pod.accuracyM) })})` : ""}`
      : tp.noGps;
  const hasOsd = pod.osdTypes.length > 0;

  return (
    <Document title={`${tp.title} ${shipment.loadNumber ?? ""}`} author={company.name}>
      <Page size="LETTER" style={base.page}>
        <DocHeader
          company={company}
          t={t}
          title={tp.title}
          meta={[
            [t.loadNo, shipment.loadNumber ?? "—"],
            [tp.signedAt, stamp],
          ]}
        />

        <Text style={base.h2}>{tp.shipment}</Text>
        <DetailGrid rows={shipmentRows(shipment, t, fmt)} />

        <Text style={base.h2}>{tp.receipt}</Text>
        <View style={{ flexDirection: "row", gap: 14 }} wrap={false}>
          <View style={[base.box, { flex: 1 }]}>
            <Text style={base.label}>{tp.signature}</Text>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf não aceita alt */}
            <Image src={pod.signature} style={{ height: 90, objectFit: "contain", marginVertical: 4 }} />
            <View style={{ borderTopWidth: 1, borderTopColor: "#1b2230", paddingTop: 3 }}>
              <Text style={base.label}>{tp.receivedBy}</Text>
              <Text style={{ fontSize: 12, fontFamily: "Helvetica-Bold" }}>{pod.receiverName}</Text>
            </View>
          </View>
          <View style={[base.box, { width: 210, gap: 6 }]}>
            <View>
              <Text style={base.label}>{tp.signedAt}</Text>
              <Text style={base.strong}>{stamp}</Text>
            </View>
            {pod.deliveryCheckIn && (
              <View>
                <Text style={base.label}>{tp.checkIn}</Text>
                <Text>{`${fmtDate(pod.deliveryCheckIn, t.locale, true)} UTC`}</Text>
              </View>
            )}
            <View>
              <Text style={base.label}>{tp.gps}</Text>
              <Text>{gps}</Text>
            </View>
          </View>
        </View>

        <Text style={base.h2}>{tp.condition}</Text>
        <View style={[base.box, hasOsd ? { borderColor: "#c0392b" } : {}]} wrap={false}>
          {hasOsd ? (
            <>
              <Text style={{ fontFamily: "Helvetica-Bold", color: "#c0392b" }}>
                {tp.exceptions}: {pod.osdTypes.map((o) => tp[o as "OVER" | "SHORT" | "DAMAGED"] ?? o).join(", ")}
              </Text>
              {pod.osdNotes && (
                <Text style={{ marginTop: 3 }}>
                  {tp.notes}: {pdfText(pod.osdNotes)}
                </Text>
              )}
            </>
          ) : (
            <Text>{tp.clean}</Text>
          )}
        </View>

        {pod.photos.length > 0 && (
          <View wrap={false}>
            <Text style={base.h2}>{tp.photos}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {pod.photos.map((p, i) => (
                // eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf não aceita alt
                <Image key={i} src={p} style={{ width: 170, height: 128, objectFit: "cover", borderWidth: 1, borderColor: LINE }} />
              ))}
            </View>
          </View>
        )}

        <Text style={{ marginTop: 14, fontSize: 7.5, color: MUTED, borderTopWidth: 1, borderTopColor: GOLD, paddingTop: 5 }}>{tp.legal}</Text>

        <DocFooter left={`${company.name} · ${tp.title} · ${shipment.loadNumber ?? shipment.id.slice(-6).toUpperCase()}`} />
      </Page>
    </Document>
  );
}
