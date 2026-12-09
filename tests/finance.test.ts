import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import pt from "../messages/pt.json";
import { DIRECT_COST_CATEGORIES, INCOME_CATEGORIES, OPERATING_EXPENSE_CATEGORIES, sectionOf, typeOf } from "@/lib/finance/categories";
import { buildStatementRows, toCsv } from "@/lib/finance/statement-rows";
import { monthsBetween, parseFinanceFilter, rangeFor } from "@/lib/finance/period";
import { TransactionCategory } from "@/generated/prisma/enums";

describe("categorias do DRE", () => {
  it("toda categoria do schema pertence a exatamente uma seção", () => {
    const all = [...INCOME_CATEGORIES, ...DIRECT_COST_CATEGORIES, ...OPERATING_EXPENSE_CATEGORIES];
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(Object.values(TransactionCategory).sort());
  });
  it("tipo é derivado da categoria", () => {
    expect(typeOf("FREIGHT_REVENUE")).toBe("INCOME");
    expect(typeOf("FUEL")).toBe("EXPENSE");
    expect(sectionOf("INSURANCE")).toBe("OPERATING");
    expect(sectionOf("TOLLS")).toBe("DIRECT");
  });
});

describe("Income Statement", () => {
  it("calcula Gross Profit e Net Operating Income com % da receita", () => {
    const rows = buildStatementRows(
      {
        revenue: [{ category: "FREIGHT_REVENUE", amount: 10000 }],
        direct: [{ category: "FUEL", amount: 3000 }],
        operating: [{ category: "INSURANCE", amount: 1500 }],
        totalRevenue: 10000,
        totalDirect: 3000,
        grossProfit: 7000,
        totalOperating: 1500,
        netOperatingIncome: 5500,
      },
      {
        grossRevenue: "GR",
        totalRevenue: "TR",
        directCosts: "DC",
        totalDirect: "TD",
        grossProfit: "GP",
        operatingExpenses: "OE",
        totalOperating: "TO",
        netOperatingIncome: "NOI",
        category: (c) => c,
      },
    );
    expect(rows.find((r) => r.label === "GP")?.pct).toBe(70);
    expect(rows.at(-1)).toMatchObject({ label: "NOI", amount: 5500, pct: 55, kind: "result" });
  });

  it("CSV escapa vírgulas e aspas e inclui BOM", () => {
    const csv = toCsv([["Lone Star, LLC", 10.5, null], ['He said "hi"']]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Lone Star, LLC",10.50,');
    expect(csv).toContain('"He said ""hi"""');
  });
});

describe("períodos", () => {
  const now = new Date(Date.UTC(2026, 11, 9));
  it("trimestre atual e mês passado", () => {
    expect(rangeFor("quarter", now)).toEqual({ from: new Date(Date.UTC(2026, 9, 1)), to: new Date(Date.UTC(2026, 11, 31)) });
    expect(rangeFor("last-month", now)).toEqual({ from: new Date(Date.UTC(2026, 10, 1)), to: new Date(Date.UTC(2026, 10, 30)) });
  });
  it("personalizado inverte datas trocadas e ignora valores inválidos", () => {
    const f = parseFinanceFilter({ period: "custom", from: "2026-05-31", to: "2026-03-01" });
    expect(f.from.toISOString().slice(0, 10)).toBe("2026-03-01");
    expect(parseFinanceFilter({ period: "hack" }).period).toBe("last12");
  });
  it("lista os meses do intervalo", () => {
    expect(monthsBetween(new Date(Date.UTC(2026, 10, 15)), new Date(Date.UTC(2027, 1, 1)))).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});

describe("traduções", () => {
  const keys = (o: object, prefix = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
  it("en.json e pt.json têm exatamente as mesmas chaves", () => {
    expect(keys(pt).sort()).toEqual(keys(en).sort());
  });
});
