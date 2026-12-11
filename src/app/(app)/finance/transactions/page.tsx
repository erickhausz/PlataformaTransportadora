import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleCheck, TriangleAlert } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { num, formatUsd } from "@/lib/format";
import { parseFinanceFilter } from "@/lib/finance/period";
import { transactionWhere } from "@/server/queries/finance";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { FinanceFilters } from "@/components/finance/finance-filters";
import { TransactionList } from "@/components/finance/transaction-list";
import type { Prisma } from "@/generated/prisma/client";

export const metadata = { title: "Transactions" };

const PAGE_SIZE = 50;
const TABS = ["all", "receivable", "payable", "settled"] as const;
type Tab = (typeof TABS)[number];
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function TransactionsPage({ searchParams }: PageProps<"/finance/transactions">) {
  const user = await requirePermission("finance:read");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filter = parseFinanceFilter(sp, "month");
  const tab: Tab = (TABS as readonly string[]).includes(get("tab") ?? "") ? (get("tab") as Tab) : "all";
  const q = get("q")?.trim() ?? "";
  const page = Math.max(1, Number(get("page")) || 1);
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");

  // Escopo por caminhão vale para todas as abas
  const truckScope: Prisma.TransactionWhereInput =
    filter.truck === "all" ? {} : filter.truck === "overhead" ? { truckId: null } : { truckId: filter.truck };
  const open: Prisma.TransactionWhereInput = { companyId: user.companyId, paidAt: null, status: { not: "VOID" }, ...truckScope };
  const paidInPeriod: Prisma.TransactionWhereInput = {
    companyId: user.companyId,
    paidAt: { gte: filter.from, lte: filter.to },
    status: { not: "VOID" },
    ...truckScope,
  };

  // Abas de "em aberto" ignoram o período: conta a receber/pagar não some porque o mês virou
  const tabWhere: Record<Tab, Prisma.TransactionWhereInput> = {
    all: transactionWhere(user.companyId, filter),
    receivable: { ...open, type: "INCOME" },
    payable: { ...open, type: "EXPENSE" },
    settled: paidInPeriod,
  };
  const search: Prisma.TransactionWhereInput = q
    ? {
        OR: [
          { description: { contains: q, mode: "insensitive" } },
          { vendor: { contains: q, mode: "insensitive" } },
          { reference: { contains: q, mode: "insensitive" } },
        ],
      }
    : {};
  const where: Prisma.TransactionWhereInput = { AND: [tabWhere[tab], search] };
  const orderBy: Prisma.TransactionOrderByWithRelationInput[] =
    tab === "receivable" || tab === "payable"
      ? [{ dueDate: { sort: "asc", nulls: "last" } }, { date: "asc" }]
      : tab === "settled"
        ? [{ paidAt: "desc" }, { createdAt: "desc" }]
        : [{ date: "desc" }, { createdAt: "desc" }];

  const [t, rows, count, openSums, overdueSums, paidSums, trucks, trailers, drivers, cards] = await Promise.all([
    getTranslations("transactions"),
    db.transaction.findMany({
      where,
      include: { truck: { select: { unitNumber: true } }, route: { select: { id: true, loadNumber: true } } },
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.transaction.count({ where }),
    db.transaction.groupBy({ by: ["type"], where: open, _sum: { amount: true }, _count: true }),
    db.transaction.groupBy({ by: ["type"], where: { ...open, dueDate: { lt: today } }, _sum: { amount: true }, _count: true }),
    db.transaction.groupBy({ by: ["type"], where: paidInPeriod, _sum: { amount: true } }),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
    db.trailer.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
    db.driver.findMany({ where: { companyId: user.companyId }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } }),
    db.paymentCard.findMany({ where: { companyId: user.companyId, active: true }, orderBy: { name: "asc" } }),
  ]);

  const sumOf = (groups: { type: string; _sum: { amount: unknown } }[], type: string) =>
    num(groups.find((g) => g.type === type)?._sum.amount as never);
  const countOf = (groups: { type: string; _count: number }[], type: string) => groups.find((g) => g.type === type)?._count ?? 0;

  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const hrefWith = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    return `?${params.toString()}`;
  };

  const tiles = [
    {
      key: "receivable" as const,
      label: t("toReceive"),
      icon: ArrowDownLeft,
      value: sumOf(openSums, "INCOME"),
      sub: t("openCount", { count: countOf(openSums, "INCOME") }),
      overdue: sumOf(overdueSums, "INCOME"),
      overdueCount: countOf(overdueSums, "INCOME"),
    },
    {
      key: "payable" as const,
      label: t("toPay"),
      icon: ArrowUpRight,
      value: sumOf(openSums, "EXPENSE"),
      sub: t("openCount", { count: countOf(openSums, "EXPENSE") }),
      overdue: sumOf(overdueSums, "EXPENSE"),
      overdueCount: countOf(overdueSums, "EXPENSE"),
    },
    {
      key: "settled" as const,
      label: t("settledInPeriod"),
      icon: CircleCheck,
      value: sumOf(paidSums, "INCOME") - sumOf(paidSums, "EXPENSE"),
      sub: `${t("received")} ${formatUsd(sumOf(paidSums, "INCOME"))} · ${t("paid")} ${formatUsd(sumOf(paidSums, "EXPENSE"))}`,
      overdue: 0,
      overdueCount: 0,
    },
  ];

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <FinanceFilters
        trucks={trucks}
        period={filter.period}
        from={filter.from}
        to={filter.to}
        truck={filter.truck}
        includeProjected={filter.includeProjected}
      />

      {/* Indicadores clicáveis: levam direto para a aba correspondente */}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <Link key={tile.key} href={hrefWith({ tab: tile.key, page: null })} className="group">
            <Card className={cn("h-full gap-1 py-3 transition-colors group-hover:border-primary/50", tab === tile.key && "ring-2 ring-primary")}>
              <CardContent className="grid gap-1 px-4">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <tile.icon className="size-3.5" /> {tile.label}
                </p>
                <p className="text-xl font-semibold tabular-nums">{formatUsd(tile.value)}</p>
                <p className="text-xs text-muted-foreground">{tile.sub}</p>
                {tile.overdueCount > 0 && (
                  <p className="flex items-center gap-1 text-xs font-medium text-status-critical">
                    <TriangleAlert className="size-3.5" />
                    {t("overdueSummary", { count: tile.overdueCount, amount: formatUsd(tile.overdue) })}
                  </p>
                )}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <TransactionList
        tab={tab}
        tabs={TABS.map((key) => ({ key, href: hrefWith({ tab: key === "all" ? null : key, page: null }) }))}
        query={q}
        canWrite={can(user.role, "finance:write")}
        today={iso(today)!}
        period={{ from: iso(filter.from)!, to: iso(filter.to)! }}
        options={{
          trucks: trucks.map((x) => ({ id: x.id, label: x.unitNumber })),
          trailers: trailers.map((x) => ({ id: x.id, label: x.unitNumber })),
          drivers: drivers.map((x) => ({ id: x.id, label: `${x.firstName} ${x.lastName}` })),
          cards: cards.map((c) => ({ id: c.id, label: `${c.name}${c.last4 ? ` ••${c.last4}` : ""}`, closingDay: c.closingDay, dueDay: c.dueDay })),
        }}
        rows={rows.map((r) => ({
          id: r.id,
          type: r.type,
          category: r.category,
          status: r.status,
          date: iso(r.date)!,
          paidAt: iso(r.paidAt),
          dueDate: iso(r.dueDate),
          amount: num(r.amount),
          description: r.description,
          vendor: r.vendor,
          reference: r.reference,
          channel: r.channel,
          truckId: r.truckId,
          trailerId: r.trailerId,
          driverId: r.driverId,
          cardId: r.cardId,
          gallons: r.gallons === null ? null : num(r.gallons),
          fuelState: r.fuelState?.trim() ?? null,
          pricePerGallon: r.pricePerGallon === null ? null : num(r.pricePerGallon),
          receiptPath: r.receiptPath,
          receiptName: r.receiptName,
          receiptMime: r.receiptMime,
          autoApproved: r.autoApproved,
          truckLabel: r.truck?.unitNumber ?? null,
          routeId: r.route?.id ?? null,
          loadNumber: r.route?.loadNumber ?? null,
        }))}
      />

      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <span>{t("count", { count })}</span>
        {pages > 1 && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon-sm" asChild disabled={page <= 1}>
              <Link href={hrefWith({ page: String(Math.max(1, page - 1)) })} aria-label="Previous">
                <ChevronLeft />
              </Link>
            </Button>
            <span className="tabular-nums">
              {page} / {pages}
            </span>
            <Button variant="outline" size="icon-sm" asChild disabled={page >= pages}>
              <Link href={hrefWith({ page: String(Math.min(pages, page + 1)) })} aria-label="Next">
                <ChevronRight />
              </Link>
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
