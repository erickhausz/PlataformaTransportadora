/**
 * Dados de manutenção de demonstração: planos padrão por caminhão, histórico de serviços
 * gerado a partir das despesas de manutenção/pneus já lançadas e alguns alertas realistas.
 * Idempotente: não faz nada se a empresa já tiver serviços registrados.
 *
 * Usado pelo seed e, sozinho, para completar um banco já semeado:
 *   npx tsx prisma/seed-maintenance.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type MaintenanceType } from "../src/generated/prisma/client";

const DAY = 86_400_000;
const PLANS = [
  { key: "pmA", name: "PM-A · oil & filters", type: "PREVENTIVE", intervalMiles: 25_000, intervalDays: 180 },
  { key: "pmB", name: "PM-B · full service & fuel filters", type: "PREVENTIVE", intervalMiles: 50_000, intervalDays: 365 },
  { key: "dot", name: "Annual DOT inspection", type: "INSPECTION", intervalMiles: null, intervalDays: 365 },
  { key: "tires", name: "Tire rotation & alignment", type: "TIRES", intervalMiles: 50_000, intervalDays: null },
] as const;

export async function seedMaintenance(db: PrismaClient, companyId: string) {
  if (await db.maintenanceRecord.count({ where: { companyId } })) return 0;
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const trucks = await db.truck.findMany({ where: { companyId }, orderBy: { unitNumber: "asc" } });
  let created = 0;

  for (const [i, truck] of trucks.entries()) {
    // O odômetro cadastrado vale como leitura de hoje; serviços antigos descontam as milhas rodadas depois deles
    const odometer = truck.odometer ?? 250_000;
    await db.truck.update({ where: { id: truck.id }, data: { odometer, odometerUpdatedAt: today } });
    const routes = await db.route.findMany({
      where: { truckId: truck.id, status: { in: ["IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"] }, pickupDate: { lte: today } },
      select: { pickupDate: true, loadedMiles: true, deadheadMiles: true },
    });
    const odoAt = (d: Date) =>
      Math.round(odometer - routes.filter((r) => r.pickupDate! > d).reduce((s, r) => s + Number(r.loadedMiles) + Number(r.deadheadMiles), 0));

    const plans = Object.fromEntries(
      await Promise.all(
        PLANS.map(async (p) => [
          p.key,
          await db.maintenanceSchedule.create({
            data: { companyId, truckId: truck.id, name: p.name, type: p.type, intervalMiles: p.intervalMiles, intervalDays: p.intervalDays },
          }),
        ]),
      ),
    );

    const expenses = await db.transaction.findMany({
      where: { companyId, truckId: truck.id, category: { in: ["REPAIRS_MAINTENANCE", "TIRES"] }, status: { not: "VOID" } },
      orderBy: { date: "asc" },
    });
    for (const tx of expenses) {
      const type: MaintenanceType = tx.category === "TIRES" ? "TIRES" : tx.description.startsWith("PM service") ? "PREVENTIVE" : "REPAIR";
      const scheduleId = type === "PREVENTIVE" ? plans.pmA.id : type === "TIRES" ? plans.tires.id : null;
      await db.maintenanceRecord.create({
        data: {
          companyId,
          truckId: truck.id,
          scheduleId,
          transactionId: tx.id,
          date: tx.date,
          odometer: odoAt(tx.date),
          type,
          description: tx.description.replace(` · ${truck.unitNumber}`, ""),
          vendor: tx.vendor,
          cost: tx.amount,
          downtimeDays: type === "REPAIR" ? (Number(tx.amount) > 2000 ? 2 : 1) : type === "TIRES" ? 0.5 : null,
        },
      });
      created++;
    }

    // Última execução de cada plano (com alguns alertas para a demonstração)
    const last = async (scheduleId: string) =>
      db.maintenanceRecord.findFirst({ where: { scheduleId }, orderBy: { date: "desc" }, select: { date: true, odometer: true } });
    const pmA = await last(plans.pmA.id);
    if (pmA) await db.maintenanceSchedule.update({ where: { id: plans.pmA.id }, data: { lastDoneAt: pmA.date, lastDoneOdometer: pmA.odometer } });
    const tires = await last(plans.tires.id);
    if (tires) await db.maintenanceSchedule.update({ where: { id: plans.tires.id }, data: { lastDoneAt: tires.date, lastDoneOdometer: tires.odometer } });

    // PM-B: unidade 101 perto de vencer por milhas; as demais em dia
    const pmBMiles = i === 0 ? 48_600 : 21_000;
    await db.maintenanceSchedule.update({
      where: { id: plans.pmB.id },
      data: { lastDoneAt: new Date(today.getTime() - (i === 0 ? 210 : 120) * DAY), lastDoneOdometer: odometer - pmBMiles },
    });
    // DOT anual: unidade 102 vencida há alguns dias
    await db.maintenanceSchedule.update({
      where: { id: plans.dot.id },
      data: { lastDoneAt: new Date(today.getTime() - (i === 1 ? 372 : 150 + i * 40) * DAY) },
    });
  }
  return created;
}

// Execução direta: completa a empresa de demonstração em um banco já semeado
if (process.argv[1]?.endsWith("seed-maintenance.ts")) {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const email = (process.env.SEED_ADMIN_EMAIL ?? "owner@fleetprofit.us").toLowerCase();
  db.user
    .findUnique({ where: { email }, select: { companyId: true } })
    .then(async (u) => {
      if (!u) throw new Error(`Usuário ${email} não encontrado. Rode o seed completo.`);
      const n = await seedMaintenance(db, u.companyId);
      console.log(n ? `✔ ${n} serviços de manutenção criados.` : "Manutenção já existia; nada a fazer.");
    })
    .finally(() => db.$disconnect());
}
