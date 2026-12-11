"use client";

import { useTranslations } from "next-intl";
import { FileDown } from "lucide-react";
import { formatUsd } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { intlLocale } from "@/i18n/config";

type Row = { id: string; number: string; driver: string; periodStart: string; periodEnd: string; paidAt: string; earnings: number; reimbursements: number; deductions: number; netPay: number };

/** Acertos já fechados, com o demonstrativo em PDF (EN/PT). */
export function SettlementHistory({ rows, locale }: { rows: Row[]; locale: string }) {
  const t = useTranslations("settlements");
  const day = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(iso));
  return (
    <Card className="pb-0">
      <CardHeader>
        <CardTitle className="text-base">{t("history")}</CardTitle>
      </CardHeader>
      {rows.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-muted-foreground">{t("historyEmpty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("number")}</TableHead>
              <TableHead>{t("driver")}</TableHead>
              <TableHead>{t("period")}</TableHead>
              <TableHead className="text-right">{t("earnings")}</TableHead>
              <TableHead className="text-right">{t("reimbursements")}</TableHead>
              <TableHead className="text-right">{t("deductions")}</TableHead>
              <TableHead className="text-right">{t("netPay")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.number}</TableCell>
                <TableCell>{r.driver}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {day(r.periodStart)} – {day(r.periodEnd)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatUsd(r.earnings)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatUsd(r.reimbursements)}</TableCell>
                <TableCell className="text-right tabular-nums">-{formatUsd(r.deductions)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatUsd(r.netPay)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button size="sm" variant="ghost" asChild>
                    <a href={`/api/settlements/${r.id}/pdf?lang=en`} target="_blank" rel="noopener noreferrer">
                      <FileDown /> EN
                    </a>
                  </Button>
                  <Button size="sm" variant="ghost" asChild>
                    <a href={`/api/settlements/${r.id}/pdf?lang=pt`} target="_blank" rel="noopener noreferrer">
                      PT
                    </a>
                  </Button>
                  <Button size="sm" variant="ghost" asChild>
                    <a href={`/api/settlements/${r.id}/pdf?lang=es`} target="_blank" rel="noopener noreferrer">
                      ES
                    </a>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
