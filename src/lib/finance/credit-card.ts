/**
 * Faturas de cartão de crédito.
 *
 * Uma compra feita até o dia de fechamento (inclusive) entra na fatura que fecha naquele mês;
 * depois do fechamento, entra na fatura do mês seguinte. A fatura vence no dia de vencimento:
 * no mesmo mês do fechamento se o vencimento for depois dele (fecha 5, vence 20),
 * ou no mês seguinte se for antes ou igual (fecha 25, vence 20).
 * Dias que não existem no mês (31 em fevereiro) viram o último dia do mês.
 */

export interface CardCycle {
  closingDay: number;
  dueDay: number;
}

export interface Statement {
  /** Primeiro dia de compras da fatura (dia seguinte ao fechamento anterior) */
  cycleStart: string;
  /** Dia do fechamento */
  closingDate: string;
  /** Dia do vencimento */
  dueDate: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const dayIn = (y: number, m: number, day: number) => new Date(Date.UTC(y, m, Math.min(day, lastDay(y, m))));

/** Fatura que fecha no mês (ano, mês 0-11) informado. */
export function statementClosingIn(year: number, month: number, card: CardCycle): Statement {
  const closing = dayIn(year, month, card.closingDay);
  const prevClosing = dayIn(year, month - 1, card.closingDay);
  const cycleStart = new Date(prevClosing.getTime() + 86_400_000);
  const dueMonth = card.dueDay > card.closingDay ? month : month + 1;
  const due = dayIn(year, dueMonth, card.dueDay);
  return { cycleStart: iso(cycleStart), closingDate: iso(closing), dueDate: iso(due) };
}

/** Fatura em que cai uma compra feita na data informada (YYYY-MM-DD ou Date). */
export function statementFor(purchase: string | Date, card: CardCycle): Statement {
  const d = typeof purchase === "string" ? new Date(`${purchase}T00:00:00Z`) : purchase;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const closingThisMonth = dayIn(y, m, card.closingDay);
  return d.getTime() <= closingThisMonth.getTime() ? statementClosingIn(y, m, card) : statementClosingIn(y, m + 1, card);
}
