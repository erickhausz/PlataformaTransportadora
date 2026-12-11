/**
 * Semáforo de compliance DOT/FMCSA para vencimentos de documentos.
 * - CRITICAL: vencido ou vencendo em até 7 dias (multa na fiscalização, broker bloqueia);
 * - WARNING: 8 a 30 dias (hora de agendar a renovação);
 * - OK: mais de 30 dias.
 * Sem data cadastrada = MISSING (não alerta, mas aparece no cadastro).
 */
export type ComplianceLevel = "CRITICAL" | "WARNING" | "OK" | "MISSING";

export const CRITICAL_DAYS = 7;
export const WARNING_DAYS = 30;

const DAY = 86_400_000;
const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Dias até o vencimento (negativo = vencido), em datas UTC (os campos são @db.Date). */
export function daysUntil(expiresAt: Date | string, now = new Date()) {
  const d = typeof expiresAt === "string" ? new Date(`${expiresAt.slice(0, 10)}T00:00:00Z`) : expiresAt;
  return Math.round((utcDay(d) - utcDay(now)) / DAY);
}

export function complianceLevel(expiresAt: Date | string | null | undefined, now = new Date()): ComplianceLevel {
  if (!expiresAt) return "MISSING";
  const days = daysUntil(expiresAt, now);
  if (days <= CRITICAL_DAYS) return "CRITICAL";
  if (days <= WARNING_DAYS) return "WARNING";
  return "OK";
}

/** Campos de vencimento por tipo de cadastro (nome do campo no banco). */
export const DRIVER_EXPIRY_FIELDS = ["cdlExpiresAt", "medicalExpiresAt", "clearinghouseExpiresAt"] as const;
export const TRUCK_EXPIRY_FIELDS = ["annualInspectionExpiresAt", "irpExpiresAt", "insuranceExpiresAt", "iftaDecalExpiresAt"] as const;
export const TRAILER_EXPIRY_FIELDS = ["annualInspectionExpiresAt", "irpExpiresAt", "insuranceExpiresAt"] as const;

export type ExpiryField = (typeof DRIVER_EXPIRY_FIELDS)[number] | (typeof TRUCK_EXPIRY_FIELDS)[number];

/** Motorista não pode ser escalado com CDL ou exame médico vencido (49 CFR 391.41 / 383). */
export const BLOCKING_DRIVER_FIELDS = new Set<ExpiryField>(["cdlExpiresAt", "medicalExpiresAt"]);

/** Pior nível de uma lista (para o badge do card). */
export function worstLevel(levels: ComplianceLevel[]): ComplianceLevel {
  if (levels.includes("CRITICAL")) return "CRITICAL";
  if (levels.includes("WARNING")) return "WARNING";
  if (levels.includes("OK")) return "OK";
  return "MISSING";
}

export const LEVEL_STYLE: Record<ComplianceLevel, string> = {
  CRITICAL: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400",
  WARNING: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  OK: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  MISSING: "border-border bg-muted text-muted-foreground",
};
