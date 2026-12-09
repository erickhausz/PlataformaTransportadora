import { round2, round4 } from "@/lib/format";

/**
 * Motor de viabilidade de rota (Route Analyzer).
 *
 * Função pura: roda no navegador para o resultado em tempo real e no servidor ao
 * aprovar a carga, garantindo que o número gravado é o mesmo exibido e que o
 * cliente não consegue adulterar o resultado.
 */

export type PayModel = "PER_MILE" | "PERCENT_OF_GROSS" | "FLAT_PER_DAY" | "FLAT_PER_TRIP";
export type Allocation = "PER_DAY" | "PER_MILE";
export type Viability = "GREEN" | "YELLOW" | "RED";

export interface TruckParams {
  mpg: number;
  /** Soma dos custos fixos mensais do caminhão (parcela, seguros, ELD, licenças). */
  fixedMonthly: number;
  maintenanceReservePerMile: number;
}

export interface TrailerParams {
  monthlyPayment: number;
  reeferGallonsPerHour: number | null;
}

export interface DriverParams {
  payModel: PayModel;
  payPerLoadedMile: number | null;
  payPerEmptyMile: number | null;
  payPercentOfGross: number | null;
  payFlatAmount: number | null;
}

export interface CompanyParams {
  fixedCostAllocation: Allocation;
  operatingDaysPerMonth: number;
  expectedMilesPerMonth: number;
  greenMarginPct: number;
  yellowMarginPct: number;
}

export interface LoadInputs {
  loadedMiles: number;
  deadheadMiles: number;
  grossRate: number;
  dieselPrice: number;
  estimatedDays: number;
  reeferHours: number;
  tolls: number;
  portFees: number;
  lumperFees: number;
  detentionLayover: number;
  escortPermits: number;
  otherCosts: number;
  dispatchFeePct: number;
  factoringFeePct: number;
}

export type CostKey =
  | "fuel"
  | "reeferFuel"
  | "driverPay"
  | "maintenance"
  | "fixedShare"
  | "tolls"
  | "portFees"
  | "lumperFees"
  | "detentionLayover"
  | "escortPermits"
  | "otherCosts"
  | "dispatchFee"
  | "factoringFee";

export interface ViabilityResult {
  totalMiles: number;
  fuelGallons: number;
  fuelCost: number;
  reeferFuelCost: number;
  driverPay: number;
  maintenanceCost: number;
  fixedCostShare: number;
  dispatchFee: number;
  factoringFee: number;
  loadSpecificCosts: number;
  totalCost: number;
  netProfit: number;
  marginPct: number;
  grossRpm: number;
  realRpm: number;
  cpm: number;
  /** Lucro por milha total (loaded + deadhead). */
  profitPerMile: number;
  /** Menor frete que ainda empata (lucro zero), considerando as taxas percentuais. */
  breakEvenRate: number;
  viability: Viability;
  breakdown: { key: CostKey; amount: number }[];
}

/** Duração estimada da viagem em dias, arredondada para meio dia (mínimo 1). */
export function estimateDays(totalMiles: number, avgMilesPerDay: number): number {
  if (totalMiles <= 0 || avgMilesPerDay <= 0) return 1;
  return Math.max(1, Math.ceil((totalMiles / avgMilesPerDay) * 2) / 2);
}

/** Limite federal de direção (FMCSA Hours of Service): 11 horas dirigindo por turno. */
export const HOS_DRIVING_HOURS_PER_DAY = 11;

/**
 * Dias de viagem a partir do tempo de direção calculado pelo roteador, respeitando
 * o limite de 11 h/dia do HOS. Arredonda para meio dia, mínimo 1.
 */
export function estimateDaysFromHours(driveHours: number): number {
  if (driveHours <= 0) return 1;
  return Math.max(1, Math.ceil((driveHours / HOS_DRIVING_HOURS_PER_DAY) * 2) / 2);
}

export function computeDriverPay(
  driver: DriverParams | null,
  load: Pick<LoadInputs, "loadedMiles" | "deadheadMiles" | "grossRate" | "estimatedDays">,
): number {
  if (!driver) return 0;
  switch (driver.payModel) {
    case "PER_MILE": {
      const loadedRate = driver.payPerLoadedMile ?? 0;
      // Sem taxa específica para milha vazia, o deadhead é pago como milha carregada.
      const emptyRate = driver.payPerEmptyMile ?? loadedRate;
      return load.loadedMiles * loadedRate + load.deadheadMiles * emptyRate;
    }
    case "PERCENT_OF_GROSS":
      return (load.grossRate * (driver.payPercentOfGross ?? 0)) / 100;
    case "FLAT_PER_DAY":
      return (driver.payFlatAmount ?? 0) * load.estimatedDays;
    case "FLAT_PER_TRIP":
      return driver.payFlatAmount ?? 0;
  }
}

export function classify(marginPct: number, netProfit: number, company: CompanyParams): Viability {
  if (netProfit < 0) return "RED";
  if (marginPct >= company.greenMarginPct) return "GREEN";
  if (marginPct >= company.yellowMarginPct) return "YELLOW";
  return "RED";
}

