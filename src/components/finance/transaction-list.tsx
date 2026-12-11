"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, CircleCheck, FileDown, MoreHorizontal, Paperclip, Pencil, Plus, Search, Trash2, Undo2, X } from "lucide-react";
import { formatDateShort, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteTransactions, unsettleTransaction } from "@/server/actions/transactions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TransactionForm, type TxDTO, type TxOptions } from "./transaction-form";
import { SettleDialog, type SettleTarget } from "./settle-dialog";
import { ReceiptViewer } from "./receipt-viewer";
import { ReceiptExportDialog } from "./receipt-export-dialog";

export type TxRow = TxDTO & { truckLabel: string | null; routeId: string | null; loadNumber: string | null; autoApproved?: boolean };
type TabKey = "all" | "receivable" | "payable" | "settled";

const DAY = 86_400_000;

/** Situação de caixa do lançamento: baixado, em aberto, vencido ou anulado. */
function paymentState(r: TxRow, today: string) {
  if (r.status === "VOID") return { kind: "void" as const };
  if (r.paidAt) return { kind: "settled" as const, date: r.paidAt };
  if (r.dueDate && r.dueDate < today) {
    return { kind: "overdue" as const, date: r.dueDate, days: Math.round((Date.parse(today) - Date.parse(r.dueDate)) / DAY) };
  }
  return { kind: "open" as const, date: r.dueDate };
}

