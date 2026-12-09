import { describe, expect, it } from "vitest";
import { statementFor } from "@/lib/finance/credit-card";

describe("faturas de cartão", () => {
  const chase = { closingDay: 25, dueDay: 20 }; // fecha 25, vence 20 do mês seguinte

  it("compra antes do fechamento entra na fatura do mês e vence no mês seguinte", () => {
    expect(statementFor("2026-12-09", chase)).toEqual({ cycleStart: "2026-11-26", closingDate: "2026-12-25", dueDate: "2027-01-20" });
  });

  it("compra no dia do fechamento ainda entra na fatura que fecha", () => {
    expect(statementFor("2026-12-25", chase).dueDate).toBe("2027-01-20");
  });

  it("compra depois do fechamento vai para a fatura seguinte", () => {
    expect(statementFor("2026-12-26", chase)).toEqual({ cycleStart: "2026-12-26", closingDate: "2027-01-25", dueDate: "2027-02-20" });
  });

  it("vencimento depois do fechamento vence no mesmo mês", () => {
    expect(statementFor("2026-12-03", { closingDay: 5, dueDay: 20 }).dueDate).toBe("2026-12-20");
  });

  it("dia 31 em mês curto usa o último dia do mês", () => {
    expect(statementFor("2027-02-10", { closingDay: 31, dueDay: 15 })).toEqual({
      cycleStart: "2027-02-01",
      closingDate: "2027-02-28",
      dueDate: "2027-03-15",
    });
  });
});
