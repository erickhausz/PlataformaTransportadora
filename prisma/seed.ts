/**
 * Seed do FleetProfit US: transportadora de exemplo no Texas com 3 caminhões, 2 trailers,
 * 3 motoristas (um modelo de pagamento cada), ~6 meses de cargas, lançamentos e diesel.
 *
 * É idempotente: apaga a empresa de demonstração (pelo e-mail do owner) e recria.
 * Usa PRNG com semente fixa para gerar sempre os mesmos números.
 *
 *   npm run db:seed
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma, type TransactionCategory } from "../src/generated/prisma/client";
import { computeViability, estimateDays, truckFixedMonthly, type CompanyParams } from "../src/lib/calc/route-viability";
import usCities from "../src/data/us-cities.json";
import { seedMaintenance } from "./seed-maintenance";
import { seedCards } from "./seed-cards";
import { seedCustomers } from "./seed-customers";

// Coordenadas das cidades das rotas de exemplo (base GeoNames embutida), para o mapa das cargas antigas
const CITY_COORDS = new Map((usCities as [string, string, number, number, number][]).map(([n, st, lat, lon]) => [`${n}|${st}`, { lat, lon }]));
const coordsOf = ([city, state]: [string, string]) => CITY_COORDS.get(`${city}|${state}`) ?? null;

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error("Defina DATABASE_URL (ou DIRECT_URL) no .env antes de rodar o seed.");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Trava de segurança: o seed APAGA a empresa do OWNER_EMAIL e recria dados de demonstração.
// Só roda com SEED_ALLOW_WIPE=yes (nunca por acidente contra o banco de produção) e exige uma
// senha própria (sem senha padrão conhecida no repositório).
if (process.env.SEED_ALLOW_WIPE !== "yes") {
  throw new Error("Seed bloqueado: ele apaga e recria a empresa de demonstração. Rode só num banco de teste com SEED_ALLOW_WIPE=yes.");
}
if (!process.env.SEED_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD.length < 12) {
  throw new Error("Defina SEED_ADMIN_PASSWORD (12+ caracteres) para o usuário de demonstração.");
}
const OWNER_EMAIL = (process.env.SEED_ADMIN_EMAIL ?? "owner@fleetprofit.us").toLowerCase();
const PASSWORD = process.env.SEED_ADMIN_PASSWORD;
const DISPATCH_EMAIL = "dispatch@fleetprofit.us";

// ─── Utilidades determinísticas ─────────────────────────────────

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261209);
const between = (min: number, max: number) => min + rand() * (max - min);
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const chance = (p: number) => rand() < p;
const r2 = (n: number) => Math.round(n * 100) / 100;

const DAY = 86_400_000;
const today = new Date();
today.setUTCHours(0, 0, 0, 0);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const dateOnly = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
// Início do histórico: primeiro dia de 6 meses atrás
const historyStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 6, 1));

// ─── Rotas típicas por perfil de operação ───────────────────────

interface Lane {
  from: [string, string];
  to: [string, string];
  miles: number;
  /** frete de referência em USD/milha carregada */
  rpm: number;
  deadhead: [number, number];
  tolls?: number;
  portFees?: number;
  lumper?: number;
}

// Unidade 101 · dry van, regional Sul/Meio-Oeste
const DRY_VAN_LANES: Lane[] = [
  { from: ["Dallas", "TX"], to: ["Chicago", "IL"], miles: 967, rpm: 2.72, deadhead: [15, 60], tolls: 38 },
  { from: ["Chicago", "IL"], to: ["Atlanta", "GA"], miles: 716, rpm: 2.58, deadhead: [20, 80], tolls: 22 },
  { from: ["Atlanta", "GA"], to: ["Dallas", "TX"], miles: 781, rpm: 2.18, deadhead: [10, 50] },
  { from: ["Houston", "TX"], to: ["Memphis", "TN"], miles: 561, rpm: 2.65, deadhead: [20, 90] },
  { from: ["Memphis", "TN"], to: ["Dallas", "TX"], miles: 452, rpm: 2.35, deadhead: [10, 40] },
  { from: ["Kansas City", "MO"], to: ["Chicago", "IL"], miles: 510, rpm: 2.6, deadhead: [30, 90], tolls: 26 },
  { from: ["Dallas", "TX"], to: ["Kansas City", "MO"], miles: 505, rpm: 2.4, deadhead: [10, 40], tolls: 14 },
];

