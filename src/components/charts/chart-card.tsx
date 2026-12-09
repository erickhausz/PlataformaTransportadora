"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Card de gráfico com alternância para tabela: garante leitura sem depender de cor
 * (daltonismo, leitores de tela) e dá os números exatos.
 */
export function ChartCard({
  title,
  description,
  chart,
  table,
  className,
}: {
  title: string;
  description?: string;
  chart: React.ReactNode;
  table: React.ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const t = useTranslations("dashboard");
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        <CardAction>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setView(view === "chart" ? "table" : "chart")}
            aria-label={view === "chart" ? t("tableView") : t("chartView")}
            title={view === "chart" ? t("tableView") : t("chartView")}
          >
            {view === "chart" ? <Table2 /> : <BarChart3 />}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>{view === "chart" ? chart : <div className="max-h-80 overflow-auto">{table}</div>}</CardContent>
    </Card>
  );
}
