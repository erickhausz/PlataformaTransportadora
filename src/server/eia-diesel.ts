import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";

/**
 * Preço semanal do diesel (On-Highway No. 2) publicado pela EIA (U.S. Energy Information
 * Administration), API Open Data v2, rota petroleum/pri/gnd. A EIA publica toda segunda-feira.
 */
export const EIA_REGIONS = [
  { series: "EMD_EPD2D_PTE_NUS_DPG", region: "US Average" },
  { series: "EMD_EPD2D_PTE_R10_DPG", region: "East Coast (PADD 1)" },
  { series: "EMD_EPD2D_PTE_R20_DPG", region: "Midwest (PADD 2)" },
  { series: "EMD_EPD2D_PTE_R30_DPG", region: "Gulf Coast (PADD 3)" },
  { series: "EMD_EPD2D_PTE_R40_DPG", region: "Rocky Mountain (PADD 4)" },
  { series: "EMD_EPD2D_PTE_R50_DPG", region: "West Coast (PADD 5)" },
  { series: "EMD_EPD2D_PTE_SCA_DPG", region: "California" },
] as const;

export const EIA_SOURCE = "EIA";
export const DEFAULT_REGION = "US Average";

/** Cache: não consulta a EIA de novo se a última sincronização tem menos de 6 horas. */
const CACHE_MS = 6 * 60 * 60 * 1000;

export type DieselRegionPrice = { region: string; price: number; date: string; source: string | null; updatedAt: string };

export class EiaError extends Error {
  constructor(public code: "missing_key" | "unavailable") {
    super(code);
  }
}

/**
 * Tentativas automáticas (ao abrir a tela) que falharam: evita repetir a consulta lenta
 * a cada carregamento quando a EIA está fora do ar ou inacessível. O botão ignora isso.
 */
const FAILED_RETRY_MS = 30 * 60 * 1000;
const lastFailedAttempt = new Map<string, number>();

async function fetchEia(apiKey: string, timeoutMs: number) {
  const url = new URL("https://api.eia.gov/v2/petroleum/pri/gnd/data/");
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("frequency", "weekly");
  url.searchParams.append("data[0]", "value");
  for (const r of EIA_REGIONS) url.searchParams.append("facets[series][]", r.series);
  url.searchParams.set("sort[0][column]", "period");
  url.searchParams.set("sort[0][direction]", "desc");
  // 2 semanas por série bastam para garantir a mais recente de cada uma
  url.searchParams.set("length", String(EIA_REGIONS.length * 2));

  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new EiaError("unavailable");
  const json = (await res.json()) as { response?: { data?: { period: string; series: string; value: number | string | null }[] } };
  const rows = json.response?.data ?? [];

  const latest = new Map<string, { date: string; price: number }>();
  for (const row of rows) {
    const price = Number(row.value);
    if (!Number.isFinite(price) || price <= 0 || latest.has(row.series)) continue;
    latest.set(row.series, { date: row.period, price });
  }
  return EIA_REGIONS.flatMap((r) => {
    const v = latest.get(r.series);
    return v ? [{ region: r.region, ...v }] : [];
  });
}

/** Último preço salvo por região (o mais recente de qualquer fonte). */
export async function getDieselByRegion(companyId: string): Promise<DieselRegionPrice[]> {
  const rows = await db.dieselPrice.findMany({
    where: { companyId },
    orderBy: [{ effectiveDate: "desc" }, { updatedAt: "desc" }],
    take: 200,
  });
  const byRegion = new Map<string, DieselRegionPrice>();
  for (const r of rows) {
    const region = r.region || DEFAULT_REGION;
    if (byRegion.has(region)) continue;
    byRegion.set(region, {
      region,
      price: num(r.pricePerGallon),
      date: r.effectiveDate.toISOString().slice(0, 10),
      source: r.source,
      updatedAt: r.updatedAt.toISOString(),
    });
  }
  const order = EIA_REGIONS.map((r) => r.region as string);
  return [...byRegion.values()].sort((a, b) => {
    const ia = order.indexOf(a.region);
    const ib = order.indexOf(b.region);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.region.localeCompare(b.region);
  });
}

/**
 * Sincroniza com a EIA e grava o último preço de cada região (cria a semana nova ou só
 * atualiza a data de conferência). Com `force` falso, respeita o cache de 6 horas.
 */
export async function syncDieselFromEia(companyId: string, { force = false } = {}) {
  const lastSync = await db.dieselPrice.findFirst({
    where: { companyId, source: EIA_SOURCE },
    orderBy: { updatedAt: "desc" },
    select: { updatedAt: true },
  });
  if (!force && lastSync && Date.now() - lastSync.updatedAt.getTime() < CACHE_MS) {
    return { synced: false, cached: true, lastSyncAt: lastSync.updatedAt.toISOString(), prices: await getDieselByRegion(companyId) };
  }

  const apiKey = process.env.EIA_API_KEY;
  if (!apiKey) throw new EiaError("missing_key");
  if (!force && Date.now() - (lastFailedAttempt.get(companyId) ?? 0) < FAILED_RETRY_MS) throw new EiaError("unavailable");

  let latest: Awaited<ReturnType<typeof fetchEia>>;
  try {
    // Ao abrir a tela, espera pouco para não travar o carregamento; o botão espera mais
    latest = await fetchEia(apiKey, force ? 20_000 : 4_000);
    if (latest.length === 0) throw new EiaError("unavailable");
  } catch {
    lastFailedAttempt.set(companyId, Date.now());
    throw new EiaError("unavailable");
  }
  lastFailedAttempt.delete(companyId);

  const now = new Date();
  for (const p of latest) {
    const effectiveDate = new Date(`${p.date}T00:00:00Z`);
    const existing = await db.dieselPrice.findFirst({
      where: { companyId, source: EIA_SOURCE, region: p.region, effectiveDate },
      select: { id: true },
    });
    if (existing) {
      await db.dieselPrice.update({ where: { id: existing.id }, data: { pricePerGallon: p.price, updatedAt: now } });
    } else {
      await db.dieselPrice.create({ data: { companyId, effectiveDate, pricePerGallon: p.price, region: p.region, source: EIA_SOURCE } });
    }
  }
  return { synced: true, cached: false, lastSyncAt: now.toISOString(), prices: await getDieselByRegion(companyId) };
}

/** Data da última sincronização com a EIA (para exibir na tela). */
export async function getLastEiaSync(companyId: string) {
  const row = await db.dieselPrice.findFirst({ where: { companyId, source: EIA_SOURCE }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } });
  return row?.updatedAt.toISOString() ?? null;
}
