import { readFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { apiUser } from "@/server/api-auth";
import { ProposalDocument, type ProposalData } from "@/server/proposal/document";
import type { ProposalLang } from "@/server/proposal/text";

export const runtime = "nodejs";

const EQUIPMENT: Record<string, { en: string; pt: string; es: string }> = {
  DRY_VAN: { en: "Dry van", pt: "Baú seco (dry van)", es: "Caja seca (dry van)" },
  REEFER: { en: "Reefer (temperature controlled)", pt: "Reefer (refrigerado)", es: "Reefer (refrigerado)" },
  FLATBED: { en: "Flatbed", pt: "Prancha (flatbed)", es: "Plataforma (flatbed)" },
  STEP_DECK: { en: "Step deck", pt: "Prancha rebaixada (step deck)", es: "Plataforma baja (step deck)" },
  CHASSIS_CONTAINER: { en: "Container chassis", pt: "Chassi porta-contêiner", es: "Chasis portacontenedor" },
  TANKER: { en: "Tanker", pt: "Tanque", es: "Tanque" },
  CONESTOGA: { en: "Conestoga", pt: "Conestoga", es: "Conestoga" },
  OTHER: { en: "Truck", pt: "Caminhão", es: "Camión" },
};

let logoCache: Buffer | null | undefined;
async function loadLogo() {
  if (logoCache !== undefined) return logoCache;
  logoCache = await readFile(path.join(process.cwd(), "public/brand/csl-logo.png")).catch(() => null);
  return logoCache;
}

/**
 * GET /api/routes/{id}/proposal?lang=en|pt → proposta comercial em PDF da carga/cotação.
 * Mostra ao cliente só rota, equipamento, preço e condições (nada de custos ou margem).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("routes:read");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const raw = request.nextUrl.searchParams.get("lang");
  const lang: ProposalLang = raw === "pt" || raw === "es" ? raw : "en";

  const route = await db.route.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      company: { select: { name: true, usdotNumber: true, mcNumber: true } },
      customer: { select: { name: true, contactName: true, email: true, phone: true, paymentTermsDays: true } },
      trailer: { select: { type: true, lengthFt: true } },
    },
  });
  if (!route) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const eq = route.trailer ? EQUIPMENT[route.trailer.type] ?? EQUIPMENT.OTHER : EQUIPMENT.OTHER;
  const equipment = `${route.trailer?.lengthFt ? `${route.trailer.lengthFt}' ` : ""}${eq[lang]}`;
  const created = route.createdAt;
  const data: ProposalData = {
    // Número legível e estável por carga: data de criação + final do id
    number: `CSL-${created.toISOString().slice(0, 10).replace(/-/g, "")}-${route.id.slice(-5).toUpperCase()}`,
    date: new Date(),
    company: { name: route.company.name, usdot: route.company.usdotNumber, mc: route.company.mcNumber },
    customer: {
      name: route.customer?.name ?? route.brokerName,
      contact: route.customer?.contactName ?? null,
      email: route.customer?.email ?? null,
      phone: route.customer?.phone ?? null,
      terms: route.customer?.paymentTermsDays ?? 30,
    },
    origin: route.originLabel ?? `${route.originCity}, ${route.originState.trim()}`,
    stops: (Array.isArray(route.stops) ? (route.stops as { label: string }[]) : []).map((st) => st.label),
    destination: route.destinationLabel ?? `${route.destCity}, ${route.destState.trim()}`,
    pickupDate: route.pickupDate,
    equipment,
    loadedMiles: num(route.loadedMiles),
    transitDays: num(route.estimatedDays),
    reference: route.loadNumber,
    rate: num(route.grossRate),
  };

  // ProposalDocument devolve um <Document>; o cast informa isso ao tipo de renderToBuffer
  const element = createElement(ProposalDocument, { data, lang, logo: await loadLogo() }) as unknown as Parameters<typeof renderToBuffer>[0];
  const pdf = await renderToBuffer(element);
  const filename = `${data.number}_${lang.toUpperCase()}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
