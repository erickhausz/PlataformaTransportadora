import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { formatDate, formatGallons, formatMiles, formatPct, formatRate, formatUsd, num } from "@/lib/format";
import { formatDriveTime, isGeoPoint } from "@/lib/geo/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { RouteStatusBadge, TxStatusBadge, ViabilityBadge } from "@/components/shared/badges";
import { RouteStatusSelect } from "@/components/routes/route-status-select";
import { SavedRouteMap } from "@/components/geo/saved-route-map";
import { CostBreakdownChart } from "@/components/charts/cost-breakdown-chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CostKey } from "@/lib/calc/route-viability";

import { RouteProof } from "@/components/routes/route-proof";
import { ProposalButtons } from "@/components/routes/proposal-buttons";
import { LoadDocuments } from "@/components/routes/load-documents";
import { LoadPipeline } from "@/components/routes/load-pipeline";
import { TrackingLinkButton } from "@/components/tracking/tracking-link-button";
import { dwellFor } from "@/lib/detention";
import { ACCESSORIALS } from "@/server/proposal/text";

export const metadata = { title: "Load" };

export default async function RouteDetailPage({ params }: PageProps<"/routes/[id]">) {
  const user = await requirePermission("routes:read");
  const { id } = await params;
  const route = await db.route.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      truck: { select: { unitNumber: true, make: true, model: true } },
      trailer: { select: { unitNumber: true } },
      driver: { select: { firstName: true, lastName: true } },
      transactions: { orderBy: [{ type: "desc" }, { amount: "desc" }] },
      events: { orderBy: { at: "asc" } },
      documents: { orderBy: { createdAt: "desc" } },
      podSignature: { select: { receiverName: true, signedAt: true, osdTypes: true, documentId: true } },
      invoice: { select: { id: true, number: true, total: true, issuedAt: true, dueDate: true } },
      customer: { select: { paymentTermsDays: true } },
    },
  });
  if (!route) notFound();

  const [t, ta, tg, tc, te, tx, locale] = await Promise.all([
    getTranslations("routes"),
    getTranslations("analyzer"),
    getTranslations("geo"),
    getTranslations("common"),
    getTranslations("enums"),
    getTranslations("transactions"),
    getLocale(),
  ]);
  const units = { h: tg("hoursShort"), min: tg("minutesShort") };
  const point = (coords: unknown, label: string | null, fallback: string) =>
    isGeoPoint(coords) ? { lat: coords.lat, lon: coords.lon, label: label ?? fallback } : null;

  const stops = (Array.isArray(route.stops) ? route.stops : []).flatMap((st) =>
    isGeoPoint(st) ? [{ lat: st.lat, lon: st.lon, label: String((st as { label?: unknown }).label ?? "") }] : [],
  );
  const from = `${route.originCity}, ${route.originState.trim()}`;
  const to = `${route.destCity}, ${route.destState.trim()}`;
  const gross = num(route.grossRate);
  const totalCost = num(route.totalCost);
  const canSeeFinance = can(user.role, "finance:read");
  // Sugestão de detention na fatura: horas cobráveis (após 2 h livres) registradas pelo app × tarifa da proposta
  const billableMinutes = (["PICKUP", "DELIVERY"] as const).reduce((sum, st) => sum + (dwellFor(route.events, st)?.billableMinutes ?? 0), 0);
  const detentionSuggestion = Math.round((billableMinutes / 60) * ACCESSORIALS.detentionPerHour * 100) / 100;

  const costs: { key: CostKey; amount: number }[] = (
    [
      ["fuel", route.fuelCost],
      ["reeferFuel", route.reeferFuelCost],
      ["driverPay", route.driverPay],
      ["maintenance", route.maintenanceCost],
      ["fixedShare", route.fixedCostShare],
      ["tolls", route.tolls],
      ["portFees", route.portFees],
      ["lumperFees", route.lumperFees],
      ["detentionLayover", route.detentionLayover],
      ["escortPermits", route.escortPermits],
      ["otherCosts", route.otherCosts],
      ["dispatchFee", route.dispatchFee],
      ["factoringFee", route.factoringFee],
    ] as const
  )
    .map(([key, v]) => ({ key, amount: num(v) }))
    .filter((c) => c.amount > 0);

  const metrics = [
    { label: ta("grossRpm"), value: `${formatRate(route.grossRpm)}${tc("perMile")}` },
    { label: ta("realRpm"), value: `${formatRate(route.realRpm)}${tc("perMile")}` },
    { label: ta("cpm"), value: `${formatRate(route.cpm)}${tc("perMile")}` },
    { label: ta("totalCost"), value: formatUsd(totalCost) },
    { label: ta("loadedMiles"), value: formatMiles(route.loadedMiles) },
    { label: ta("deadheadMiles"), value: formatMiles(route.deadheadMiles) },
    {
      label: tg("driveTime"),
      value:
        route.estimatedDriveHours !== null
          ? formatDriveTime(num(route.estimatedDriveHours) + num(route.deadheadDriveHours), units)
          : "—",
    },
    { label: ta("fuelGallons"), value: formatGallons(route.fuelGallons) },
  ];

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
        <Link href="/routes">
          <ArrowLeft /> {t("title")}
        </Link>
      </Button>
      <PageHeader
        title={`${from} → ${to}`}
        description={[
          formatDate(route.pickupDate, locale),
          route.loadNumber && `#${route.loadNumber}`,
          stops.length > 0 && tg("viaStops", { count: stops.length }),
          route.brokerName,
          route.commodity,
          route.weightLbs && `${route.weightLbs.toLocaleString("en-US")} lbs`,
          `${t("truck")} ${route.truck.unitNumber}`,
          route.trailer?.unitNumber,
          route.driver && `${route.driver.firstName} ${route.driver.lastName}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TrackingLinkButton routeId={route.id} canWrite={can(user.role, "routes:write")} />
            <ProposalButtons routeId={route.id} />
            {can(user.role, "routes:write") ? <RouteStatusSelect id={route.id} status={route.status} /> : <RouteStatusBadge status={route.status} />}
          </div>
        }
      />

      <Card className="mb-4 px-4 py-4 sm:px-8">
        <LoadPipeline
          state={{
            RATE_CON: route.documents.some((d) => d.kind === "RATE_CON"),
            BOL: route.documents.some((d) => d.kind === "BOL"),
            POD: !!route.podSignature || route.documents.some((d) => d.kind === "POD"),
            INVOICE: !!route.invoice,
            PAID: route.status === "PAID",
          }}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="grid gap-4">
          <SavedRouteMap
            current={point(route.currentCoords, route.currentLocation, tg("current"))}
            pickup={point(route.originCoords, route.originLabel, from)}
            delivery={point(route.destinationCoords, route.destinationLabel, to)}
            stops={stops}
          />

          {canSeeFinance && route.transactions.length > 0 && (
            <Card className="pb-0">
              <CardHeader>
                <CardTitle className="text-base">{t("entries")}</CardTitle>
              </CardHeader>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tx("category")}</TableHead>
                    <TableHead>{tc("status")}</TableHead>
                    <TableHead className="text-right">{tx("amount")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {route.transactions.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>{te(`category.${entry.category}`)}</TableCell>
                      <TableCell>
                        <TxStatusBadge status={entry.status} />
                      </TableCell>
                      <TableCell className={cn("text-right font-medium", entry.type === "EXPENSE" && "text-muted-foreground")}>
                        {formatUsd(entry.type === "INCOME" ? num(entry.amount) : -num(entry.amount))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>

        <div className="grid gap-4">
          <Card>
            <CardContent className="grid gap-4">
              <div className="flex items-center justify-between gap-2">
                <ViabilityBadge level={route.viability} />
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {route.originState.trim()} <ArrowRight className="size-3" /> {route.destState.trim()}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">{t("gross")}</p>
                  <p className="text-lg font-semibold tabular-nums">{formatUsd(gross)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{ta("netProfit")}</p>
                  <p className={cn("text-lg font-semibold tabular-nums", num(route.netProfit) < 0 && "text-status-critical")}>
                    {formatUsd(route.netProfit)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{ta("margin")}</p>
                  <p className={cn("text-lg font-semibold tabular-nums", num(route.marginPct) < 0 && "text-status-critical")}>
                    {formatPct(route.marginPct)}
                  </p>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-4">
                {metrics.map((m) => (
                  <div key={m.label}>
                    <dt className="text-xs text-muted-foreground">{m.label}</dt>
                    <dd className="font-semibold tabular-nums">{m.value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{ta("breakdown")}</CardTitle>
            </CardHeader>
            <CardContent>
              <CostBreakdownChart data={costs.map((c) => ({ label: ta(`costs.${c.key}`), amount: c.amount }))} total={totalCost} />
            </CardContent>
          </Card>
          <LoadDocuments
            routeId={route.id}
            documents={route.documents.map((d) => ({
              id: d.id,
              kind: d.kind,
              name: d.name,
              mime: d.mime,
              createdAt: d.createdAt.toISOString(),
              locked: d.kind === "INVOICE" || d.id === route.podSignature?.documentId,
            }))}
            podSigned={
              route.podSignature
                ? { receiverName: route.podSignature.receiverName, signedAt: route.podSignature.signedAt.toISOString(), osd: route.podSignature.osdTypes.length > 0 }
                : null
            }
            invoice={
              route.invoice
                ? { id: route.invoice.id, number: route.invoice.number, total: num(route.invoice.total), issuedAt: route.invoice.issuedAt.toISOString(), dueDate: route.invoice.dueDate.toISOString() }
                : null
            }
            canWrite={can(user.role, "routes:write")}
            canBill={can(user.role, "finance:write")}
            canSeeFinance={canSeeFinance}
            delivered={["DELIVERED", "INVOICED", "PAID"].includes(route.status)}
            suggestion={{ detention: detentionSuggestion, lumper: num(route.lumperFees), termsDays: route.customer?.paymentTermsDays ?? 30 }}
          />
          <RouteProof events={route.events.map((e) => ({ type: e.type, at: e.at.toISOString(), lat: e.lat, lon: e.lon }))} documents={[]} />
        </div>
      </div>
    </>
  );
}
