import "server-only";
import { db } from "@/lib/db";
import { num, round2 } from "@/lib/format";
import { statementFor } from "@/lib/finance/credit-card";
import type { TransactionCategory } from "@/generated/prisma/enums";

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export type StatementState = "OPEN" | "CLOSED" | "OVERDUE" | "PAID" | "FUTURE";

export interface StatementView {
  dueDate: string;
  closingDate: string;
  cycleStart: string;
  total: number;
  open: number;
  count: number;
  state: StatementState;
  /** Gasto por categoria, para entender a fatura */
  byCategory: { category: TransactionCategory; amount: number }[];
  items: { id: string; date: string; description: string; category: TransactionCategory; amount: number; truckUnit: string | null; paid: boolean }[];
}

export interface CardView {
  id: string;
  name: string;
  last4: string | null;
  closingDay: number;
  dueDay: number;
  creditLimit: number | null;
  active: boolean;
  /** Tudo que ainda não foi pago (todas as faturas) — consome o limite */
  used: number;
  current: StatementView | null;
  upcoming: StatementView[];
  history: StatementView[];
}

/**
 * Faturas por cartão, agrupando as compras pelo vencimento:
 * - OPEN: fatura do ciclo atual (ainda recebendo compras);
 * - CLOSED: já fechou e aguarda pagamento; OVERDUE: venceu sem pagamento;
 * - PAID: tudo baixado; FUTURE: compras lançadas para ciclos futuros.
 */
export async function getCardsView(companyId: string): Promise<CardView[]> {
  const today = new Date().toISOString().slice(0, 10);
  const cards = await db.paymentCard.findMany({ where: { companyId }, orderBy: [{ active: "desc" }, { name: "asc" }] });
  if (cards.length === 0) return [];

  const txs = await db.transaction.findMany({
    where: { companyId, cardId: { in: cards.map((c) => c.id) }, status: { not: "VOID" } },
    include: { truck: { select: { unitNumber: true } } },
    orderBy: { date: "asc" },
  });

  return cards.map((card) => {
    const cycle = { closingDay: card.closingDay, dueDay: card.dueDay };
    const currentDue = statementFor(today, cycle).dueDate;
    const groups = new Map<string, StatementView>();

    for (const t of txs.filter((x) => x.cardId === card.id)) {
      // Compras antigas sem vencimento caem na fatura calculada pela data
      const due = iso(t.dueDate) ?? statementFor(t.date, cycle).dueDate;
      if (!groups.has(due)) {
        const s = statementFor(iso(t.date)!, cycle);
        groups.set(due, { ...s, dueDate: due, total: 0, open: 0, count: 0, state: "PAID", byCategory: [], items: [] });
      }
      const g = groups.get(due)!;
      const amount = num(t.amount);
      g.total += amount;
      g.count++;
      if (!t.paidAt) g.open += amount;
      g.items.push({ id: t.id, date: iso(t.date)!, description: t.description, category: t.category, amount, truckUnit: t.truck?.unitNumber ?? null, paid: !!t.paidAt });
      const cat = g.byCategory.find((c) => c.category === t.category);
      if (cat) cat.amount += amount;
      else g.byCategory.push({ category: t.category, amount });
    }

    const statements = [...groups.values()].map((s) => {
      const state: StatementState =
        s.open === 0 ? "PAID" : s.dueDate === currentDue ? "OPEN" : s.dueDate > currentDue ? "FUTURE" : s.dueDate < today ? "OVERDUE" : "CLOSED";
      return {
        ...s,
        total: round2(s.total),
        open: round2(s.open),
        state,
        byCategory: s.byCategory.map((c) => ({ ...c, amount: round2(c.amount) })).sort((a, b) => b.amount - a.amount),
        items: s.items.reverse(),
      };
    });

    const current = statements.find((s) => s.dueDate === currentDue) ?? {
      ...statementFor(today, cycle),
      total: 0,
      open: 0,
      count: 0,
      state: "OPEN" as const,
      byCategory: [],
      items: [],
    };

    return {
      id: card.id,
      name: card.name,
      last4: card.last4,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
      creditLimit: card.creditLimit === null ? null : num(card.creditLimit),
      active: card.active,
      used: round2(statements.reduce((s, x) => s + x.open, 0)),
      current,
      // Faturas fechadas a pagar (inclusive vencidas) e futuras, por vencimento
      upcoming: statements.filter((s) => s.open > 0 && s.dueDate !== currentDue).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      history: statements.filter((s) => s.state === "PAID" && s.dueDate !== currentDue).sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 12),
    };
  });
}

/** Total a pagar de cartões nos próximos vencimentos, para o resumo das baixas. */
export async function getCardsDueSummary(companyId: string) {
  const cards = await getCardsView(companyId);
  const next = cards
    .flatMap((c) => [c.current, ...c.upcoming].filter((s): s is StatementView => !!s && s.open > 0).map((s) => ({ card: c.name, ...s })))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return next;
}
