"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, CalendarPlus, CheckCircle2, FileCheck2, Repeat, CircleCheck, CircleX, Info, Loader2, Plus, RotateCcw, Save, TriangleAlert, X } from "lucide-react";
import { computeViability, estimateDays, estimateDaysFromHours, type CompanyParams, type Viability } from "@/lib/calc/route-viability";
import { formatDate, formatGallons, formatMiles, formatPct, formatRate, formatUsd } from "@/lib/format";
import { formatDriveTime, type LocationValue, type RouteLeg } from "@/lib/geo/types";
import { cn } from "@/lib/utils";
import { saveRoute } from "@/server/actions/routes";
import type { LaneDTO } from "@/server/queries/customers";
import type { DieselRegionPrice } from "@/server/eia-diesel";
import { DieselSyncButton } from "@/components/shared/diesel-sync-button";
import { SaveLaneDialog } from "@/components/customers/save-lane-dialog";
import type { DriverDTO, TrailerDTO, TruckDTO } from "@/server/queries/fleet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { CostBreakdownChart } from "@/components/charts/cost-breakdown-chart";
import { LocationAutocomplete } from "@/components/geo/LocationAutocomplete";
import { RouteMapCard } from "@/components/geo/route-map-card";
import { useRouteLegs } from "@/components/geo/use-route-legs";
import { RateConImport, type RateConApplied } from "./rate-con-import";
import { BLOCKING_DRIVER_FIELDS, DRIVER_EXPIRY_FIELDS, complianceLevel, daysUntil } from "@/lib/compliance";

type Company = CompanyParams & {
  avgMilesPerDay: number;
  defaultDispatchPct: number;
  defaultFactoringPct: number;
};

interface Props {
  trucks: TruckDTO[];
  trailers: TrailerDTO[];
  drivers: DriverDTO[];
  company: Company;
  dieselPrices: DieselRegionPrice[];
  canSave: boolean;
  customers: { id: string; name: string; factoringPct: number }[];
  lanes: LaneDTO[];
  initialLaneId?: string | null;
  initialDate?: string | null;
  /** Caminhão vindo do quadro de despacho ("Cotar / Atribuir carga"). */
  initialTruckId?: string | null;
}

const LOAD_COSTS = ["tolls", "portFees", "lumperFees", "detentionLayover", "escortPermits", "otherCosts"] as const;
type LoadCostKey = (typeof LOAD_COSTS)[number];

const NONE = "none";
const n = (v: string) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? x : 0;
};

/**
 * Milhas editadas à mão valem só para o cálculo de rota em que foram digitadas:
 * se o usuário troca a coleta/entrega, a nova distância calculada volta a valer.
 */
type MilesOverride = { value: string; legKey: string | null };
const legKey = (l: RouteLeg | null) => (l ? `${l.miles}|${l.hours}|${l.provider}` : null);
function resolveMiles(leg: RouteLeg | null, ov: MilesOverride | null) {
  const key = legKey(leg);
  const manual = !!ov && ov.legKey === key;
  const value = manual ? ov!.value : leg ? String(leg.miles) : (ov?.value ?? "");
  return { value, manual, key };
}

const VERDICT: Record<Viability, { icon: typeof CircleCheck; className: string; iconClass: string }> = {
  GREEN: {
    icon: CircleCheck,
    className: "border-status-good/50 bg-status-good/10",
    iconClass: "text-status-good",
  },
  YELLOW: {
    icon: TriangleAlert,
    className: "border-status-warning/60 bg-status-warning/15",
    iconClass: "text-status-warning",
  },
  RED: {
    icon: CircleX,
    className: "border-status-critical/50 bg-status-critical/10",
    iconClass: "text-status-critical",
  },
};

/** Título de card numerado: o formulário vira passos (equipamento → trajeto → valores → custos). */
function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <CardTitle className="flex items-center gap-2.5 text-base">
      <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">{n}</span>
      {children}
    </CardTitle>
  );
}

/** Semáforo de decisão: rótulo curto e direto, como se fala no despacho. */
const DECISION: Record<Viability, { key: "go" | "caution" | "noGo"; banner: string; text: string }> = {
  GREEN: { key: "go", banner: "bg-emerald-600 dark:bg-emerald-500", text: "text-white" },
  YELLOW: { key: "caution", banner: "bg-amber-500", text: "text-amber-950" },
  RED: { key: "noGo", banner: "bg-rose-600 dark:bg-rose-500", text: "text-white" },
};

const point = (label: string, city: string, state: string, c: { lat: number; lon: number } | null): LocationValue | null =>
  c ? { label, city, state, lat: c.lat, lon: c.lon } : null;