export function computeViability(
  load: LoadInputs,
  truck: TruckParams,
  trailer: TrailerParams | null,
  driver: DriverParams | null,
  company: CompanyParams,
): ViabilityResult {
  const loaded = Math.max(0, load.loadedMiles);
  const deadhead = Math.max(0, load.deadheadMiles);
  const totalMiles = loaded + deadhead;
  const gross = Math.max(0, load.grossRate);

  const fuelGallons = truck.mpg > 0 ? totalMiles / truck.mpg : 0;
  const fuelCost = fuelGallons * load.dieselPrice;
  const reeferFuelCost = trailer?.reeferGallonsPerHour
    ? trailer.reeferGallonsPerHour * load.reeferHours * load.dieselPrice
    : 0;

  const driverPay = computeDriverPay(driver, { ...load, loadedMiles: loaded, deadheadMiles: deadhead });
  const maintenanceCost = totalMiles * truck.maintenanceReservePerMile;

  // Diluição dos custos fixos do caminhão + trailer na viagem
  const fixedMonthly = truck.fixedMonthly + (trailer?.monthlyPayment ?? 0);
  const fixedCostShare =
    company.fixedCostAllocation === "PER_MILE"
      ? company.expectedMilesPerMonth > 0
        ? (fixedMonthly / company.expectedMilesPerMonth) * totalMiles
        : 0
      : company.operatingDaysPerMonth > 0
        ? (fixedMonthly / company.operatingDaysPerMonth) * load.estimatedDays
        : 0;

  const dispatchFee = (gross * load.dispatchFeePct) / 100;
  const factoringFee = (gross * load.factoringFeePct) / 100;

  const loadSpecificCosts =
    load.tolls + load.portFees + load.lumperFees + load.detentionLayover + load.escortPermits + load.otherCosts;

  const totalCost =
    fuelCost +
    reeferFuelCost +
    driverPay +
    maintenanceCost +
    fixedCostShare +
    dispatchFee +
    factoringFee +
    loadSpecificCosts;

  const netProfit = gross - totalCost;
  const marginPct = gross > 0 ? (netProfit / gross) * 100 : totalCost > 0 ? -100 : 0;

  // Break-even: custos que não dependem do frete / (1 - % que incidem sobre o frete)
  const pctOfGross =
    (load.dispatchFeePct + load.factoringFeePct + (driver?.payModel === "PERCENT_OF_GROSS" ? driver.payPercentOfGross ?? 0 : 0)) /
    100;
  const costsIndependentOfGross = totalCost - dispatchFee - factoringFee - (driver?.payModel === "PERCENT_OF_GROSS" ? driverPay : 0);
  const breakEvenRate = pctOfGross < 1 ? costsIndependentOfGross / (1 - pctOfGross) : Infinity;

  const breakdown: { key: CostKey; amount: number }[] = (
    [
      { key: "fuel", amount: fuelCost },
      { key: "reeferFuel", amount: reeferFuelCost },
      { key: "driverPay", amount: driverPay },
      { key: "maintenance", amount: maintenanceCost },
      { key: "fixedShare", amount: fixedCostShare },
      { key: "tolls", amount: load.tolls },
      { key: "portFees", amount: load.portFees },
      { key: "lumperFees", amount: load.lumperFees },
      { key: "detentionLayover", amount: load.detentionLayover },
      { key: "escortPermits", amount: load.escortPermits },
      { key: "otherCosts", amount: load.otherCosts },
      { key: "dispatchFee", amount: dispatchFee },
      { key: "factoringFee", amount: factoringFee },
    ] as const
  )
    .filter((item) => item.amount > 0)
    .map((item) => ({ key: item.key, amount: round2(item.amount) }));

  return {
    totalMiles,
    fuelGallons: round2(fuelGallons),
    fuelCost: round2(fuelCost),
    reeferFuelCost: round2(reeferFuelCost),
    driverPay: round2(driverPay),
    maintenanceCost: round2(maintenanceCost),
    fixedCostShare: round2(fixedCostShare),
    dispatchFee: round2(dispatchFee),
    factoringFee: round2(factoringFee),
    loadSpecificCosts: round2(loadSpecificCosts),
    totalCost: round2(totalCost),
    netProfit: round2(netProfit),
    marginPct: round2(marginPct),
    grossRpm: loaded > 0 ? round4(gross / loaded) : 0,
    realRpm: totalMiles > 0 ? round4(gross / totalMiles) : 0,
    cpm: totalMiles > 0 ? round4(totalCost / totalMiles) : 0,
    profitPerMile: totalMiles > 0 ? round4(netProfit / totalMiles) : 0,
    breakEvenRate: Number.isFinite(breakEvenRate) ? round2(breakEvenRate) : 0,
    viability: classify(marginPct, netProfit, company),
    breakdown,
  };
}

/** Soma dos custos fixos mensais de um caminhão (campos opcionais valem 0). */
export function truckFixedMonthly(t: {
  truckPaymentMonthly: number;
  primaryInsuranceMonthly: number;
  cargoInsuranceMonthly: number;
  eldMonthly: number;
  irpMonthly: number;
  ucrMonthly: number;
  hvut2290Monthly: number;
  otherFixedMonthly: number;
}): number {
  return (
    t.truckPaymentMonthly +
    t.primaryInsuranceMonthly +
    t.cargoInsuranceMonthly +
    t.eldMonthly +
    t.irpMonthly +
    t.ucrMonthly +
    t.hvut2290Monthly +
    t.otherFixedMonthly
  );
}
