import type { TransactionCategory, TransactionType } from "@/generated/prisma/enums";

/**
 * Mapa categoria → seção do Income Statement (DRE americano):
 * Gross Revenue → Direct Variable Costs → Gross Profit → Fixed/Operating Expenses → Net Operating Income.
 * Fica no código (e não no banco) para que nenhum lançamento seja classificado de forma inconsistente.
 */
export type PnlSection = "REVENUE" | "DIRECT" | "OPERATING";

export const INCOME_CATEGORIES = [
  "FREIGHT_REVENUE",
  "LUMPER_REIMBURSEMENT",
  "DETENTION_REVENUE",
  "TONU_REVENUE",
  "FUEL_SURCHARGE",
  "OTHER_INCOME",
] as const satisfies readonly TransactionCategory[];

export const DIRECT_COST_CATEGORIES = [
  "FUEL",
  "DRIVER_PAYROLL",
  "REPAIRS_MAINTENANCE",
  "TIRES",
  "PARTS_SUPPLIES",
  "TOLLS",
  "SCALE_FEES",
  "PORT_TERMINAL_FEES",
  "LUMPER_FEES",
  "DETENTION_LAYOVER",
  "MEALS_PER_DIEM",
  "ESCORT_PERMITS",
  "DISPATCH_FEES",
  "FACTORING_FEES",
] as const satisfies readonly TransactionCategory[];

export const OPERATING_EXPENSE_CATEGORIES = [
  "INSURANCE",
  "EQUIPMENT_PAYMENT",
  "TRAILER_RENTAL",
  "ELD_TELEMATICS",
  "LICENSES_PERMITS",
  "TAXES_IFTA_2290",
  "ADMINISTRATIVE",
  "OTHER_EXPENSE",
] as const satisfies readonly TransactionCategory[];

export const EXPENSE_CATEGORIES = [...DIRECT_COST_CATEGORIES, ...OPERATING_EXPENSE_CATEGORIES] as const;

export function sectionOf(category: TransactionCategory): PnlSection {
  if ((INCOME_CATEGORIES as readonly string[]).includes(category)) return "REVENUE";
  if ((DIRECT_COST_CATEGORIES as readonly string[]).includes(category)) return "DIRECT";
  return "OPERATING";
}

export function typeOf(category: TransactionCategory): TransactionType {
  return sectionOf(category) === "REVENUE" ? "INCOME" : "EXPENSE";
}

export function categoriesFor(type: TransactionType): readonly TransactionCategory[] {
  return type === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}