// Unidade 102 · reefer (produce), costa oeste → centro
const REEFER_LANES: Lane[] = [
  { from: ["Salinas", "CA"], to: ["Denver", "CO"], miles: 1175, rpm: 3.05, deadhead: [20, 70], lumper: 225 },
  { from: ["Denver", "CO"], to: ["Dallas", "TX"], miles: 794, rpm: 2.45, deadhead: [15, 60] },
  { from: ["Dallas", "TX"], to: ["Los Angeles", "CA"], miles: 1435, rpm: 2.35, deadhead: [10, 40] },
  { from: ["Los Angeles", "CA"], to: ["Salinas", "CA"], miles: 320, rpm: 2.9, deadhead: [5, 30] },
  { from: ["Laredo", "TX"], to: ["Chicago", "IL"], miles: 1330, rpm: 2.95, deadhead: [40, 120], tolls: 45, lumper: 250 },
  { from: ["Chicago", "IL"], to: ["Dallas", "TX"], miles: 925, rpm: 2.4, deadhead: [10, 60], tolls: 30 },
];

// Unidade 103 · drayage portuário saindo de LA/Long Beach (chassis do cliente, sem trailer)
const PORT_LANES: Lane[] = [
  { from: ["Los Angeles Port", "CA"], to: ["Phoenix", "AZ"], miles: 372, rpm: 3.95, deadhead: [5, 25], portFees: 135 },
  { from: ["Phoenix", "AZ"], to: ["Los Angeles", "CA"], miles: 372, rpm: 2.55, deadhead: [5, 25] },
  { from: ["Long Beach Port", "CA"], to: ["Las Vegas", "NV"], miles: 284, rpm: 4.1, deadhead: [5, 20], portFees: 135 },
  { from: ["Las Vegas", "NV"], to: ["Ontario", "CA"], miles: 230, rpm: 3.2, deadhead: [5, 20] },
  { from: ["Long Beach Port", "CA"], to: ["Tucson", "AZ"], miles: 487, rpm: 3.7, deadhead: [5, 25], portFees: 135 },
  { from: ["Tucson", "AZ"], to: ["Los Angeles", "CA"], miles: 487, rpm: 2.35, deadhead: [5, 25] },
];

const BROKERS = ["TQL", "C.H. Robinson", "Coyote Logistics", "Echo Global", "Arrive Logistics", "RXO", "Landstar"];

async function wipe() {
  const existing = await db.user.findUnique({ where: { email: OWNER_EMAIL }, select: { companyId: true } });
  if (!existing) return;
  const companyId = existing.companyId;
  // Ordem explícita: rotas/lançamentos referenciam caminhões com ON DELETE RESTRICT
  await db.maintenanceRecord.deleteMany({ where: { companyId } });
  await db.paymentCard.deleteMany({ where: { companyId } });
  await db.maintenanceSchedule.deleteMany({ where: { companyId } });
  await db.transaction.deleteMany({ where: { companyId } });
  await db.recurringExpense.deleteMany({ where: { companyId } });
  await db.route.deleteMany({ where: { companyId } });
  await db.laneTemplate.deleteMany({ where: { companyId } });
  await db.customer.deleteMany({ where: { companyId } });
  await db.dieselPrice.deleteMany({ where: { companyId } });
  await db.driver.deleteMany({ where: { companyId } });
  await db.trailer.deleteMany({ where: { companyId } });
  await db.truck.deleteMany({ where: { companyId } });
  await db.user.deleteMany({ where: { companyId } });
  await db.company.delete({ where: { id: companyId } });
}

