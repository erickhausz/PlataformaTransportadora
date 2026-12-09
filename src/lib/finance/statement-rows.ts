import type { TransactionCategory } from "@/generated/prisma/enums";

export interface StatementInput {
  revenue: { category: TransactionCategory; amount: number }[];
  direct: { category: TransactionCategory; amount: number }[];
  operating: { category: TransactionCategory; amount: number }[];
  totalRevenue: number;
  totalDirect: number;
  grossProfit: number;
  totalOperating: number;
  netOperatingIncome: number;
}

export type StatementRowKind = "section" | "line" | "subtotal" | "result";
export interface StatementRow {
  kind: StatementRowKind;
  label: string;
  amount: number | null;
  /** % da receita bruta (base vertical do DRE) */
  pct: number | null;
}

type Labels = {
  grossRevenue: string;
  totalRevenue: string;
  directCosts: string;
  totalDirect: string;
  grossProfit: string;
  operatingExpenses: string;
  totalOperating: string;
  netOperatingIncome: string;
  category: (c: TransactionCategory) => string;
};

/**
 * Estrutura do Income Statement, compartilhada pela tela, impressão e CSV:
 * Gross Revenue → Direct Variable Costs → Gross Profit → Fixed/Operating Expenses → Net Operating Income.
 */
export function buildStatementRows(s: StatementInput, l: Labels): StatementRow[] {
  const pct = (v: number) => (s.totalRevenue !== 0 ? Math.round((v / s.totalRevenue) * 10000) / 100 : null);
  const lines = (items: StatementInput["revenue"]): StatementRow[] =>
    items.map((i) => ({ kind: "line", label: l.category(i.category), amount: i.amount, pct: pct(i.amount) }));

  return [
    { kind: "section", label: l.grossRevenue, amount: null, pct: null },
    ...lines(s.revenue),
    { kind: "subtotal", label: l.totalRevenue, amount: s.totalRevenue, pct: pct(s.totalRevenue) },
    { kind: "section", label: l.directCosts, amount: null, pct: null },
    ...lines(s.direct),
    { kind: "subtotal", label: l.totalDirect, amount: s.totalDirect, pct: pct(s.totalDirect) },
    { kind: "result", label: l.grossProfit, amount: s.grossProfit, pct: pct(s.grossProfit) },
    { kind: "section", label: l.operatingExpenses, amount: null, pct: null },
    ...lines(s.operating),
    { kind: "subtotal", label: l.totalOperating, amount: s.totalOperating, pct: pct(s.totalOperating) },
    { kind: "result", label: l.netOperatingIncome, amount: s.netOperatingIncome, pct: pct(s.netOperatingIncome) },
  ];
}

/** CSV com separador vírgula e números sem símbolo (abre direto no Excel/Sheets/QuickBooks). */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    if (v === null) return "";
    const s = typeof v === "number" ? v.toFixed(2) : v;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM para o Excel reconhecer UTF-8 (acentos do PT-BR)
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
