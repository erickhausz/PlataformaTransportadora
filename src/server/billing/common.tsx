import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createElement, type ReactElement } from "react";
import { Font, Image, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { db } from "@/lib/db";
import { downloadDocument } from "@/server/receipts/storage";
import type { Prisma } from "@/generated/prisma/client";
import type { BillingText } from "./text";

// Sem hifenização automática: quebrava títulos em português ("Mo-torista")
Font.registerHyphenationCallback((word) => [word]);

export const NAVY = "#16254b";
export const GOLD = "#b57e34";
export const MUTED = "#5b6475";
export const LINE = "#e3e6ec";

export const base = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 44, paddingHorizontal: 36, fontSize: 9, fontFamily: "Helvetica", color: "#1b2230", lineHeight: 1.35 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottomWidth: 2, borderBottomColor: GOLD, paddingBottom: 8 },
  logo: { width: 84, height: 53, objectFit: "contain" },
  companyBox: { marginTop: 4, fontSize: 8, color: MUTED },
  companyName: { fontSize: 11, fontFamily: "Helvetica-Bold", color: NAVY },
  titleBox: { alignItems: "flex-end", maxWidth: "55%" },
  title: { fontSize: 17, fontFamily: "Helvetica-Bold", color: NAVY, marginBottom: 4, textAlign: "right", lineHeight: 1.2 },
  meta: { fontSize: 9, color: MUTED, marginTop: 1.5 },
  strong: { fontFamily: "Helvetica-Bold", color: "#1b2230" },
  h2: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: NAVY, marginTop: 12, marginBottom: 4 },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 2 },
  box: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 16 },
  cell: { width: "48%", flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 2.5 },
  cellLabel: { width: "40%", color: MUTED },
  cellValue: { width: "60%", fontFamily: "Helvetica-Bold" },
  tableHead: { flexDirection: "row", backgroundColor: NAVY, color: "#ffffff", fontFamily: "Helvetica-Bold", paddingVertical: 4, paddingHorizontal: 6, fontSize: 8.5 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 4, paddingHorizontal: 6 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", backgroundColor: NAVY, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 4, marginTop: 6 },
  totalText: { color: "#ffffff", fontSize: 12, fontFamily: "Helvetica-Bold" },
  footerLine: { position: "absolute", bottom: 32, left: 36, right: 36, borderTopWidth: 1, borderTopColor: LINE },
  footerLeft: { position: "absolute", bottom: 18, left: 36, fontSize: 7.5, color: MUTED },
});

/**
 * As fontes padrão do PDF (Helvetica, codificação WinAnsi) não têm seta nem ✓: viram lixo.
 * Troca pelos equivalentes que existem na fonte.
 */
export const pdfText = (s: string) => s.replace(/\s*→\s*/g, " – ").replace(/✓/g, "");

export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type CompanyProfile = Awaited<ReturnType<typeof loadCompanyProfile>>;

let defaultLogo: Buffer | null | undefined;

