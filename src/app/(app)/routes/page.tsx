import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, Calculator, Route as RouteIcon } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { formatDate, formatNumber, formatPct, formatRate, formatUsd, num } from "@/lib/format";
import { deleteRoute } from "@/server/actions/routes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { RouteStatusBadge, ViabilityBadge } from "@/components/shared/badges";
import { RouteStatusSelect } from "@/components/routes/route-status-select";
import { DeleteButton } from "@/components/forms/delete-button";
import { LoadPipeline } from "@/components/routes/load-pipeline";

export const metadata = { title: "Loads" };

export default async function RoutesPage() {
  const user = await requirePermission("routes:read");
  const [t, tp, tc, locale, routes] = await Promise.all([
    getTranslations("routes"),
    getTranslations("pipeline"),
    getTranslations("common"),
    getLocale(),
    db.route.findMany({
      where: { companyId: user.companyId },
      include: {
        truck: { select: { unitNumber: true } },
        driver: { select: { firstName: true, lastName: true } },
        documents: { select: { kind: true } },
        podSignature: { select: { id: true } },
        invoice: { select: { id: true } },
      },
      orderBy: [{ pickupDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 300,
    }),
  ]);
  const canWrite = can(user.role, "routes:write");
  const newButton = canWrite && (
    <Button asChild size="lg">
      <Link href="/analyzer">
        <Calculator /> {t("newLoad")}
      </Link>
    </Button>
  );

  const rows = routes.map((r) => ({
    id: r.id,
    status: r.status,
    lane: { from: `${r.originCity}, ${r.originState.trim()}`, to: `${r.destCity}, ${r.destState.trim()}` },
    loadNumber: r.loadNumber,
    truck: r.truck.unitNumber,
    driver: r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : "—",
    date: formatDate(r.pickupDate, locale),
    miles: num(r.loadedMiles) + num(r.deadheadMiles),
    gross: num(r.grossRate),
    profit: num(r.netProfit),
    margin: num(r.marginPct),
    rpm: num(r.realRpm),
    viability: r.viability,
    pipeline: {
      RATE_CON: r.documents.some((d) => d.kind === "RATE_CON"),
      BOL: r.documents.some((d) => d.kind === "BOL"),
      POD: !!r.podSignature || r.documents.some((d) => d.kind === "POD"),
      INVOICE: !!r.invoice,
      PAID: r.status === "PAID",
    },
  }));

  return (
    <>
      <PageHeader title={t("title")} description={`${t("subtitle")} ${t("statusHint")}`} actions={newButton} />
      {rows.length === 0 ? (
        <EmptyState icon={RouteIcon} message={t("empty")} action={newButton} />
      ) : (
        <>
          {/* Celular: cartões */}
          <div className="grid gap-3 md:hidden">
            {rows.map((r) => (
              <Card key={r.id}>
                <CardContent className="grid gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/routes/${r.id}`} className="flex flex-wrap items-center gap-1 font-medium hover:underline">
                        {r.lane.from} <ArrowRight className="size-3.5 text-muted-foreground" /> {r.lane.to}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {r.date} · {r.truck} · {r.driver}
                      </p>
                    </div>
                    <ViabilityBadge level={r.viability} />
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("gross")}</dt>
                      <dd className="font-medium tabular-nums">{formatUsd(r.gross)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("profit")}</dt>
                      <dd className="font-medium tabular-nums">{formatUsd(r.profit)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("rpm")}</dt>
                      <dd className="font-medium tabular-nums">{formatRate(r.rpm)}</dd>
                    </div>
                  </dl>
                  <LoadPipeline state={r.pipeline} />
                  <div className="flex items-center justify-between gap-2">
                    {canWrite ? <RouteStatusSelect id={r.id} status={r.status} /> : <RouteStatusBadge status={r.status} />}
                    {canWrite && r.status === "DRAFT" && <DeleteButton action={deleteRoute.bind(null, r.id)} iconOnly />}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Desktop: tabela */}
          <Card className="hidden py-0 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("lane")}</TableHead>
                  <TableHead>{t("truck")}</TableHead>
                  <TableHead>{t("driver")}</TableHead>
                  <TableHead className="text-right">{t("miles")}</TableHead>
                  <TableHead className="text-right">{t("gross")}</TableHead>
                  <TableHead className="text-right">{t("rpm")}</TableHead>
                  <TableHead className="text-right">{t("profit")}</TableHead>
                  <TableHead className="text-right">{t("margin")}</TableHead>
                  <TableHead>{t("viability")}</TableHead>
                  <TableHead>{tp("title")}</TableHead>
                  <TableHead>{tc("status")}</TableHead>
                  {canWrite && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{r.date}</TableCell>
                    <TableCell>
                      <Link href={`/routes/${r.id}`} className="hover:underline">
                        <span className="whitespace-nowrap">{r.lane.from}</span>
                        <ArrowRight className="mx-1 inline size-3.5 text-muted-foreground" />
                        <span className="whitespace-nowrap">{r.lane.to}</span>
                      </Link>
                      {r.loadNumber && <span className="block text-xs text-muted-foreground">#{r.loadNumber}</span>}
                    </TableCell>
                    <TableCell>{r.truck}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.driver}</TableCell>
                    <TableCell className="text-right">{formatNumber(r.miles)}</TableCell>
                    <TableCell className="text-right">{formatUsd(r.gross)}</TableCell>
                    <TableCell className="text-right">{formatRate(r.rpm)}</TableCell>
                    <TableCell className="text-right font-medium">{formatUsd(r.profit)}</TableCell>
                    <TableCell className="text-right">{formatPct(r.margin)}</TableCell>
                    <TableCell>
                      <ViabilityBadge level={r.viability} />
                    </TableCell>
                    <TableCell>
                      <LoadPipeline state={r.pipeline} compact />
                    </TableCell>
                    <TableCell>{canWrite ? <RouteStatusSelect id={r.id} status={r.status} /> : <RouteStatusBadge status={r.status} />}</TableCell>
                    {canWrite && (
                      <TableCell>{r.status === "DRAFT" && <DeleteButton action={deleteRoute.bind(null, r.id)} iconOnly />}</TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
