"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlarmClock, FileText, MapPin, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { dwellFor, formatDuration } from "@/lib/detention";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReceiptViewer } from "@/components/finance/receipt-viewer";
import { intlLocale } from "@/i18n/config";

type Ev = { type: string; at: string; lat: number | null; lon: number | null };
type Doc = { id: string; kind: string; name: string; mime: string; createdAt: string };

/** Na página da carga: BOL/POD enviados pelo motorista e horários de chegada/saída (detention). */
export function RouteProof({ events, documents }: { events: Ev[]; documents: Doc[] }) {
  const t = useTranslations("routeProof");
  const tEv = useTranslations("driverApp.route.events");
  const locale = useLocale();
  const [viewing, setViewing] = useState<Doc | null>(null);
  if (events.length === 0 && documents.length === 0) return null;
  const fmt = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const dwells = (["PICKUP", "DELIVERY"] as const).map((s) => dwellFor(events, s)).filter((d) => !!d);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Smartphone className="size-4" /> {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {dwells.map((d) => (
          <div key={d!.stop} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", d!.eligible && "border-status-critical/50 bg-status-critical/10")}>
            <AlarmClock className={cn("size-4", d!.eligible ? "text-status-critical" : "text-muted-foreground")} />
            <span className="flex-1">
              {t(d!.stop === "PICKUP" ? "waitPickup" : "waitDelivery")}: <strong>{formatDuration(d!.minutes)}</strong>
              {d!.open && ` · ${t("ongoing")}`}
            </span>
            {d!.eligible && <Badge variant="destructive">{t("detentionEligible", { time: formatDuration(d!.billableMinutes) })}</Badge>}
          </div>
        ))}
        {events.length > 0 && (
          <ol className="grid gap-1 text-sm">
            {events.map((e) => (
              <li key={e.type} className="flex items-center gap-2">
                <span className="w-44 shrink-0 text-muted-foreground">{tEv(e.type as never)}</span>
                <span className="tabular-nums">{fmt(e.at)}</span>
                {e.lat !== null && e.lon !== null && (
                  <a href={`https://www.google.com/maps?q=${e.lat},${e.lon}`} target="_blank" rel="noopener noreferrer" className="text-primary" aria-label="GPS">
                    <MapPin className="size-3.5" />
                  </a>
                )}
              </li>
            ))}
          </ol>
        )}
        {documents.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {documents.map((d) => (
              <Button key={d.id} size="sm" variant="outline" onClick={() => setViewing(d)}>
                <FileText /> {d.kind} · {fmt(d.createdAt)}
              </Button>
            ))}
          </div>
        )}
      </CardContent>
      {viewing && <ReceiptViewer receipt={{ mime: viewing.mime, name: viewing.name, doc: { type: "route", id: viewing.id } }} title={viewing.kind} onClose={() => setViewing(null)} />}
    </Card>
  );
}
