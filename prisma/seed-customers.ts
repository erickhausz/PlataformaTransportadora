/**
 * Clientes e rotas fixas de demonstração: cria um cliente por broker já usado nas cargas,
 * vincula as cargas a ele e transforma as 2 rotas mais frequentes de cada caminhão em
 * rotas fixas semanais (com caminhão, trailer e motorista padrão).
 * Idempotente: não faz nada se a empresa já tiver clientes.
 *
 *   npx tsx prisma/seed-customers.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";

// Prazos típicos de pagamento (dias) por broker
const TERMS: Record<string, number> = { TQL: 30, "C.H. Robinson": 30, "Coyote Logistics": 30, "Echo Global": 21, "Arrive Logistics": 21, RXO: 30, Landstar: 15 };
// Dias de saída das rotas fixas: 1ª rota seg/qui, 2ª ter/sex
const SCHEDULES = [[1, 4], [2, 5]];

export async function seedCustomers(db: PrismaClient, companyId: string) {
  if (await db.customer.count({ where: { companyId } })) return null;

  const brokers = await db.route.findMany({ where: { companyId, brokerName: { not: null } }, distinct: ["brokerName"], select: { brokerName: true } });
  const byName = new Map<string, string>();
  for (const { brokerName } of brokers) {
    const name = brokerName!;
    const c = await db.customer.create({
      data: { companyId, name, type: name === "DAT load board" ? "SHIPPER" : "BROKER", paymentTermsDays: TERMS[name] ?? 30, mcNumber: TERMS[name] ? String(100000 + name.length * 7919) : null },
    });
    byName.set(name, c.id);
    await db.route.updateMany({ where: { companyId, brokerName: name }, data: { customerId: c.id } });
  }

  const routes = await db.route.findMany({ where: { companyId, status: { notIn: ["CANCELLED", "DRAFT", "PLANNED"] }, customerId: { not: null } }, orderBy: { pickupDate: "desc" } });
  const groups = new Map<string, typeof routes>();
  for (const r of routes) {
    const key = `${r.truckId}|${r.originCity}|${r.destCity}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const perTruck = new Map<string, number>();
  let lanes = 0;
  for (const list of [...groups.values()].sort((a, b) => b.length - a.length)) {
    const r = list[0];
    const idx = perTruck.get(r.truckId) ?? 0;
    if (idx >= SCHEDULES.length) continue;
    perTruck.set(r.truckId, idx + 1);
    await db.laneTemplate.create({
      data: {
        companyId,
        customerId: r.customerId!,
        originLabel: r.originLabel ?? `${r.originCity}, ${r.originState.trim()}`,
        originCity: r.originCity,
        originState: r.originState.trim(),
        originCoords: r.originCoords ?? Prisma.DbNull,
        destinationLabel: r.destinationLabel ?? `${r.destCity}, ${r.destState.trim()}`,
        destCity: r.destCity,
        destState: r.destState.trim(),
        destinationCoords: r.destinationCoords ?? Prisma.DbNull,
        loadedMiles: r.loadedMiles,
        deadheadMiles: r.deadheadMiles,
        estimatedDriveHours: r.estimatedDriveHours,
        grossRate: r.grossRate,
        tolls: r.tolls,
        portFees: r.portFees,
        lumperFees: r.lumperFees,
        weekdays: SCHEDULES[idx],
        pickupTime: idx === 0 ? "06:00" : "08:00",
        defaultTruckId: r.truckId,
        defaultTrailerId: r.trailerId,
        defaultDriverId: r.driverId,
      },
    });
    lanes++;
  }
  return { customers: byName.size, lanes };
}

if (process.argv[1]?.endsWith("seed-customers.ts")) {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const email = (process.env.SEED_ADMIN_EMAIL ?? "owner@fleetprofit.us").toLowerCase();
  db.user
    .findUnique({ where: { email }, select: { companyId: true } })
    .then(async (u) => {
      if (!u) throw new Error(`Usuário ${email} não encontrado. Rode o seed completo.`);
      const res = await seedCustomers(db, u.companyId);
      console.log(res ? `✔ ${res.customers} clientes e ${res.lanes} rotas fixas criados.` : "Clientes já existiam; nada a fazer.");
    })
    .finally(() => db.$disconnect());
}
