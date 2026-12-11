import { intlLocale } from "@/i18n/config";
/**
 * Formatação numérica da plataforma CSL Deliveries.
 *
 * Valores monetários e medidas usam SEMPRE o padrão americano (USD, milhas, galões),
 * independente do idioma da interface: a operação, os brokers e a contabilidade são nos EUA.
 * Apenas datas seguem o idioma escolhido.
 */

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const usdRate = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const dec2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type Numeric = number | string | { toString(): string } | null | undefined;

/** Converte Decimal do Prisma, string ou number em number (null vira 0). */
export function num(value: Numeric): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value.toString());
  return Number.isFinite(n) ? n : 0;
}

export const formatUsd = (v: Numeric) => usd.format(num(v));
export const formatUsdCompact = (v: Numeric) => usdCompact.format(num(v));
/** Para $/mile e $/gallon: até 3 casas. */
export const formatRate = (v: Numeric) => usdRate.format(num(v));
export const formatMiles = (v: Numeric) => `${int.format(num(v))} mi`;
export const formatGallons = (v: Numeric) => `${dec1.format(num(v))} gal`;
export const formatMpg = (v: Numeric) => `${dec1.format(num(v))} MPG`;
export const formatPct = (v: Numeric) => `${dec1.format(num(v))}%`;
export const formatNumber = (v: Numeric) => int.format(num(v));
export const formatDecimal = (v: Numeric) => dec2.format(num(v));

export function formatDate(value: Date | string | null | undefined, locale: string) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  // Datas @db.Date chegam como meia-noite UTC; exibir em UTC evita mostrar o dia anterior.
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/** Arredonda para centavos evitando o erro de ponto flutuante acumulado. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

/** Data curta para tabelas: "Nov 27" / "27 de nov."; o ano só aparece quando não é o atual. */
export function formatDateShort(value: Date | string | null | undefined, locale: string) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const sameYear = d.getUTCFullYear() === new Date().getUTCFullYear();
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "2-digit" }),
    timeZone: "UTC",
  }).format(d);
}
