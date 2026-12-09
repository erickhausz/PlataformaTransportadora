/**
 * Cartões de crédito de demonstração: um cartão de combustível (diesel e pedágios) e um
 * cartão corporativo (oficina, pneus, taxas). Compras já lançadas com canal "Cartão"
 * passam a pertencer à fatura certa; faturas já vencidas ficam pagas no vencimento.
 * Idempotente: não faz nada se a empresa já tiver cartões.
 *
 *   npx tsx prisma/seed-cards.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { statementFor } from "../src/lib/finance/credit-card";

const FUEL_CATEGORIES = new Set(["FUEL", "TOLLS"]);

export async function seedCards(db: PrismaClient, companyId: string) {
  if (await db.paymentCard.count({ where: { companyId } })) return 0;
  const today = new Date().toISOString().slice(0, 10);

  const fuel = await db.paymentCard.create({
    data: { companyId, name: "Comdata Fuel Card", last4: "7710", closingDay: 15, dueDay: 25, creditLimit: 40_000 },
  });
  const chase = await db.paymentCard.create({
    data: { companyId, name: "Chase Ink Business", last4: "4821", closingDay: 25, dueDay: 20, creditLimit: 25_000 },
  });

  const purchases = await db.transaction.findMany({
    where: { companyId, type: "EXPENSE", channel: "CARD", status: { not: "VOID" } },
    select: { id: true, date: true, category: true, status: true },
  });
  for (const t of purchases) {
    const card = FUEL_CATEGORIES.has(t.category) ? fuel : chase;
    const due = statementFor(t.date, card).dueDate;
    await db.transaction.update({
      where: { id: t.id },
      data: {
        cardId: card.id,
        dueDate: new Date(`${due}T00:00:00Z`),
        // Fatura vencida foi paga no vencimento; a atual e as futuras seguem em aberto
        paidAt: t.status === "CONFIRMED" && due < today ? new Date(`${due}T00:00:00Z`) : null,
      },
    });
  }
  return purchases.length;
}

if (process.argv[1]?.endsWith("seed-cards.ts")) {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const email = (process.env.SEED_ADMIN_EMAIL ?? "owner@fleetprofit.us").toLowerCase();
  db.user
    .findUnique({ where: { email }, select: { companyId: true } })
    .then(async (u) => {
      if (!u) throw new Error(`Usuário ${email} não encontrado. Rode o seed completo.`);
      const n = await seedCards(db, u.companyId);
      console.log(n ? `✔ 2 cartões criados e ${n} compras alocadas nas faturas.` : "Cartões já existiam; nada a fazer.");
    })
    .finally(() => db.$disconnect());
}