export function RouteAnalyzer({ trucks, trailers, drivers, company, dieselPrices, canSave, customers, lanes, initialLaneId, initialDate, initialTruckId }: Props) {
  const t = useTranslations("analyzer");
  const tc = useTranslations("common");
  const tv = useTranslations("enums.viability");
  const tAll = useTranslations();
  const tg = useTranslations("geo");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const driverForTruck = (truckId: string) => drivers.find((d) => d.defaultTruckId === truckId)?.id ?? NONE;
  // Rota fixa vinda do planejador (?lane=): pré-preenche trajeto, frete, custos e equipamento
  const initLane = lanes.find((l) => l.id === initialLaneId) ?? null;
  const initTruck =
    initialTruckId && trucks.some((x) => x.id === initialTruckId)
      ? initialTruckId
      : initLane?.defaultTruckId && trucks.some((x) => x.id === initLane.defaultTruckId)
        ? initLane.defaultTruckId
        : trucks[0].id;
  const [truckId, setTruckId] = useState(initTruck);
  const [trailerId, setTrailerId] = useState<string>(initLane?.defaultTrailerId ?? NONE);
  const [driverId, setDriverId] = useState<string>(() => initLane?.defaultDriverId ?? driverForTruck(initTruck));
  const [customerId, setCustomerId] = useState<string>(initLane?.customerId ?? NONE);
  const [laneId, setLaneId] = useState<string>(initLane?.id ?? NONE);
  const [laneDialog, setLaneDialog] = useState(false);

  // Pontos da viagem escolhidos no autocomplete (texto formatado + coordenadas)
  const [current, setCurrent] = useState<LocationValue | null>(null);
  const [pickup, setPickup] = useState<LocationValue | null>(() =>
    initLane ? point(initLane.originLabel, initLane.originCity, initLane.originState, initLane.originCoords) : null,
  );
  const [delivery, setDelivery] = useState<LocationValue | null>(() =>
    initLane ? point(initLane.destinationLabel, initLane.destCity, initLane.destState, initLane.destinationCoords) : null,
  );
  // Paradas intermediárias (coleta → paradas → entrega); id estável para a lista
  const [stops, setStops] = useState<{ id: number; value: LocationValue | null }[]>(() => (initLane?.stops ?? []).map((st, i) => ({ id: i + 1, value: st })));
  const selectedStops = stops.flatMap((s) => (s.value ? [s.value] : []));
  // Volta vazia: depois da entrega o caminhão retorna sem carga ao ponto de partida
  // (posição atual, se informada; senão a coleta). Essas milhas entram como vazias.
  const [returnEmpty, setReturnEmpty] = useState(false);
  const returnTo = returnEmpty ? (current ?? pickup) : null;
  const legs = useRouteLegs(current, pickup, delivery, selectedStops, returnTo);
  const moveStop = (index: number, delta: number) =>
    setStops((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
  const [loadedOv, setLoadedOv] = useState<MilesOverride | null>(null);
  const [deadheadOv, setDeadheadOv] = useState<MilesOverride | null>(null);
  const loadedField = resolveMiles(legs.loaded, loadedOv);
  const deadheadField = resolveMiles(legs.deadhead, deadheadOv);

  const [lane, setLane] = useState({
    loadNumber: "",
    brokerName: "",
    pickupDate: initialDate || new Date().toISOString().slice(0, 10),
  });
  const [miles, setMiles] = useState({
    gross: initLane ? String(initLane.grossRate) : "",
    diesel: dieselPrices[0] ? String(dieselPrices[0].price) : "",
  });
  // Região do diesel: a média nacional por padrão; trocar a região preenche o preço dela
  const [dieselList, setDieselList] = useState(dieselPrices);
  const [dieselRegion, setDieselRegion] = useState(dieselPrices[0]?.region ?? "");
  const dieselRef = dieselList.find((d) => d.region === dieselRegion) ?? null;
  const pickDieselRegion = (region: string, list = dieselList) => {
    setDieselRegion(region);
    const p = list.find((d) => d.region === region);
    if (p) setMiles((m) => ({ ...m, diesel: String(p.price) }));
  };
  // Dias e horas de reefer são estimados automaticamente até o usuário editá-los
  const [daysOverride, setDaysOverride] = useState<string | null>(null);
  const [reeferOverride, setReeferOverride] = useState<string | null>(null);
  const laneCosts = (l: LaneDTO | null) => ({
    tolls: l?.tolls ? String(l.tolls) : "",
    portFees: l?.portFees ? String(l.portFees) : "",
    lumperFees: l?.lumperFees ? String(l.lumperFees) : "",
    detentionLayover: "",
    escortPermits: "",
    otherCosts: l?.otherCosts ? String(l.otherCosts) : "",
  });
  const costsEnabled = (c: Record<LoadCostKey, string>) => Object.fromEntries(LOAD_COSTS.map((k) => [k, c[k] !== ""])) as Record<LoadCostKey, boolean>;
  const [costs, setCosts] = useState<Record<LoadCostKey, string>>(() => laneCosts(initLane));
  const [enabled, setEnabled] = useState<Record<LoadCostKey, boolean>>(() => costsEnabled(laneCosts(initLane)));
  // Rate Con importado: arquivo anexado ao salvar + dados que não existem na calculadora
  const [rateCon, setRateCon] = useState<RateConApplied | null>(null);
  const [rcExtra, setRcExtra] = useState({ pickupAppointment: "", deliveryAppointment: "", weightLbs: "", commodity: "" });

  /** Aplica o Rate Con revisado: cliente cadastrado com o mesmo nome vira o cliente da carga. */
  const applyRateCon = (rc: RateConApplied) => {
    setRateCon(rc);
    setRcExtra({ pickupAppointment: rc.pickupAppointment, deliveryAppointment: rc.deliveryAppointment, weightLbs: rc.weightLbs, commodity: rc.commodity });
    if (rc.pickup) setPickup(rc.pickup);
    if (rc.delivery) setDelivery(rc.delivery);
    setLaneId(NONE);
    setLoadedOv(null);
    const match = customers.find((c) => c.name.trim().toLowerCase() === rc.brokerName.trim().toLowerCase());
    setCustomerId(match?.id ?? NONE);
    if (match?.factoringPct) setFees((x) => ({ ...x, factoring: String(match.factoringPct) }));
    setLane((l) => ({ ...l, loadNumber: rc.loadNumber, brokerName: match ? l.brokerName : rc.brokerName, pickupDate: rc.pickupDate || l.pickupDate }));
    if (rc.grossRate) setMiles((m) => ({ ...m, gross: rc.grossRate }));
  };

  const [fees, setFees] = useState({
    dispatch: company.defaultDispatchPct ? String(company.defaultDispatchPct) : "",
    factoring: company.defaultFactoringPct ? String(company.defaultFactoringPct) : "",
  });

  /** Escolher uma rota fixa copia trajeto, frete, custos, cliente e equipamento padrão. */
  const applyLane = (id: string) => {
    setLaneId(id);
    const l = lanes.find((x) => x.id === id);
    if (!l) return;
    setCustomerId(l.customerId);
    setPickup(point(l.originLabel, l.originCity, l.originState, l.originCoords));
    setDelivery(point(l.destinationLabel, l.destCity, l.destState, l.destinationCoords));
    setStops(l.stops.map((st, i) => ({ id: Date.now() + i, value: st })));
    setLoadedOv(null);
    setDeadheadOv(null);
    setMiles((m) => ({ ...m, gross: String(l.grossRate) }));
    const c = laneCosts(l);
    setCosts(c);
    setEnabled(costsEnabled(c));
    if (l.defaultTruckId && trucks.some((x) => x.id === l.defaultTruckId)) setTruckId(l.defaultTruckId);
    if (l.defaultTrailerId) setTrailerId(l.defaultTrailerId);
    if (l.defaultDriverId) setDriverId(l.defaultDriverId);
  };
  const customerLanes = customerId === NONE ? lanes : lanes.filter((l) => l.customerId === customerId);

  const truck = trucks.find((x) => x.id === truckId) ?? trucks[0];
  const trailer = trailers.find((x) => x.id === trailerId) ?? null;
  const driver = drivers.find((x) => x.id === driverId) ?? null;
  const isReefer = !!trailer?.reeferGallonsPerHour;
  // Documentos do motorista escolhido: CDL/exame médico vencido impede a escala (49 CFR 391)
  const driverAlerts = driver
    ? DRIVER_EXPIRY_FIELDS.flatMap((field) => {
        const date = driver[field];
        const level = complianceLevel(date);
        if (level !== "CRITICAL" && level !== "WARNING") return [];
        const days = daysUntil(date!);
        return [{ field, days, blocking: BLOCKING_DRIVER_FIELDS.has(field) && days < 0 }];
      })
    : [];

  const loadedMiles = n(loadedField.value);
  const returnMiles = returnEmpty ? (legs.returnEmpty?.miles ?? 0) : 0;
  // Milhas vazias = deslocamento até a coleta + volta vazia (custeadas como deadhead)
  const deadheadMiles = n(deadheadField.value) + returnMiles;
  // Com rota calculada, os dias saem do tempo de direção (HOS: 11 h/dia); sem ela, da média de milhas/dia
  const driveHours = (legs.loaded?.hours ?? 0) + (legs.deadhead?.hours ?? 0) + (returnEmpty ? (legs.returnEmpty?.hours ?? 0) : 0);
  const daysFromRoute = !!legs.loaded && !loadedField.manual;
  const autoDays = daysFromRoute ? estimateDaysFromHours(driveHours) : estimateDays(loadedMiles + deadheadMiles, company.avgMilesPerDay);
  const estimatedDays = daysOverride !== null ? n(daysOverride) || autoDays : autoDays;
  const autoReefer = Math.round((loadedMiles / Math.max(company.avgMilesPerDay, 1)) * 24);
  const reeferHours = isReefer ? (reeferOverride !== null ? n(reeferOverride) : autoReefer) : 0;

  const loadCost = (k: LoadCostKey) => (enabled[k] ? n(costs[k]) : 0);

  const result = useMemo(
    () =>
      computeViability(
        {
          loadedMiles,
          deadheadMiles,
          grossRate: n(miles.gross),
          dieselPrice: n(miles.diesel),
          estimatedDays,
          reeferHours,
          tolls: loadCost("tolls"),
          portFees: loadCost("portFees"),
          lumperFees: loadCost("lumperFees"),
          detentionLayover: loadCost("detentionLayover"),
          escortPermits: loadCost("escortPermits"),
          otherCosts: loadCost("otherCosts"),
          dispatchFeePct: n(fees.dispatch),
          factoringFeePct: n(fees.factoring),
        },
        truck,
        trailer,
        driver,
        company,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadedMiles, deadheadMiles, miles, estimatedDays, reeferHours, enabled, costs, fees, truck, trailer, driver, company],
  );

  const ready = loadedMiles > 0 && n(miles.gross) > 0 && n(miles.diesel) > 0;
  // Orçamento: dá para saber o custo antes de ter o valor do frete
  const canQuote = loadedMiles > 0 && n(miles.diesel) > 0 && Number.isFinite(result.breakEvenRate);
  // Fatia do frete que vira custo proporcional (dispatch, factoring e motorista por % do bruto)
  const pctOfGross = (n(fees.dispatch) + n(fees.factoring) + (driver?.payModel === "PERCENT_OF_GROSS" ? (driver.payPercentOfGross ?? 0) : 0)) / 100;
  /** Frete que entrega a margem pedida: custos fixos da viagem ÷ (1 − % do bruto − margem). */
  const rateForMargin = (marginPct: number) => {
    const base = result.breakEvenRate * (1 - pctOfGross);
    const denom = 1 - pctOfGross - marginPct / 100;
    return denom > 0 ? Math.ceil(base / denom / 5) * 5 : null;
  };
  const quotes = canQuote
    ? [
        { key: "breakEven" as const, rate: Math.ceil(result.breakEvenRate), tone: "text-rose-600 dark:text-rose-400" },
        { key: "minimum" as const, rate: rateForMargin(company.yellowMarginPct), margin: company.yellowMarginPct, tone: "text-amber-600 dark:text-amber-400" },
        { key: "target" as const, rate: rateForMargin(company.greenMarginPct), margin: company.greenMarginPct, tone: "text-emerald-600 dark:text-emerald-400" },
      ]
    : [];
  const canSubmit = ready && !!pickup && !!delivery;

  const submit = (book: boolean, mode?: "PLANNED") => {
    if (!canSubmit) {
      toast.error(t("invalid"));
      return;
    }
    startTransition(async () => {
      const res = await saveRoute(
        {
          truckId,
          trailerId: trailer?.id ?? null,
          driverId: driver?.id ?? null,
          originCity: pickup!.city,
          originState: pickup!.state,
          destCity: delivery!.city,
          destState: delivery!.state,
          currentLocation: current?.label ?? null,
          currentCoords: current ? { lat: current.lat, lon: current.lon } : null,
          originLabel: pickup!.label,
          originCoords: { lat: pickup!.lat, lon: pickup!.lon },
          destinationLabel: delivery!.label,
          destinationCoords: { lat: delivery!.lat, lon: delivery!.lon },
          stops: selectedStops.map((st) => ({
            label: st.label,
            city: st.city,
            state: st.state,
            lat: st.lat,
            lon: st.lon,
          })),
          estimatedDriveHours: legs.loaded?.hours ?? null,
          deadheadDriveHours: legs.deadhead || (returnEmpty && legs.returnEmpty) ? (legs.deadhead?.hours ?? 0) + (returnEmpty ? (legs.returnEmpty?.hours ?? 0) : 0) : null,
          routingProvider: legs.loaded?.provider ?? null,
          loadNumber: lane.loadNumber || null,
          brokerName: customerId === NONE ? lane.brokerName || null : null,
          customerId: customerId === NONE ? null : customerId,
          laneTemplateId: laneId === NONE ? null : laneId,
          pickupDate: lane.pickupDate || null,
          loadedMiles,
          deadheadMiles,
          grossRate: n(miles.gross),
          dieselPrice: n(miles.diesel),
          estimatedDays,
          reeferHours,
          tolls: loadCost("tolls"),
          portFees: loadCost("portFees"),
          lumperFees: loadCost("lumperFees"),
          detentionLayover: loadCost("detentionLayover"),
          escortPermits: loadCost("escortPermits"),
          otherCosts: loadCost("otherCosts"),
          dispatchFeePct: n(fees.dispatch),
          factoringFeePct: n(fees.factoring),
          notes: null,
          pickupAppointment: rcExtra.pickupAppointment || null,
          deliveryAppointment: rcExtra.deliveryAppointment || null,
          weightLbs: rcExtra.weightLbs ? Math.round(n(rcExtra.weightLbs)) : null,
          commodity: rcExtra.commodity || null,
        },
        book,
        mode,
        rateCon?.file ?? null,
      );
      if (res.ok) {
        toast.success(book ? t("approved") : mode ? t("plannedSaved") : t("draftSaved"));
        // Rascunho abre a carga: de lá sai a proposta em PDF para o cliente
        router.push(mode ? `/planner?week=${lane.pickupDate}` : book ? "/routes" : `/routes/${res.data?.id ?? ""}`);
      } else {
        toast.error(tAll(res.error as never));
      }
    });
  };

  const verdict = VERDICT[result.viability];
  const decision = DECISION[result.viability];
  const breakdown = result.breakdown.map((b) => ({
    label: t(`costs.${b.key}`),
    amount: b.amount,
  }));

  const metrics = [
    {
      label: t("grossRpm"),
      hint: t("grossRpmHint"),
      value: `${formatRate(result.grossRpm)}${tc("perMile")}`,
    },
    {
      label: t("realRpm"),
      hint: t("realRpmHint"),
      value: `${formatRate(result.realRpm)}${tc("perMile")}`,
    },
    {
      label: t("cpm"),
      hint: t("cpmHint"),
      value: `${formatRate(result.cpm)}${tc("perMile")}`,
    },
    {
      label: t("profitPerMile"),
      value: `${formatRate(result.profitPerMile)}${tc("perMile")}`,
    },
    { label: t("totalCost"), value: formatUsd(result.totalCost) },
    { label: t("breakEven"), value: formatUsd(result.breakEvenRate) },
    { label: t("totalMiles"), value: formatMiles(result.totalMiles) },
    { label: t("fuelGallons"), value: formatGallons(result.fuelGallons) },
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:items-start">
      {/* ─── Inputs ─── */}
      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <StepTitle n={1}>{t("equipment")}</StepTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <Field name="truck" label={t("truck")}>
              <Select
                value={truckId}
                onValueChange={(v) => {
                  setTruckId(v);
                  const def = driverForTruck(v);
                  if (def !== NONE) setDriverId(def);
                }}
              >
                <SelectTrigger id="truck" className="w-full">
                  <SelectValue placeholder={t("selectTruck")} />
                </SelectTrigger>
                <SelectContent>
                  {trucks.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.unitNumber} · {[x.make, x.model].filter(Boolean).join(" ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field name="trailer" label={t("trailer")}>
              <Select value={trailerId} onValueChange={setTrailerId}>
                <SelectTrigger id="trailer" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("noTrailer")}</SelectItem>
                  {trailers.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.unitNumber}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field name="driver" label={t("driver")}>
              <Select value={driverId} onValueChange={setDriverId}>
                <SelectTrigger id="driver" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("noDriver")}</SelectItem>
                  {drivers.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {driverAlerts.length > 0 && (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm sm:col-span-3",
                  driverAlerts.some((a) => a.blocking) ? "border-rose-500/40 bg-rose-500/10" : "border-amber-500/40 bg-amber-500/10",
                )}
              >
                <TriangleAlert className={cn("mt-0.5 size-4 shrink-0", driverAlerts.some((a) => a.blocking) ? "text-rose-600" : "text-amber-600")} />
                <span>
                  <strong>{driverAlerts.some((a) => a.blocking) ? tAll("compliance.driverBlocked") : tAll("compliance.driverWarning")}</strong>{" "}
                  {driverAlerts
                    .map((a) => `${tAll(`compliance.fields.${a.field}` as never)} (${a.days < 0 ? tAll("compliance.expiredAgo", { days: -a.days }) : tAll("compliance.inDays", { days: a.days })})`)
                    .join(" · ")}
                </span>
              </div>
            )}
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground sm:col-span-3">
              <Info className="mt-px size-3.5 shrink-0" />
              {t("pulledFrom", {
                mpg: truck.mpg,
                fixed: formatUsd(truck.fixedMonthly + (trailer?.monthlyPayment ?? 0)),
                maint: formatRate(truck.maintenanceReservePerMile),
                unit: truck.unitNumber,
              })}
            </p>
          </CardContent>
        </Card>

        {/* overflow-visible: a lista do autocomplete precisa ultrapassar a borda do card */}
        <Card className="overflow-visible">
          <CardHeader className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid gap-1.5">
              <StepTitle n={2}>{t("lane")}</StepTitle>
              <CardDescription>{tg("laneHint")}</CardDescription>
            </div>
            {canSave && <RateConImport onApply={applyRateCon} />}
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            {lanes.length > 0 && (
              <Field name="laneTemplate" label={t("fixedLane")} hint={t("fixedLaneHint")} className="sm:col-span-3">
                <Select value={laneId} onValueChange={(v) => (v === NONE ? setLaneId(NONE) : applyLane(v))}>
                  <SelectTrigger id="laneTemplate" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("noFixedLane")}</SelectItem>
                    {customerLanes.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.customerName} · {l.name ? `${l.name} · ` : ""}
                        {l.originCity}, {l.originState} → {l.destCity}, {l.destState}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field name="currentLocation" label={tg("current")} hint={tg("currentHint")}>
              <LocationAutocomplete id="currentLocation" value={current} onChange={setCurrent} markerClassName="text-slate-500" />
            </Field>
            <Field name="pickupLocation" label={tg("pickup")}>
              <LocationAutocomplete id="pickupLocation" value={pickup} onChange={setPickup} markerClassName="text-blue-600" />
            </Field>
            <Field name="deliveryLocation" label={tg("delivery")}>
              <LocationAutocomplete id="deliveryLocation" value={delivery} onChange={setDelivery} markerClassName="text-green-600" />
            </Field>
            <div className="grid gap-2 sm:col-span-3">
              {stops.map((st, i) => (
                <div key={st.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                  <span className="flex size-6 items-center justify-center rounded-full bg-violet-600 text-xs font-semibold text-white">{i + 1}</span>
                  <LocationAutocomplete
                    id={`stop-${st.id}`}
                    value={st.value}
                    placeholder={tg("stopN", { n: i + 1 })}
                    markerClassName="text-violet-600"
                    onChange={(v) => setStops((list) => list.map((x) => (x.id === st.id ? { ...x, value: v } : x)))}
                  />
                  <div className="flex">
                    <Button type="button" variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => moveStop(i, -1)} aria-label={tg("moveUp")}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" disabled={i === stops.length - 1} onClick={() => moveStop(i, 1)} aria-label={tg("moveDown")}>
                      <ArrowDown />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => setStops((list) => list.filter((x) => x.id !== st.id))} aria-label={tg("removeStop")}>
                      <X />
                    </Button>
                  </div>
                </div>
              ))}
              {stops.length < 8 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setStops((list) => [...list, { id: Date.now(), value: null }])}>
                    <Plus /> {tg("addStop")}
                  </Button>
                  <span className="text-xs text-muted-foreground">{tg("stopsHint")}</span>
                </div>
              )}
            </div>
            {rateCon && (
              <div className="grid gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:col-span-3 sm:grid-cols-4">
                <p className="flex items-center gap-2 text-sm font-medium sm:col-span-4">
                  <FileCheck2 className="size-4 text-primary" /> {tAll("rateCon.attached", { name: rateCon.file.name })}
                  <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => setRateCon(null)}>
                    <X /> {tAll("rateCon.detach")}
                  </Button>
                </p>
                <Field name="pickupAppointment" label={tAll("rateCon.pickupAppointment")}>
                  <Input id="pickupAppointment" value={rcExtra.pickupAppointment} onChange={(e) => setRcExtra({ ...rcExtra, pickupAppointment: e.target.value })} />
                </Field>
                <Field name="deliveryAppointment" label={tAll("rateCon.deliveryAppointment")}>
                  <Input id="deliveryAppointment" value={rcExtra.deliveryAppointment} onChange={(e) => setRcExtra({ ...rcExtra, deliveryAppointment: e.target.value })} />
                </Field>
                <Field name="weightLbs" label={tAll("rateCon.weight")}>
                  <NumberInput id="weightLbs" suffix="lbs" step="1" value={rcExtra.weightLbs} onChange={(e) => setRcExtra({ ...rcExtra, weightLbs: e.target.value })} />
                </Field>
                <Field name="commodity" label={tAll("rateCon.commodity")}>
                  <Input id="commodity" value={rcExtra.commodity} onChange={(e) => setRcExtra({ ...rcExtra, commodity: e.target.value })} />
                </Field>
              </div>
            )}
            {/* Linha de dados da carga: 4 colunas quando aparece o campo de broker avulso */}
            <div className={cn("grid gap-4 sm:col-span-3", customerId === NONE ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
              <Field name="pickupDate" label={t("pickupDate")}>
                <Input id="pickupDate" type="date" value={lane.pickupDate} onChange={(e) => setLane({ ...lane, pickupDate: e.target.value })} />
              </Field>
              <Field name="loadNumber" label={t("loadNumber")}>
                <Input id="loadNumber" value={lane.loadNumber} onChange={(e) => setLane({ ...lane, loadNumber: e.target.value })} />
              </Field>
              <Field name="customer" label={t("customer")}>
                <Select
                  value={customerId}
                  onValueChange={(v) => {
                    setCustomerId(v);
                    if (laneId !== NONE && lanes.find((l) => l.id === laneId)?.customerId !== v) setLaneId(NONE);
                    const f = customers.find((c) => c.id === v)?.factoringPct;
                    if (f) setFees((x) => ({ ...x, factoring: String(f) }));
                  }}
                >
                  <SelectTrigger id="customer" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("noCustomer")}</SelectItem>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {customerId === NONE && (
                <Field name="brokerName" label={t("broker")}>
                  <Input id="brokerName" value={lane.brokerName} onChange={(e) => setLane({ ...lane, brokerName: e.target.value })} placeholder="TQL, C.H. Robinson…" />
                </Field>
              )}
            </div>
          </CardContent>
        </Card>


        <Card>
          <CardHeader>
            <StepTitle n={3}>{t("milesAndRate")}</StepTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MilesField
              id="loaded"
              label={t("loadedMiles")}
              leg={legs.loaded}
              loading={legs.loading && !!pickup && !!delivery}
              field={loadedField}
              placeholder="370"
              onChange={(value) => setLoadedOv({ value, legKey: loadedField.key })}
              onReset={() => setLoadedOv(null)}
            />
            <MilesField
              id="deadhead"
              label={t("deadheadMiles")}
              leg={legs.deadhead}
              loading={legs.loading && !!current && !!pickup}
              field={deadheadField}
              placeholder="25"
              onChange={(value) => setDeadheadOv({ value, legKey: deadheadField.key })}
              onReset={() => setDeadheadOv(null)}
            />
            <div className="grid content-start gap-1.5">
              <div className="flex h-5 items-center gap-2">
                <Switch id="returnEmpty" checked={returnEmpty} onCheckedChange={setReturnEmpty} disabled={!pickup || !delivery} />
                <Label htmlFor="returnEmpty">{t("returnEmpty")}</Label>
              </div>
              <div className="flex h-9 items-center rounded-lg border border-dashed px-3 text-sm tabular-nums">
                {!returnEmpty ? (
                  <span className="text-muted-foreground">{t("returnEmptyOff")}</span>
                ) : legs.returnEmpty ? (
                  <span>
                    + {formatMiles(legs.returnEmpty.miles)} ·{" "}
                    {formatDriveTime(legs.returnEmpty.hours, { h: tg("hoursShort"), min: tg("minutesShort") })}
                  </span>
                ) : (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {t("returnEmptyHint", { to: (current ?? pickup)?.city ?? "—" })}
              </p>
            </div>
            <Field name="gross" label={t("grossRate")}>
              <NumberInput id="gross" prefix="$" value={miles.gross} onChange={(e) => setMiles({ ...miles, gross: e.target.value })} placeholder="1450" />
            </Field>
            <div className="grid gap-1.5 sm:col-span-2 xl:col-span-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end">
                <Field name="dieselRegion" label={t("dieselRegion")}>
                  <Select value={dieselRegion} onValueChange={(v) => pickDieselRegion(v)} disabled={dieselList.length === 0}>
                    <SelectTrigger id="dieselRegion" className="w-full">
                      <SelectValue placeholder={t("dieselNone")} />
                    </SelectTrigger>
                    <SelectContent>
                      {dieselList.map((d) => (
                        <SelectItem key={d.region} value={d.region}>
                          {d.region} · ${d.price.toFixed(3)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field name="diesel" label={t("dieselPrice")}>
                  <NumberInput id="diesel" prefix="$" suffix={tc("perGallon")} value={miles.diesel} onChange={(e) => setMiles({ ...miles, diesel: e.target.value })} />
                </Field>
                <DieselSyncButton
                  variant="outline"
                  size="default"
                  onSynced={(list) => {
                    setDieselList(list);
                    pickDieselRegion(list.some((d) => d.region === dieselRegion) ? dieselRegion : (list[0]?.region ?? ""), list);
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {dieselRef
                  ? t("dieselHint", { price: formatRate(dieselRef.price), date: formatDate(dieselRef.date, locale) }) +
                    (dieselRef.source ? ` · ${dieselRef.source}` : "") +
                    (dieselRef && n(miles.diesel) !== dieselRef.price ? ` · ${t("dieselEdited")}` : "")
                  : t("dieselNone")}
              </p>
            </div>
            <Field
              name="days"
              label={t("estimatedDays")}
              hint={
                daysFromRoute
                  ? tg("daysFromDriveTime", {
                      time: formatDriveTime(driveHours, {
                        h: tg("hoursShort"),
                        min: tg("minutesShort"),
                      }),
                    })
                  : t("estimatedDaysHint", {
                      milesPerDay: company.avgMilesPerDay,
                    })
              }
            >
              <NumberInput id="days" step="0.5" value={daysOverride ?? String(autoDays)} onChange={(e) => setDaysOverride(e.target.value)} />
            </Field>
            {isReefer && (
              <Field name="reeferHours" label={t("reeferHours")}>
                <NumberInput id="reeferHours" step="1" suffix="hr" value={reeferOverride ?? String(autoReefer)} onChange={(e) => setReeferOverride(e.target.value)} />
              </Field>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <StepTitle n={4}>{t("loadCosts")}</StepTitle>
            <CardDescription>{t("loadCostsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {LOAD_COSTS.map((k) => (
              <div key={k} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 sm:grid-cols-[auto_1fr_180px]">
                <Switch id={`toggle-${k}`} checked={enabled[k]} onCheckedChange={(v) => setEnabled({ ...enabled, [k]: v })} aria-label={t(k)} />
                <Label htmlFor={`toggle-${k}`} className="font-normal">
                  {t(k)}
                </Label>
                {enabled[k] && (
                  <div className="col-span-2 sm:col-span-1">
                    <NumberInput aria-label={t(k)} prefix="$" autoFocus value={costs[k]} onChange={(e) => setCosts({ ...costs, [k]: e.target.value })} />
                  </div>
                )}
              </div>
            ))}
            <Separator className="my-1" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="dispatchFee" label={t("dispatchFeePct")}>
                <NumberInput id="dispatchFee" suffix="%" value={fees.dispatch} onChange={(e) => setFees({ ...fees, dispatch: e.target.value })} placeholder="0" />
              </Field>
              <Field name="factoringFee" label={t("factoringFeePct")}>
                <NumberInput id="factoringFee" suffix="%" value={fees.factoring} onChange={(e) => setFees({ ...fees, factoring: e.target.value })} placeholder="0" />
              </Field>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ─── Resultados ─── */}
      <div className="grid gap-4 lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:pr-1">
        {/* Quanto cobrar: custo da viagem e frete sugerido por margem (orçamento) */}
        {canQuote && (
          <Card size="sm" className="border-primary/30">
            <CardContent className="grid gap-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="kpi-label text-[10px]">{t("quote.tripCost")}</p>
                  <p className="text-2xl font-bold tracking-tight tabular-nums">{formatUsd(result.breakEvenRate * (1 - pctOfGross))}</p>
                </div>
                <div className="text-right">
                  <p className="kpi-label text-[10px]">{t("quote.costPerMile")}</p>
                  <p className="font-semibold tabular-nums">
                    {formatRate((result.breakEvenRate * (1 - pctOfGross)) / Math.max(result.totalMiles, 1))}
                    {tc("perMile")}
                  </p>
                </div>
              </div>
              <div className="grid gap-1.5">
                <p className="kpi-label text-[10px]">{t("quote.howMuch")}</p>
                {quotes.map((q) =>
                  q.rate === null ? null : (
                    <div key={q.key} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {t(`quote.${q.key}`)}
                          {"margin" in q && <span className="ml-1 text-xs text-muted-foreground">({formatPct(q.margin!)})</span>}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatRate(q.rate / Math.max(loadedMiles, 1))}
                          {tc("perMile")} {t("quote.loaded")}
                        </p>
                      </div>
                      <span className={cn("text-lg font-bold tabular-nums", q.tone)}>{formatUsd(q.rate)}</span>
                      <Button type="button" size="sm" variant="outline" onClick={() => setMiles((m) => ({ ...m, gross: String(q.rate) }))}>
                        {t("quote.use")}
                      </Button>
                    </div>
                  ),
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("quote.hint")}</p>
            </CardContent>
          </Card>
        )}

        {/* Semáforo de decisão: GO / ATENÇÃO / NO-GO em destaque */}
        <div className={cn("overflow-hidden rounded-xl border shadow-xs", !ready && "border-dashed")}>
          <div className={cn("flex items-center gap-3 px-5 py-4", ready ? `${decision.banner} ${decision.text}` : "bg-muted text-muted-foreground")}>
            {ready ? <verdict.icon className="size-9 shrink-0" aria-hidden /> : <Info className="size-9 shrink-0" aria-hidden />}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wider uppercase opacity-80">{t("results")}</p>
              <p className="text-xl leading-tight font-bold tracking-tight">{ready ? t(`decision.${decision.key}`) : t("decision.waiting")}</p>
              {ready && <p className="text-sm opacity-90">{tv(result.viability)}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 divide-x divide-y bg-card sm:grid-cols-4 sm:divide-y-0 lg:grid-cols-2 lg:divide-y xl:grid-cols-4 xl:divide-y-0">
            {[
              { label: t("netProfit"), value: formatUsd(result.netProfit), bad: result.netProfit < 0 },
              { label: t("realRpm"), value: `${formatRate(result.realRpm)}${tc("perMile")}`, hint: t("realRpmHint") },
              { label: t("cpm"), value: `${formatRate(result.cpm)}${tc("perMile")}`, hint: t("cpmHint") },
              { label: t("margin"), value: formatPct(result.marginPct), bad: result.marginPct < 0 },
            ].map((k) => (
              <div key={k.label} className="px-4 py-3" title={k.hint}>
                <p className="kpi-label text-[10px]">{k.label}</p>
                <p className={cn("mt-0.5 text-lg font-semibold tabular-nums", k.bad && "text-status-critical")}>{ready ? k.value : "—"}</p>
              </div>
            ))}
          </div>
        </div>

        <Card size="sm">
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
              {metrics
                .filter((m) => m.label !== t("realRpm") && m.label !== t("cpm"))
                .map((m) => (
                  <div key={m.label}>
                    <dt className="kpi-label text-[10px]" title={m.hint}>
                      {m.label}
                    </dt>
                    <dd className="font-semibold tabular-nums">{m.value}</dd>
                  </div>
                ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("breakdown")}</CardTitle>
          </CardHeader>
          <CardContent>
            {breakdown.length > 0 ? (
              <CostBreakdownChart data={breakdown} total={result.totalCost} />
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("breakdownEmpty")}</p>
            )}
          </CardContent>
        </Card>

        <RouteMapCard
          map={{
            current,
            pickup,
            delivery,
            stops: selectedStops,
            deadheadPath: legs.deadhead?.geometry ?? null,
            loadedPath: legs.loaded?.geometry ?? null,
          }}
          deadhead={legs.deadhead}
          loaded={legs.loaded}
          loading={legs.loading}
          error={legs.error}
          provider={legs.loaded?.provider ?? legs.deadhead?.provider ?? null}
        />

        {canSave && (
          <div className="grid gap-2">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="lg" disabled={pending || !ready} onClick={() => submit(false)}>
                <Save /> {t("saveDraft")}
              </Button>
              <Button size="lg" disabled={pending || !ready} onClick={() => submit(true)}>
                {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                {t("approve")}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" disabled={pending || !ready} onClick={() => submit(false, "PLANNED")}>
                <CalendarPlus /> {t("schedule")}
              </Button>
              <Button variant="secondary" disabled={!canSubmit} onClick={() => setLaneDialog(true)}>
                <Repeat /> {t("saveAsLane")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("approveHint")}</p>
          </div>
        )}
        {laneDialog && pickup && delivery && (
          <SaveLaneDialog
            customers={customers}
            defaultCustomerId={customerId === NONE ? null : customerId}
            defaultCustomerName={lane.brokerName}
            defaultWeekday={new Date(`${lane.pickupDate}T12:00:00Z`).getUTCDay()}
            onClose={() => setLaneDialog(false)}
            onSaved={(id, custId) => {
              setLaneId(id);
              setCustomerId(custId);
              router.refresh();
            }}
            route={{
              originLabel: pickup.label,
              originCity: pickup.city,
              originState: pickup.state,
              originCoords: { lat: pickup.lat, lon: pickup.lon },
              destinationLabel: delivery.label,
              destCity: delivery.city,
              destState: delivery.state,
              destinationCoords: { lat: delivery.lat, lon: delivery.lon },
              stops: selectedStops.map((st) => ({
                label: st.label,
                city: st.city,
                state: st.state,
                lat: st.lat,
                lon: st.lon,
              })),
              loadedMiles,
              deadheadMiles,
              estimatedDriveHours: legs.loaded?.hours ?? null,
              grossRate: n(miles.gross),
              tolls: loadCost("tolls"),
              portFees: loadCost("portFees"),
              lumperFees: loadCost("lumperFees"),
              otherCosts: loadCost("otherCosts"),
              defaultTruckId: truckId,
              defaultTrailerId: trailer?.id ?? null,
              defaultDriverId: driver?.id ?? null,
            }}
          />
        )}
      </div>

      {/* Barra fixa no celular: veredito sempre visível enquanto se preenche o formulário */}
      {ready && (
        <div
          className={cn(
            "no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t-2 bg-background/95 px-4 py-2.5 backdrop-blur lg:hidden",
            verdict.className,
          )}
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <verdict.icon className={cn("size-5", verdict.iconClass)} aria-hidden />
            {tv(result.viability)}
          </span>
          <span className="text-sm font-semibold tabular-nums">
            {formatUsd(result.netProfit)} · {formatPct(result.marginPct)}
          </span>
        </div>
      )}
    </div>
  );
}

/** Campo de milhas preenchido pela rota calculada, editável, com atalho para voltar ao valor calculado. */
function MilesField({
  id,
  label,
  leg,
  loading,
  field,
  placeholder,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  leg: RouteLeg | null;
  loading: boolean;
  field: { value: string; manual: boolean };
  placeholder: string;
  onChange: (value: string) => void;
  onReset: () => void;
}) {
  const tg = useTranslations("geo");
  const units = { h: tg("hoursShort"), min: tg("minutesShort") };
  const differs = field.manual && leg && Number(field.value) !== leg.miles;

  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id} className="flex items-center gap-1.5">
        {label}
        {loading && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label={tg("calculating")} />}
      </Label>
      <NumberInput id={id} suffix="mi" step="0.1" value={field.value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {leg ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>
            {differs ? tg("calculatedWas", { miles: formatMiles(leg.miles) }) : tg("calculatedAuto")} · {formatDriveTime(leg.hours, units)}
          </span>
          {differs && (
            <button type="button" onClick={onReset} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              <RotateCcw className="size-3" /> {tg("useCalculated")}
            </button>
          )}
        </p>
      ) : null}
    </div>
  );
}