export function TransactionList({
  rows,
  options,
  canWrite,
  tab,
  tabs,
  query,
  today,
  period,
}: {
  rows: TxRow[];
  options: TxOptions;
  canWrite: boolean;
  tab: TabKey;
  tabs: { key: TabKey; href: string }[];
  query: string;
  today: string;
  period: { from: string; to: string };
}) {
  const t = useTranslations("transactions");
  const te = useTranslations("enums");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<TxDTO | "new" | null>(null);
  const [settling, setSettling] = useState<SettleTarget | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(query);
  const [viewing, setViewing] = useState<TxRow | null>(null);
  const [exporting, setExporting] = useState(false);

  // Busca com debounce na URL (o servidor filtra e pagina)
  useEffect(() => {
    if (search === query) return;
    const timer = setTimeout(() => {
      const sp = new URLSearchParams(searchParams.toString());
      if (search.trim()) sp.set("q", search.trim());
      else sp.delete("q");
      sp.delete("page");
      router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    }, 350);
    return () => clearTimeout(timer);
  }, [search, query, pathname, router, searchParams]);

  const visibleIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  // Seleção só considera linhas da página atual (trocar de aba/página não leva seleção "fantasma")
  const selectedRows = rows.filter((r) => selected.has(r.id) && visibleIds.has(r.id));
  const settleable = selectedRows.filter((r) => !r.paidAt && r.status !== "VOID");
  const signed = (r: TxRow) => (r.type === "INCOME" ? r.amount : -r.amount);
  const selectedTotal = selectedRows.reduce((s, r) => s + signed(r), 0);
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        setSelected(new Set());
        router.refresh();
      } else toast.error(tAll((res.error ?? "common.error") as never));
    });

  const openSettle = (list: TxRow[]) => {
    if (list.length === 0) return;
    const one = list.length === 1 ? list[0] : null;
    setSettling({
      ids: list.map((r) => r.id),
      total: list.reduce((s, r) => s + signed(r), 0),
      single: one ? { amount: one.amount, description: one.description, type: one.type, channel: one.channel } : undefined,
    });
  };

  const stateBadge = (r: TxRow) => {
    const s = paymentState(r, today);
    const income = r.type === "INCOME";
    if (s.kind === "void") return <Badge variant="outline" className="line-through">{te("txStatus.VOID")}</Badge>;
    if (s.kind === "settled")
      return (
        <Badge variant="outline" className="gap-1 border-status-good/40 bg-status-good/10 text-status-good-ink">
          <CircleCheck className="size-3" />
          {income ? t("receivedOnDate", { date: formatDateShort(s.date, locale) }) : t("paidOnDate", { date: formatDateShort(s.date, locale) })}
        </Badge>
      );
    if (s.kind === "overdue")
      return (
        <Badge variant="outline" className="border-status-critical/40 bg-status-critical/10 text-status-critical">
          {t("overdueDays", { days: s.days })}
        </Badge>
      );
    return (
      <span className="flex flex-wrap items-center gap-1">
        <Badge variant="outline" className="border-status-warning/60 bg-status-warning/15 text-foreground">
          {s.date ? t("dueOn", { date: formatDateShort(s.date, locale) }) : income ? t("toReceive") : t("toPay")}
        </Badge>
        {r.status === "PROJECTED" && <Badge variant="secondary">{te("txStatus.PROJECTED")}</Badge>}
      </span>
    );
  };

  const rowActions = (r: TxRow) =>
    canWrite ? (
      <div className="flex items-center justify-end gap-1">
        {!r.paidAt && r.status !== "VOID" && (
          <Button size="sm" variant="outline" onClick={() => openSettle([r])}>
            <CircleCheck /> {t("settle")}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={tc("actions")}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(r)}>
              <Pencil /> {tc("edit")}
            </DropdownMenuItem>
            {r.paidAt && (
              <DropdownMenuItem onSelect={() => run(() => unsettleTransaction(r.id), t("unsettled"))}>
                <Undo2 /> {t("unsettle")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => run(() => deleteTransactions([r.id]), tc("deleted"))}>
              <Trash2 /> {tc("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    ) : null;

  const description = (r: TxRow) => (
    <div className="min-w-0">
      <p className="flex min-w-0 items-center gap-1.5 font-medium" title={r.description}>
        {r.receiptPath && (
          <button
            type="button"
            onClick={() => setViewing(r)}
            className="shrink-0 rounded p-0.5 text-primary hover:bg-primary/10"
            aria-label={t("viewReceipt")}
            title={t("viewReceipt")}
          >
            <Paperclip className="size-3.5" />
          </button>
        )}
        <span className="truncate">{r.description}</span>
        {r.autoApproved && (
          <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400" title={t("autoApprovedHint")}>
            {t("autoApproved")}
          </span>
        )}
      </p>
      <p className="truncate text-xs text-muted-foreground">
        <span className="xl:hidden">{te(`category.${r.category}`)} · {r.truckLabel ?? t("overhead")}{r.vendor || r.reference ? " · " : ""}</span>
        {[r.vendor, r.reference && `#${r.reference}`].filter(Boolean).join(" · ")}
        {r.routeId && (
          <>
            {r.vendor || r.reference ? " · " : ""}
            <Link href={`/routes/${r.routeId}`} className="text-primary hover:underline">
              {t("viewLoad")}
            </Link>
          </>
        )}
      </p>
    </div>
  );

  const amount = (r: TxRow) => (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-semibold tabular-nums",
        r.type === "INCOME" ? "text-status-good-ink" : "text-foreground",
        r.status === "VOID" && "line-through opacity-60",
      )}
    >
      {r.type === "INCOME" ? <ArrowDownLeft className="size-3.5" /> : <ArrowUpRight className="size-3.5 text-muted-foreground" />}
      {formatUsd(signed(r))}
    </span>
  );

  const dateFor = (r: TxRow) => (tab === "receivable" || tab === "payable" ? (r.dueDate ?? r.date) : tab === "settled" ? (r.paidAt ?? r.date) : r.date);
  const dateHeader = tab === "receivable" || tab === "payable" ? t("dueDate") : tab === "settled" ? t("settledOn") : t("date");

  return (
    <>
      {/* Barra de ferramentas: abas, busca e novo lançamento */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <nav className="inline-flex w-full rounded-lg bg-muted p-1 sm:w-auto" aria-label={t("title")}>
          {tabs.map((tb) => (
            <Link
              key={tb.key}
              href={tb.href}
              scroll={false}
              aria-current={tab === tb.key ? "page" : undefined}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap transition-colors sm:flex-none",
                tab === tb.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`tabs.${tb.key}`)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setExporting(true)} title={t("exportIfta")}>
            <FileDown /> <span className="hidden lg:inline">{t("exportIfta")}</span>
          </Button>
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("searchPlaceholder")} className="pl-8" aria-label={t("searchPlaceholder")} />
          </div>
          {canWrite && (
            <Button onClick={() => setEditing("new")}>
              <Plus /> <span className="hidden sm:inline">{t("new")}</span>
            </Button>
          )}
        </div>
      </div>
      {(tab === "receivable" || tab === "payable") && <p className="mb-3 text-xs text-muted-foreground">{t("openTabHint")}</p>}

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          {/* Celular: cartões */}
          <div className="grid gap-2 md:hidden">
            {rows.map((r) => (
              <Card key={r.id} className={cn("py-3", selected.has(r.id) && "ring-2 ring-primary")}>
                <CardContent className="grid gap-2 px-4">
                  <div className="flex items-start gap-3">
                    {canWrite && <Checkbox checked={selected.has(r.id)} onCheckedChange={(v) => toggle(r.id, v === true)} aria-label={r.description} className="mt-1" />}
                    <div className="min-w-0 flex-1">
                      {description(r)}
                      <p className="mt-0.5 text-xs text-muted-foreground">{formatDateShort(dateFor(r), locale)}</p>
                    </div>
                    {amount(r)}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {stateBadge(r)}
                    {rowActions(r)}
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
                  {canWrite && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allChecked}
                        onCheckedChange={(v) => setSelected(v === true ? new Set(rows.map((r) => r.id)) : new Set())}
                        aria-label={t("selectAll")}
                      />
                    </TableHead>
                  )}
                  <TableHead>{dateHeader}</TableHead>
                  <TableHead>{t("description")}</TableHead>
                  <TableHead className="hidden xl:table-cell">{t("category")}</TableHead>
                  <TableHead className="hidden xl:table-cell">{t("truck")}</TableHead>
                  <TableHead>{t("situation")}</TableHead>
                  <TableHead className="text-right">{t("amount")}</TableHead>
                  {canWrite && <TableHead className="w-36" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
                    {canWrite && (
                      <TableCell>
                        <Checkbox checked={selected.has(r.id)} onCheckedChange={(v) => toggle(r.id, v === true)} aria-label={r.description} />
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap">{formatDateShort(dateFor(r), locale)}</TableCell>
                    <TableCell className="max-w-64 lg:max-w-80">
                      {description(r)}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">{te(`category.${r.category}`)}</TableCell>
                    <TableCell className="hidden xl:table-cell">{r.truckLabel ?? <span className="text-muted-foreground">{t("overhead")}</span>}</TableCell>
                    <TableCell>
                      {stateBadge(r)}
                    </TableCell>
                    <TableCell className="text-right">
                      {amount(r)}
                    </TableCell>
                    {canWrite && (
                      <TableCell>
                        {rowActions(r)}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}

      {/* Barra de ações em lote */}
      {canWrite && selectedRows.length > 0 && (
        <div className="no-print fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border bg-background/95 px-4 py-3 shadow-lg backdrop-blur lg:left-64">
          <span className="text-sm">
            <strong>{t("selectedCount", { count: selectedRows.length })}</strong>
            <span className="ml-2 text-muted-foreground tabular-nums">{formatUsd(selectedTotal)}</span>
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={pending || settleable.length === 0} onClick={() => openSettle(settleable)}>
              <CircleCheck /> {t("settleSelected", { count: settleable.length })}
            </Button>
            <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteTransactions(selectedRows.map((r) => r.id)), tc("deleted"))}>
              <Trash2 /> {tc("delete")}
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={() => setSelected(new Set())} aria-label={tc("close")}>
              <X />
            </Button>
          </div>
        </div>
      )}

      {viewing?.receiptPath && (
        <ReceiptViewer
          receipt={{ id: viewing.id, mime: viewing.receiptMime, name: viewing.receiptName }}
          title={viewing.description}
          onClose={() => setViewing(null)}
        />
      )}
      {exporting && <ReceiptExportDialog from={period.from} to={period.to} onClose={() => setExporting(false)} />}

      {settling && <SettleDialog key={settling.ids.join(",")} target={settling} onClose={() => setSettling(null)} />}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? t("new") : t("edit")}</DialogTitle>
          </DialogHeader>
          {editing !== null && (
            <TransactionForm
              key={editing === "new" ? "new" : editing.id}
              tx={editing === "new" ? undefined : editing}
              options={options}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
