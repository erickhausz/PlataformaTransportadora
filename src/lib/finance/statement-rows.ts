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
export type StatementSection = "revenue" | "direct" | "operating" | "gross" | "net";

export interface StatementRow {
  kind: StatementRowKind;
  section: StatementSection;
  label: string;
  amount: number | null;
  /** % da receita bruta (base vertical do DRE) */
  pct: number | null;
  /** Valor no período anterior de mesmo tamanho (quando comparando) */
  prevAmount: number | null;
  /** Variação % contra o período anterior */
  change: number | null;
  /** 1 = subir é bom (receita, lucro); -1 = subir é ruim (custos) */
  polarity: 1 | -1;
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

const pctOf = (v: number, base: number) => (base !== 0 ? Math.round((v / base) * 10000) / 100 : null);
const changeOf = (cur: number, prev: number | null) =>
  prev === null || prev === 0 ? null : Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;

/**
 * Estrutura do Income Statement, compartilhada pela tela, impressão e CSV:
 * Gross Revenue → Direct Variable Costs → Gross Profit → Fixed/Operating Expenses → Net Operating Income.
 * Com `prev`, cada linha traz o período anterior e a variação; categorias que só existem
 * em um dos períodos aparecem com zero no outro.
 */
export function buildStatementRows(s: StatementInput, l: Labels, prev?: StatementInput): StatementRow[] {
  const row = (kind: StatementRowKind, section: StatementSection, label: string, amount: number | null, prevAmount: number | null, polarity: 1 | -1): StatementRow => ({
    kind,
    section,
    label,
    amount,
    pct: amount === null ? null : pctOf(amount, s.totalRevenue),
    prevAmount: prev ? prevAmount : null,
    change: amount === null || !prev ? null : changeOf(amount, prevAmount),
    polarity,
  });

  const lines = (key: "revenue" | "direct" | "operating", section: StatementSection, polarity: 1 | -1): StatementRow[] => {
    const cats = [...new Set([...s[key].map((i) => i.category), ...(prev?.[key].map((i) => i.category) ?? [])])];
    // Mantém a ordem contábil do período atual e acrescenta as que só existiam antes
    return cats.map((c) => {
      const cur = s[key].find((i) => i.category === c)?.amount ?? 0;
      const before = prev?.[key].find((i) => i.category === c)?.amount ?? 0;
      return row("line", section, l.category(c), cur, before, polarity);
    });
  };

  return [
    row("section", "revenue", l.grossRevenue, null, null, 1),
    ...lines("revenue", "revenue", 1),
    row("subtotal", "revenue", l.totalRevenue, s.totalRevenue, prev?.totalRevenue ?? null, 1),
    row("section", "direct", l.directCosts, null, null, -1),
    ...lines("direct", "direct", -1),
    row("subtotal", "direct", l.totalDirect, s.totalDirect, prev?.totalDirect ?? null, -1),
    row("result", "gross", l.grossProfit, s.grossProfit, prev?.grossProfit ?? null, 1),
    row("section", "operating", l.operatingExpenses, null, null, -1),
    ...lines("operating", "operating", -1),
    row("subtotal", "operating", l.totalOperating, s.totalOperating, prev?.totalOperating ?? null, -1),
    row("result", "net", l.netOperatingIncome, s.netOperatingIncome, prev?.netOperatingIncome ?? null, 1),
  ];
}

/** CSV com separador vírgula e números sem símbolo (abre direto no Excel/Sheets/QuickBooks). */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    if (v === null) return "";
    // Texto que começa com = + - @ vira fórmula no Excel (ex.: fornecedor digitado pelo motorista): neutraliza com '
    const s = typeof v === "number" ? v.toFixed(2) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM para o Excel reconhecer UTF-8 (acentos do PT-BR)
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
