import { describe, expect, it } from "vitest";
import { computeDriverPay, computeViability, estimateDays, type CompanyParams, type LoadInputs } from "@/lib/calc/route-viability";

const company: CompanyParams = {
  fixedCostAllocation: "PER_DAY",
  operatingDaysPerMonth: 22,
  expectedMilesPerMonth: 10000,
  greenMarginPct: 15,
  yellowMarginPct: 5,
};

const load: LoadInputs = {
  loadedMiles: 900,
  deadheadMiles: 100,
  grossRate: 3000,
  dieselPrice: 4,
  estimatedDays: 2,
  reeferHours: 0,
  tolls: 50,
  portFees: 0,
  lumperFees: 0,
  detentionLayover: 0,
  escortPermits: 0,
  otherCosts: 0,
  dispatchFeePct: 0,
  factoringFeePct: 0,
};

const truck = { mpg: 6.25, fixedMonthly: 4400, maintenanceReservePerMile: 0.2 };
const perMileDriver = { payModel: "PER_MILE" as const, payPerLoadedMile: 0.6, payPerEmptyMile: 0.5, payPercentOfGross: null, payFlatAmount: null };

describe("computeViability", () => {
  it("soma combustível, motorista, manutenção, rateio fixo e custos da carga", () => {
    const r = computeViability(load, truck, null, perMileDriver, company);
    // 1000 mi / 6.25 MPG = 160 gal × $4 = $640
    expect(r.fuelGallons).toBe(160);
    expect(r.fuelCost).toBe(640);
    // 900 × 0.60 + 100 × 0.50
    expect(r.driverPay).toBe(590);
    expect(r.maintenanceCost).toBe(200);
    // 4400 / 22 dias × 2 dias
    expect(r.fixedCostShare).toBe(400);
    expect(r.totalCost).toBe(640 + 590 + 200 + 400 + 50);
    expect(r.netProfit).toBe(3000 - 1880);
    expect(r.marginPct).toBeCloseTo(37.33, 2);
    expect(r.grossRpm).toBeCloseTo(3.3333, 4);
    expect(r.realRpm).toBe(3);
    expect(r.cpm).toBe(1.88);
    expect(r.viability).toBe("GREEN");
  });

  it("classifica amarelo e vermelho pelas faixas da empresa", () => {
    expect(computeViability({ ...load, grossRate: 2000 }, truck, null, perMileDriver, company).viability).toBe("YELLOW");
    expect(computeViability({ ...load, grossRate: 1700 }, truck, null, perMileDriver, company).viability).toBe("RED");
  });

  it("aplica dispatch e factoring sobre o frete bruto", () => {
    const r = computeViability({ ...load, dispatchFeePct: 10, factoringFeePct: 3 }, truck, null, perMileDriver, company);
    expect(r.dispatchFee).toBe(300);
    expect(r.factoringFee).toBe(90);
  });

  it("rateia custos fixos por milha quando configurado", () => {
    const r = computeViability(load, truck, { monthlyPayment: 600, reeferGallonsPerHour: null }, perMileDriver, {
      ...company,
      fixedCostAllocation: "PER_MILE",
    });
    // (4400 + 600) / 10000 mi × 1000 mi
    expect(r.fixedCostShare).toBe(500);
  });

  it("calcula diesel do reefer pelas horas de refrigeração", () => {
    const r = computeViability({ ...load, reeferHours: 30 }, truck, { monthlyPayment: 0, reeferGallonsPerHour: 0.9 }, perMileDriver, company);
    expect(r.reeferFuelCost).toBe(108);
  });

  it("frete de equilíbrio zera o lucro", () => {
    const r = computeViability({ ...load, factoringFeePct: 3 }, truck, null, { ...perMileDriver, payModel: "PERCENT_OF_GROSS", payPercentOfGross: 25 }, company);
    const atBreakEven = computeViability(
      { ...load, factoringFeePct: 3, grossRate: r.breakEvenRate },
      truck,
      null,
      { ...perMileDriver, payModel: "PERCENT_OF_GROSS", payPercentOfGross: 25 },
      company,
    );
    expect(Math.abs(atBreakEven.netProfit)).toBeLessThan(0.05);
  });

  it("não quebra com entradas vazias", () => {
    const r = computeViability({ ...load, loadedMiles: 0, deadheadMiles: 0, grossRate: 0 }, truck, null, null, company);
    expect(r.totalMiles).toBe(0);
    expect(r.cpm).toBe(0);
    expect(r.grossRpm).toBe(0);
  });
});

describe("computeDriverPay", () => {
  const base = { loadedMiles: 500, deadheadMiles: 50, grossRate: 2000, estimatedDays: 1.5 };
  it("paga deadhead igual à milha carregada quando não há taxa de vazio", () => {
    expect(computeDriverPay({ ...perMileDriver, payPerEmptyMile: null }, base)).toBe(330);
  });
  it("percentual do bruto", () => {
    expect(computeDriverPay({ ...perMileDriver, payModel: "PERCENT_OF_GROSS", payPercentOfGross: 28 }, base)).toBe(560);
  });
  it("diária e valor por viagem", () => {
    expect(computeDriverPay({ ...perMileDriver, payModel: "FLAT_PER_DAY", payFlatAmount: 300 }, base)).toBe(450);
    expect(computeDriverPay({ ...perMileDriver, payModel: "FLAT_PER_TRIP", payFlatAmount: 400 }, base)).toBe(400);
  });
});

describe("estimateDays", () => {
  it("arredonda para meio dia, mínimo 1", () => {
    expect(estimateDays(100, 550)).toBe(1);
    expect(estimateDays(1000, 550)).toBe(2);
    expect(estimateDays(1435, 550)).toBe(3);
  });
});