/** Dados da empresa para o cabeçalho dos documentos; sem logo cadastrado usa o da marca. */
export async function loadCompanyProfile(companyId: string) {
  const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  let logo: Buffer | null = null;
  // react-pdf só desenha PNG e JPEG
  if (c.logoPath && (c.logoMime === "image/png" || c.logoMime === "image/jpeg")) logo = await downloadDocument(c.logoPath).catch(() => null);
  if (!logo) {
    defaultLogo ??= await readFile(path.join(process.cwd(), "public/brand/csl-logo.png")).catch(() => null);
    logo = defaultLogo;
  }
  const cityLine = [c.city, [c.state?.trim(), c.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    name: c.name,
    usdot: c.usdotNumber,
    mc: c.mcNumber,
    ein: c.ein,
    phone: c.phone,
    email: c.billingEmail,
    addressLines: [c.addressLine1, c.addressLine2, cityLine].filter((l): l is string => !!l),
    remitToFactoring: c.remitToFactoring,
    remitToName: c.remitToName,
    remitToAddress: c.remitToAddress,
    paymentInstructions: c.paymentInstructions,
    logo,
  };
}

/** Cabeçalho padrão: logo e dados da empresa à esquerda, título e metadados à direita. */
export function DocHeader({ company, t, title, meta }: { company: CompanyProfile; t: BillingText; title: string; meta: [string, string][] }) {
  const ids = [company.usdot && `${t.usdot} ${company.usdot}`, company.mc && `${t.mc} ${company.mc}`, company.ein && `${t.ein} ${company.ein}`].filter(Boolean).join("  ·  ");
  return (
    <View style={base.header}>
      <View>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf não aceita alt */}
        {company.logo && <Image src={company.logo} style={base.logo} />}
        <View style={base.companyBox}>
          <Text style={base.companyName}>{company.name}</Text>
          {company.addressLines.map((l) => (
            <Text key={l}>{l}</Text>
          ))}
          {(company.phone || company.email) && <Text>{[company.phone, company.email].filter(Boolean).join("  ·  ")}</Text>}
          {ids && <Text>{ids}</Text>}
        </View>
      </View>
      <View style={base.titleBox}>
        <Text style={base.title}>{title}</Text>
        {meta.map(([k, v]) => (
          <Text key={k} style={base.meta}>
            {k}: <Text style={base.strong}>{v}</Text>
          </Text>
        ))}
      </View>
    </View>
  );
}

export function DocFooter({ left }: { left: string }) {
  return (
    <>
      <View style={base.footerLine} fixed />
      {/* Elementos soltos com posição absoluta: um View absoluto com filhos não é desenhado no rodapé */}
      <Text style={base.footerLeft} fixed>
        {pdfText(left)}
      </Text>
    </>
  );
}

export function DetailGrid({ rows }: { rows: [string, string | null | undefined][] }) {
  return (
    <View style={base.grid}>
      {rows
        .filter((r): r is [string, string] => !!r[1])
        .map(([k, v]) => (
          <View key={k} style={base.cell} wrap={false}>
            <Text style={base.cellLabel}>{k}</Text>
            <Text style={base.cellValue}>{pdfText(v)}</Text>
          </View>
        ))}
    </View>
  );
}

/** Renderiza um componente que devolve <Document> (o cast informa isso ao tipo de renderToBuffer). */
export async function renderPdf<P extends object>(component: (props: P) => ReactElement, props: P) {
  return renderToBuffer(createElement(component, props) as unknown as Parameters<typeof renderToBuffer>[0]);
}

export const fmtDate = (d: Date | string | null | undefined, locale: string, withTime = false, timeZone = "UTC") =>
  d
    ? new Intl.DateTimeFormat(locale, withTime ? { dateStyle: "medium", timeStyle: "short", timeZone } : { dateStyle: "medium", timeZone: "UTC" }).format(new Date(d))
    : "—";

/**
 * Próximo número sequencial do ano (INV-2026-001, SET-2026-001), dentro da transação.
 * O contador zera na virada do ano; a unique (companyId, number) barra qualquer corrida.
 */
export async function nextNumber(tx: Prisma.TransactionClient, companyId: string, kind: "invoice" | "settlement", now = new Date()) {
  const year = now.getUTCFullYear();
  const [seqField, yearField, prefix] = kind === "invoice" ? (["invoiceSeq", "invoiceSeqYear", "INV"] as const) : (["settlementSeq", "settlementSeqYear", "SET"] as const);
  const bumped = await tx.company.updateMany({ where: { id: companyId, [yearField]: year }, data: { [seqField]: { increment: 1 } } });
  if (!bumped.count) await tx.company.update({ where: { id: companyId }, data: { [yearField]: year, [seqField]: 1 } });
  const c = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { [seqField]: true } as Record<string, true> });
  const seq = (c as unknown as Record<string, number>)[seqField];
  return `${prefix}-${year}-${String(seq).padStart(3, "0")}`;
}

/** Trecho legível da carga: "Dallas, TX → Atlanta, GA". */
export const laneOf = (r: { originCity: string; originState: string; destCity: string; destState: string }) =>
  `${r.originCity}, ${r.originState.trim()} → ${r.destCity}, ${r.destState.trim()}`;