async function main() {
  await wipe();
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  const company = await db.company.create({
    data: {
      name: "CSL Deliveries LLC",
      usdotNumber: "3845120",
      mcNumber: "1392277",
      fixedCostAllocation: "PER_DAY",
      operatingDaysPerMonth: 22,
      expectedMilesPerMonth: 10000,
      avgMilesPerDay: 550,
      greenMarginPct: 15,
      yellowMarginPct: 5,
      defaultDispatchPct: 0,
      defaultFactoringPct: 0,
      users: {
        create: [
          { name: "Erick Owner", email: OWNER_EMAIL, passwordHash, role: "OWNER", locale: "PT_BR" },
          { name: "Dana Dispatcher", email: DISPATCH_EMAIL, passwordHash, role: "DISPATCHER", locale: "EN_US" },
        ],
      },
    },
    include: { users: true },
  });
  const ownerId = company.users.find((u) => u.role === "OWNER")!.id;
  const companyParams: CompanyParams = {
    fixedCostAllocation: "PER_DAY",
    operatingDaysPerMonth: 22,
    expectedMilesPerMonth: 10000,
    greenMarginPct: 15,
    yellowMarginPct: 5,
  };

  // ─── Frota ──────────────────────────────────────────────────
  // Anuais: IRP ~$2,400 · UCR (3–5 veículos) $111 · HVUT 2290 $550 → gravados ÷ 12
  const annual = { irpMonthly: 200, ucrMonthly: 9.25, hvut2290Monthly: 45.83 };
  // Vencimentos de compliance relativos a hoje, para a demo sempre mostrar o semáforo:
  // 101 com inspeção anual vencendo em 5 dias (vermelho), 102 com seguro em 22 dias (âmbar), 103 em dia
  const compliance = (inspection: number, insurance: number, irp: number, ifta: number) => ({
    annualInspectionExpiresAt: addDays(today, inspection),
    insuranceExpiresAt: addDays(today, insurance),
    irpExpiresAt: addDays(today, irp),
    iftaDecalExpiresAt: addDays(today, ifta),
  });
  const [t101, t102, t103] = await Promise.all([
    db.truck.create({
      data: {
        companyId: company.id, unitNumber: "101", vin: "3AKJHHDR7NSMX1101", plate: "R842TX", plateState: "TX",
        year: 2022, make: "Freightliner", model: "Cascadia 126", odometer: 312_480, mpg: 7.1,
        truckPaymentMonthly: 2850, primaryInsuranceMonthly: 1150, cargoInsuranceMonthly: 165, eldMonthly: 45,
        ...annual, maintenanceReservePerMile: 0.17, ...compliance(5, 140, 200, 21),
      },
    }),
    db.truck.create({
      data: {
        companyId: company.id, unitNumber: "102", vin: "1XKYD49X1MJ441102", plate: "R917TX", plateState: "TX",
        year: 2021, make: "Kenworth", model: "T680", odometer: 401_220, mpg: 6.6,
        truckPaymentMonthly: 2600, primaryInsuranceMonthly: 1150, cargoInsuranceMonthly: 210, eldMonthly: 45,
        ...annual, maintenanceReservePerMile: 0.19, ...compliance(160, 22, 90, 21),
      },
    }),
    db.truck.create({
      data: {
        companyId: company.id, unitNumber: "103", vin: "4V4NC9EH5PN611103", plate: "R203TX", plateState: "TX",
        year: 2023, make: "Volvo", model: "VNL 760", odometer: 158_930, mpg: 7.4,
        truckPaymentMonthly: 3100, primaryInsuranceMonthly: 1200, cargoInsuranceMonthly: 165, eldMonthly: 45,
        ...annual, maintenanceReservePerMile: 0.15, ...compliance(250, 180, 300, 21),
      },
    }),
  ]);

  const [reefer, dryVan] = await Promise.all([
    db.trailer.create({
      data: {
        companyId: company.id, unitNumber: "T-201", type: "REEFER", vin: "1UYVS2539LU201201", year: 2020,
        make: "Utility 3000R", lengthFt: 53, monthlyPayment: 950, reeferGallonsPerHour: 0.9,
        annualInspectionExpiresAt: addDays(today, 45), irpExpiresAt: addDays(today, 200), insuranceExpiresAt: addDays(today, 140),
      },
    }),
    db.trailer.create({
      data: { companyId: company.id, unitNumber: "T-202", type: "DRY_VAN", vin: "1JJV532D9KL202202", year: 2019, make: "Wabash", lengthFt: 53, monthlyPayment: 650 },
    }),
  ]);

  const [mike, carlos, darnell] = await Promise.all([
    db.driver.create({
      data: {
        companyId: company.id, firstName: "Mike", lastName: "Johnson", type: "COMPANY_DRIVER", phone: "(214) 555-0142",
        cdlNumber: "TX40918823", cdlState: "TX", cdlExpiresAt: new Date("2028-04-30"), medicalExpiresAt: addDays(today, 20), clearinghouseExpiresAt: addDays(today, 120),
        hiredAt: new Date("2022-03-01"), defaultTruckId: t101.id,
        payModel: "PER_MILE", payPerLoadedMile: 0.62, payPerEmptyMile: 0.5,
      },
    }),
    db.driver.create({
      data: {
        companyId: company.id, firstName: "Carlos", lastName: "Ramirez", type: "OWNER_OPERATOR", phone: "(956) 555-0187",
        cdlNumber: "TX51230987", cdlState: "TX", cdlExpiresAt: new Date("2027-11-30"), medicalExpiresAt: new Date("2027-02-10"), clearinghouseExpiresAt: addDays(today, -3),
        hiredAt: new Date("2023-08-14"), defaultTruckId: t102.id,
        payModel: "PERCENT_OF_GROSS", payPercentOfGross: 25,
        notes: "1099 contractor on company equipment; settlement = 25% of linehaul.",
      },
    }),
    db.driver.create({
      data: {
        companyId: company.id, firstName: "Darnell", lastName: "Brooks", type: "COMPANY_DRIVER", phone: "(562) 555-0119",
        cdlNumber: "D4471920", cdlState: "CA", cdlExpiresAt: new Date("2029-01-31"), medicalExpiresAt: new Date("2027-09-01"), clearinghouseExpiresAt: addDays(today, 200),
        hiredAt: new Date("2024-01-08"), defaultTruckId: t103.id,
        payModel: "FLAT_PER_DAY", payFlatAmount: 285,
        notes: "Port drayage / regional. TWIC card on file.",
      },
    }),
  ]);

  // ─── Diesel semanal (média EUA) ─────────────────────────────
  const dieselByWeek: { date: Date; price: number }[] = [];
  let price = 3.62;
  for (let d = new Date(historyStart); d <= today; d = addDays(d, 7)) {
    price = Math.min(4.15, Math.max(3.45, price + between(-0.06, 0.07)));
    dieselByWeek.push({ date: dateOnly(d), price: Math.round(price * 1000) / 1000 });
  }
  await db.dieselPrice.createMany({
    data: dieselByWeek.map((w) => ({ companyId: company.id, effectiveDate: w.date, pricePerGallon: w.price, region: "US Average", source: "EIA (demo)" })),
  });
  const dieselOn = (d: Date) => [...dieselByWeek].reverse().find((w) => w.date <= d)?.price ?? 3.7;

  // ─── Despesas recorrentes ───────────────────────────────────
  type Rec = { category: TransactionCategory; description: string; amount: number; dayOfMonth: number; truckId?: string; trailerId?: string; vendor?: string };
  const recurringDefs: Rec[] = [];
  for (const t of [t101, t102, t103]) {
    recurringDefs.push(
      { category: "EQUIPMENT_PAYMENT", description: `Truck payment · ${t.unitNumber}`, amount: Number(t.truckPaymentMonthly), dayOfMonth: 5, truckId: t.id, vendor: "Daimler Truck Financial" },
      {
        category: "INSURANCE",
        description: `Primary liability, physical damage & cargo · ${t.unitNumber}`,
        amount: Number(t.primaryInsuranceMonthly) + Number(t.cargoInsuranceMonthly),
        dayOfMonth: 1,
        truckId: t.id,
        vendor: "Progressive Commercial",
      },
      { category: "ELD_TELEMATICS", description: `ELD subscription · ${t.unitNumber}`, amount: Number(t.eldMonthly), dayOfMonth: 1, truckId: t.id, vendor: "Motive" },
    );
  }
  recurringDefs.push(
    { category: "TRAILER_RENTAL", description: "Reefer trailer lease · T-201", amount: 950, dayOfMonth: 10, truckId: t102.id, trailerId: reefer.id, vendor: "XTRA Lease" },
    { category: "EQUIPMENT_PAYMENT", description: "Dry van payment · T-202", amount: 650, dayOfMonth: 10, truckId: t101.id, trailerId: dryVan.id, vendor: "Wells Fargo Equipment" },
    { category: "ADMINISTRATIVE", description: "Office rent · Dallas, TX", amount: 1200, dayOfMonth: 1, vendor: "Mockingbird Business Park" },
    { category: "ADMINISTRATIVE", description: "TMS, accounting & load board subscriptions", amount: 389, dayOfMonth: 3, vendor: "DAT / QuickBooks" },
    { category: "ADMINISTRATIVE", description: "Phones & internet", amount: 176, dayOfMonth: 15, vendor: "Verizon Business" },
  );
  const recurring = await Promise.all(
    recurringDefs.map((r) => db.recurringExpense.create({ data: { companyId: company.id, ...r } })),
  );

  const tx: Prisma.TransactionCreateManyInput[] = [];

  // Lançamentos recorrentes de cada mês do histórico (inclusive o atual, já vencido)
  for (let m = new Date(historyStart); m <= today; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    for (const r of recurring) {
      const date = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), r.dayOfMonth));
      if (date > today) continue;
      tx.push({
        companyId: company.id, recurringId: r.id, createdById: ownerId, type: "EXPENSE", category: r.category,
        status: "CONFIRMED", date, paidAt: date, amount: r.amount, description: r.description, vendor: r.vendor,
        truckId: r.truckId, trailerId: r.trailerId, channel: "ACH",
      });
    }
  }

  // ─── Cargas ─────────────────────────────────────────────────
  const fleet = [
    { truck: t101, trailer: dryVan, driver: mike, lanes: DRY_VAN_LANES, factoring: 0 },
    { truck: t102, trailer: reefer, driver: carlos, lanes: REEFER_LANES, factoring: 2.5 },
    { truck: t103, trailer: null, driver: darnell, lanes: PORT_LANES, factoring: 0 },
  ];
  let routeCount = 0;

  for (const unit of fleet) {
    const truckParams = {
      mpg: Number(unit.truck.mpg),
      maintenanceReservePerMile: Number(unit.truck.maintenanceReservePerMile),
      fixedMonthly: truckFixedMonthly({
        truckPaymentMonthly: Number(unit.truck.truckPaymentMonthly),
        primaryInsuranceMonthly: Number(unit.truck.primaryInsuranceMonthly),
        cargoInsuranceMonthly: Number(unit.truck.cargoInsuranceMonthly),
        eldMonthly: Number(unit.truck.eldMonthly),
        irpMonthly: Number(unit.truck.irpMonthly),
        ucrMonthly: Number(unit.truck.ucrMonthly),
        hvut2290Monthly: Number(unit.truck.hvut2290Monthly),
        otherFixedMonthly: Number(unit.truck.otherFixedMonthly),
      }),
    };
    const trailerParams = unit.trailer
      ? { monthlyPayment: Number(unit.trailer.monthlyPayment), reeferGallonsPerHour: unit.trailer.reeferGallonsPerHour ? Number(unit.trailer.reeferGallonsPerHour) : null }
      : null;
    const driverParams = {
      payModel: unit.driver.payModel,
      payPerLoadedMile: unit.driver.payPerLoadedMile ? Number(unit.driver.payPerLoadedMile) : null,
      payPerEmptyMile: unit.driver.payPerEmptyMile ? Number(unit.driver.payPerEmptyMile) : null,
      payPercentOfGross: unit.driver.payPercentOfGross ? Number(unit.driver.payPercentOfGross) : null,
      payFlatAmount: unit.driver.payFlatAmount ? Number(unit.driver.payFlatAmount) : null,
    };

    // Agenda: uma carga após a outra; ~1 dia de folga a cada 5 cargas; até 6 dias à frente (BOOKED)
    let cursor = addDays(historyStart, Math.floor(between(0, 3)));
    let seq = 0;
    while (cursor <= addDays(today, 6)) {
      const lane = unit.lanes[seq % unit.lanes.length];
      seq++;
      const loadedMiles = Math.round(lane.miles * between(0.98, 1.03));
      const deadheadMiles = Math.round(between(lane.deadhead[0], lane.deadhead[1]));
      // Frete com variação de mercado; uma carga ruim de vez em quando (backhaul barato → vermelho)
      const market = chance(0.06) ? between(0.65, 0.78) : between(0.97, 1.15);
      const grossRate = Math.round((lane.rpm * loadedMiles * market) / 5) * 5;
      const diesel = dieselOn(cursor);
      const days = estimateDays(loadedMiles + deadheadMiles, 550);
      const reeferHours = trailerParams?.reeferGallonsPerHour ? Math.round((loadedMiles / 550) * 24) : 0;
      const detention = chance(0.08) ? 150 : 0;

      const input = {
        loadedMiles, deadheadMiles, grossRate, dieselPrice: diesel, estimatedDays: days, reeferHours,
        tolls: lane.tolls ?? 0, portFees: lane.portFees ?? 0, lumperFees: lane.lumper ?? 0,
        detentionLayover: 0, escortPermits: 0, otherCosts: 0,
        dispatchFeePct: 0, factoringFeePct: unit.factoring,
      };
      const res = computeViability(input, truckParams, trailerParams, driverParams, companyParams);

      const pickup = new Date(cursor.getTime() + 12 * 3_600_000);
      const isFuture = cursor > today;
      const age = (today.getTime() - cursor.getTime()) / DAY;
      const status = isFuture
        ? "BOOKED"
        : age > 14
          ? "PAID"
          : age > 5
            ? "INVOICED"
            : age > days
              ? "DELIVERED"
              : "IN_TRANSIT";
      const cancelled = !isFuture && chance(0.015);

      const route = await db.route.create({
        data: {
          companyId: company.id, createdById: ownerId, truckId: unit.truck.id, trailerId: unit.trailer?.id ?? null, driverId: unit.driver.id,
          status: cancelled ? "CANCELLED" : status, approvedAt: addDays(cursor, -2),
          loadNumber: `LS${String(24000 + routeCount).padStart(6, "0")}`, brokerName: pick(BROKERS),
          originCity: lane.from[0], originState: lane.from[1], destCity: lane.to[0], destState: lane.to[1],
          originLabel: `${lane.from[0]}, ${lane.from[1]}`, originCoords: coordsOf(lane.from) ?? undefined,
          destinationLabel: `${lane.to[0]}, ${lane.to[1]}`, destinationCoords: coordsOf(lane.to) ?? undefined,
          pickupDate: pickup, deliveryDate: addDays(pickup, days), estimatedDays: days,
          loadedMiles, deadheadMiles, grossRate, dieselPricePerGallon: diesel, mpgSnapshot: truckParams.mpg, reeferHours,
          tolls: input.tolls, portFees: input.portFees, lumperFees: input.lumperFees, detentionLayover: 0, escortPermits: 0, otherCosts: 0,
          dispatchFeePct: 0, factoringFeePct: unit.factoring,
          fuelGallons: res.fuelGallons, fuelCost: res.fuelCost, reeferFuelCost: res.reeferFuelCost, driverPay: res.driverPay,
          maintenanceCost: res.maintenanceCost, fixedCostShare: res.fixedCostShare, dispatchFee: res.dispatchFee, factoringFee: res.factoringFee,
          totalCost: res.totalCost, netProfit: res.netProfit, marginPct: res.marginPct, grossRpm: res.grossRpm, realRpm: res.realRpm,
          cpm: res.cpm, viability: res.viability,
        },
      });
      routeCount++;

      // Lançamentos: despesas já pagas na viagem são realizadas; a receita só após o pagamento
      const lane$ = `${lane.from[0]}, ${lane.from[1]} → ${lane.to[0]}, ${lane.to[1]}`;
      const date = dateOnly(cursor);
      const expenseStatus = cancelled ? "VOID" : isFuture ? "PROJECTED" : "CONFIRMED";
      // Competência: receita reconhecida na entrega; o pagamento só define paidAt
      const revenueStatus = cancelled ? "VOID" : status === "BOOKED" || status === "IN_TRANSIT" ? "PROJECTED" : "CONFIRMED";
      // Com factoring o adiantamento cai ~2 dias após a entrega; direto, o broker paga em ~30 dias
      const factoredAndFunded = unit.factoring > 0 && (status === "INVOICED" || status === "DELIVERED") && age > days + 2;
      const paidAt = status === "PAID" || factoredAndFunded ? addDays(date, unit.factoring > 0 ? Math.ceil(days) + 2 : 30) : null;
      const base = { companyId: company.id, routeId: route.id, truckId: unit.truck.id, trailerId: unit.trailer?.id ?? null, createdById: ownerId, date };
      const fuelActual = r2((res.fuelCost + res.reeferFuelCost) * between(0.96, 1.05));

      tx.push(
        {
          ...base, type: "INCOME", category: "FREIGHT_REVENUE", status: revenueStatus, paidAt, amount: grossRate,
          description: `Freight · ${lane$} · #${route.loadNumber}`, vendor: route.brokerName, reference: route.loadNumber,
          channel: unit.factoring > 0 ? "FACTORING" : "ACH",
        },
        {
          ...base, type: "EXPENSE", category: "FUEL", status: expenseStatus, amount: fuelActual, description: `Diesel · ${lane$}`,
          gallons: r2(fuelActual / diesel), fuelState: lane.from[1], vendor: pick(["Pilot Flying J", "Love's", "TA Petro"]), channel: "CARD",
        },
        {
          ...base, type: "EXPENSE", category: "DRIVER_PAYROLL", status: expenseStatus, amount: res.driverPay, driverId: unit.driver.id,
          description: `Driver pay · ${unit.driver.firstName} ${unit.driver.lastName} · ${lane$}`, channel: "ACH",
        },
      );
      if (input.tolls) tx.push({ ...base, type: "EXPENSE", category: "TOLLS", status: expenseStatus, amount: input.tolls, description: `Tolls · ${lane$}`, channel: "CARD" });
      if (input.portFees) tx.push({ ...base, type: "EXPENSE", category: "PORT_TERMINAL_FEES", status: expenseStatus, amount: input.portFees, description: `Pier Pass / terminal & chassis split · ${lane$}`, channel: "CARD" });
      if (input.lumperFees) {
        tx.push({ ...base, type: "EXPENSE", category: "LUMPER_FEES", status: expenseStatus, amount: input.lumperFees, description: `Lumper · ${lane$}`, channel: "CARD" });
        // Lumper é reembolsado pelo broker junto com o frete
        tx.push({ ...base, type: "INCOME", category: "LUMPER_REIMBURSEMENT", status: revenueStatus, paidAt, amount: input.lumperFees, description: `Lumper reimbursement · #${route.loadNumber}`, vendor: route.brokerName });
      }
      if (res.factoringFee) tx.push({ ...base, type: "EXPENSE", category: "FACTORING_FEES", status: revenueStatus, amount: res.factoringFee, description: `Factoring fee 2.5% · #${route.loadNumber}`, vendor: "RTS Financial" });
      if (detention && !isFuture && !cancelled) {
        tx.push({ ...base, type: "INCOME", category: "DETENTION_REVENUE", status: revenueStatus, paidAt, amount: detention, description: `Detention 3 hrs · #${route.loadNumber}`, vendor: route.brokerName });
      }

      cursor = addDays(cursor, Math.ceil(days + (seq % 5 === 0 ? 1.5 : 0.5)));
    }

    // Manutenção e pneus reais (aleatórios, com uma preventiva por mês)
    for (let m = new Date(historyStart); m <= today; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
      const pmDate = dateOnly(addDays(m, Math.floor(between(3, 25))));
      if (pmDate <= today) {
        tx.push({
          companyId: company.id, truckId: unit.truck.id, createdById: ownerId, type: "EXPENSE", category: "REPAIRS_MAINTENANCE",
          status: "CONFIRMED", date: pmDate, paidAt: pmDate, amount: r2(between(380, 620)), description: `PM service (oil, filters, grease) · ${unit.truck.unitNumber}`,
          vendor: pick(["Rush Truck Center", "TA Truck Service", "Speedco"]), channel: "CARD",
        });
      }
      if (chance(0.45)) {
        const d = dateOnly(addDays(m, Math.floor(between(1, 27))));
        if (d <= today) {
          tx.push({
            companyId: company.id, truckId: unit.truck.id, createdById: ownerId, type: "EXPENSE", category: "REPAIRS_MAINTENANCE",
            status: "CONFIRMED", date: d, paidAt: d, amount: r2(between(650, 3400)),
            description: pick(["Brake chambers & slack adjusters", "DEF sensor replacement", "Air compressor repair", "A/C compressor", "Turbo actuator", "Wheel seal & hub"]) + ` · ${unit.truck.unitNumber}`,
            vendor: pick(["Rush Truck Center", "Kenworth of Dallas", "Vanguard Truck Center"]), channel: "CARD",
          });
        }
      }
      if (chance(0.2)) {
        const d = dateOnly(addDays(m, Math.floor(between(1, 27))));
        if (d <= today) {
          tx.push({
            companyId: company.id, truckId: unit.truck.id, createdById: ownerId, type: "EXPENSE", category: "TIRES",
            status: "CONFIRMED", date: d, paidAt: d, amount: r2(between(1900, 3100)), description: `Drive tires (4) · ${unit.truck.unitNumber}`,
            vendor: "Southern Tire Mart", channel: "CARD",
          });
        }
      }
    }
  }

  // ─── Impostos e licenças anuais/trimestrais dentro da janela ─
  const inWindow = (d: Date) => d >= historyStart && d <= today;
  for (let y = historyStart.getUTCFullYear(); y <= today.getUTCFullYear(); y++) {
    // HVUT Form 2290: vence em 31/ago
    const hvut = new Date(Date.UTC(y, 7, 28));
    if (inWindow(hvut)) {
      for (const t of [t101, t102, t103]) {
        tx.push({ companyId: company.id, truckId: t.id, createdById: ownerId, type: "EXPENSE", category: "TAXES_IFTA_2290", status: "CONFIRMED", date: hvut, paidAt: hvut, amount: 550, description: `HVUT Form 2290 · ${t.unitNumber}`, vendor: "IRS", channel: "ACH" });
      }
    }
    // IFTA trimestral (último dia do mês seguinte ao trimestre)
    for (const [mm, dd] of [[0, 31], [3, 30], [6, 31], [9, 31]] as const) {
      const d = new Date(Date.UTC(y, mm, dd));
      if (inWindow(d)) {
        tx.push({ companyId: company.id, createdById: ownerId, type: "EXPENSE", category: "TAXES_IFTA_2290", status: "CONFIRMED", date: d, paidAt: d, amount: r2(between(280, 920)), description: "IFTA quarterly return", vendor: "Texas Comptroller", channel: "ACH" });
      }
    }
    // IRP renovação (dez) e UCR (dez, para o ano seguinte)
    const irp = new Date(Date.UTC(y, 11, 2));
    if (inWindow(irp)) {
      tx.push({ companyId: company.id, createdById: ownerId, type: "EXPENSE", category: "LICENSES_PERMITS", status: "CONFIRMED", date: irp, paidAt: irp, amount: 7200, description: "IRP apportioned plates renewal (3 units)", vendor: "TxDMV", channel: "ACH" });
      tx.push({ companyId: company.id, createdById: ownerId, type: "EXPENSE", category: "LICENSES_PERMITS", status: "CONFIRMED", date: irp, paidAt: irp, amount: 111, description: "UCR registration (3–5 power units)", vendor: "UCR Plan", channel: "CARD" });
    }
  }
  // Um TONU recebido
  const tonuDate = dateOnly(addDays(today, -40));
  tx.push({ companyId: company.id, truckId: t101.id, createdById: ownerId, type: "INCOME", category: "TONU_REVENUE", status: "CONFIRMED", date: tonuDate, paidAt: tonuDate, amount: 250, description: "TONU · shipper cancelled after dispatch", vendor: "Coyote Logistics", channel: "ACH" });

  // Vencimento e baixa (caixa): frete vence em 30 dias (2 via factoring); despesas de estrada
  // são pagas no cartão na hora; folha do motorista é paga 5 dias depois.
  const PAID_ON_THE_ROAD: TransactionCategory[] = ["FUEL", "TOLLS", "PORT_TERMINAL_FEES", "LUMPER_FEES", "DETENTION_LAYOVER", "ESCORT_PERMITS"];
  for (const t of tx) {
    const date = t.date as Date;
    if (t.type === "INCOME") {
      t.dueDate ??= addDays(date, t.channel === "FACTORING" ? 2 : 30);
    } else if (t.category === "DRIVER_PAYROLL" && t.routeId) {
      t.dueDate = addDays(date, 5);
      if (t.status === "CONFIRMED" && t.dueDate <= today) t.paidAt ??= t.dueDate;
    } else {
      t.dueDate ??= date;
      if (t.status === "CONFIRMED" && PAID_ON_THE_ROAD.includes(t.category) && date <= today) t.paidAt ??= date;
    }
  }
  // Taxa de factoring é descontada no mesmo dia em que o frete é antecipado
  const revenuePaid = new Map(tx.filter((t) => t.category === "FREIGHT_REVENUE" && t.routeId).map((t) => [t.routeId, t.paidAt]));
  for (const t of tx) if (t.category === "FACTORING_FEES" && t.routeId) t.paidAt ??= revenuePaid.get(t.routeId) ?? null;

  for (let i = 0; i < tx.length; i += 500) {
    await db.transaction.createMany({ data: tx.slice(i, i + 500) });
  }

  // Uma simulação em rascunho para a lista de cargas
  await db.route.create({
    data: {
      companyId: company.id, createdById: ownerId, truckId: t101.id, trailerId: dryVan.id, driverId: mike.id, status: "DRAFT",
      originCity: "Dallas", originState: "TX", destCity: "Chicago", destState: "IL", brokerName: "DAT load board",
      pickupDate: new Date(addDays(today, 8).getTime() + 12 * 3_600_000), estimatedDays: 2,
      loadedMiles: 967, deadheadMiles: 35, grossRate: 2350, dieselPricePerGallon: dieselByWeek.at(-1)!.price, mpgSnapshot: 7.1,
      ...(() => {
        const r = computeViability(
          { loadedMiles: 967, deadheadMiles: 35, grossRate: 2350, dieselPrice: dieselByWeek.at(-1)!.price, estimatedDays: 2, reeferHours: 0, tolls: 38, portFees: 0, lumperFees: 0, detentionLayover: 0, escortPermits: 0, otherCosts: 0, dispatchFeePct: 0, factoringFeePct: 0 },
          { mpg: 7.1, maintenanceReservePerMile: 0.17, fixedMonthly: 2850 + 1150 + 165 + 45 + 200 + 9.25 + 45.83 },
          { monthlyPayment: 650, reeferGallonsPerHour: null },
          { payModel: "PER_MILE", payPerLoadedMile: 0.62, payPerEmptyMile: 0.5, payPercentOfGross: null, payFlatAmount: null },
          companyParams,
        );
        return {
          tolls: 38, fuelGallons: r.fuelGallons, fuelCost: r.fuelCost, reeferFuelCost: 0, driverPay: r.driverPay, maintenanceCost: r.maintenanceCost,
          fixedCostShare: r.fixedCostShare, dispatchFee: 0, factoringFee: 0, totalCost: r.totalCost, netProfit: r.netProfit, marginPct: r.marginPct,
          grossRpm: r.grossRpm, realRpm: r.realRpm, cpm: r.cpm, viability: r.viability,
        };
      })(),
    },
  });

  const cardPurchases = await seedCards(db, company.id);
  await seedCustomers(db, company.id);
  console.log(`✔ Cartões: 2 cartões e ${cardPurchases} compras em faturas.`);
  const maintenanceCount = await seedMaintenance(db, company.id);
  console.log(`✔ Manutenção: ${maintenanceCount} serviços e 4 planos por caminhão.`);

  console.log(`✔ Seed concluído: ${routeCount + 1} cargas, ${tx.length} lançamentos, ${dieselByWeek.length} preços de diesel.`);
  console.log(`  Login: ${OWNER_EMAIL} / ${PASSWORD}  (owner)`);
  console.log(`         ${DISPATCH_EMAIL} / ${PASSWORD}  (dispatcher, sem acesso ao financeiro)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
