/**
 * Filtro global do financeiro, serializado na URL (?period=&from=&to=&truck=&projected=)
 * para que dashboard, lançamentos e DRE compartilhem o mesmo recorte e o link seja compartilhável.
 */

export const PERIODS = ["month", "last-month", "quarter", "ytd", "last12", "custom"] as const;
export type Period = (typeof PERIODS)[number];

/** "all" = frota consolidada; "overhead" = só despesas gerais; demais = id do caminhão. */
export type TruckFilter = "all" | "overhead" | (string & {});

export interface FinanceFilter {
  period: Period;
  from: Date;
  to: Date;
  truck: TruckFilter;
  includeProjected: boolean;
}

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));

export function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDate(value: string | undefined | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function rangeFor(period: Period, now = new Date(), custom?: { from?: string; to?: string }) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  switch (period) {
    case "month":
      return { from: utc(y, m, 1), to: utc(y, m + 1, 0) };
    case "last-month":
      return { from: utc(y, m - 1, 1), to: utc(y, m, 0) };
    case "quarter": {
      const q = Math.floor(m / 3) * 3;
      return { from: utc(y, q, 1), to: utc(y, q + 3, 0) };
    }
    case "ytd":
      return { from: utc(y, 0, 1), to: utc(y, m + 1, 0) };
    case "last12":
      return { from: utc(y, m - 11, 1), to: utc(y, m + 1, 0) };
    case "custom": {
      const from = parseIsoDate(custom?.from) ?? utc(y, m, 1);
      const to = parseIsoDate(custom?.to) ?? utc(y, m + 1, 0);
      return from <= to ? { from, to } : { from: to, to: from };
    }
  }
}

type SearchParams = Record<string, string | string[] | undefined>;

export function parseFinanceFilter(sp: SearchParams, defaultPeriod: Period = "last12"): FinanceFilter {
  const get = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]);
  const rawPeriod = get("period");
  const period = (PERIODS as readonly string[]).includes(rawPeriod ?? "") ? (rawPeriod as Period) : defaultPeriod;
  const { from, to } = rangeFor(period, new Date(), { from: get("from"), to: get("to") });
  return {
    period,
    from,
    to,
    truck: get("truck") || "all",
    includeProjected: get("projected") === "1",
  };
}

/** Lista de meses (YYYY-MM) cobertos pelo intervalo, para o eixo do gráfico mensal. */
export function monthsBetween(from: Date, to: Date): string[] {
  const out: string[] = [];
  let y = from.getUTCFullYear();
  let m = from.getUTCMonth();
  while (y < to.getUTCFullYear() || (y === to.getUTCFullYear() && m <= to.getUTCMonth())) {
    out.push(`${y}-${String(m + 1).padStart(2, "0")}`);
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return out;
}
