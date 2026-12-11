"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, Circle, Download, FileSignature, FileText, Loader2, Package, Paperclip, Receipt, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/lib/format";
import { deleteInvoice, deleteRouteDocument, generateInvoice } from "@/server/actions/billing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { ReceiptViewer } from "@/components/finance/receipt-viewer";
import { intlLocale } from "@/i18n/config";

type Kind = "RATE_CON" | "BOL" | "POD" | "INVOICE" | "OTHER";
type Doc = { id: string; kind: Kind; name: string; mime: string; createdAt: string; locked: boolean };
type InvoiceInfo = { id: string; number: string; total: number; issuedAt: string; dueDate: string };

interface Props {
  routeId: string;
  documents: Doc[];
  podSigned: { receiverName: string; signedAt: string; osd: boolean } | null;
  invoice: InvoiceInfo | null;
  canWrite: boolean;
  canBill: boolean;
  canSeeFinance: boolean;
  delivered: boolean;
  suggestion: { detention: number; lumper: number; termsDays: number };
}

const STATUS_KINDS = ["RATE_CON", "BOL", "POD", "INVOICE"] as const;
const UPLOAD_KINDS = ["RATE_CON", "BOL", "POD", "OTHER"] as const;

/**
 * Documentos da carga no escritório: status Rate Con | BOL | POD | Invoice, anexos, POD digital
 * (EN/PT) e o ciclo de faturamento — gerar a Freight Invoice e baixar o pacote único.
 */
export function LoadDocuments({ routeId, documents, podSigned, invoice, canWrite, canBill, canSeeFinance, delivered, suggestion }: Props) {
  const t = useTranslations("loadDocs");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<(typeof UPLOAD_KINDS)[number]>("BOL");
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<Doc | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [pending, start] = useTransition();

  const has = (k: Kind) => (k === "POD" && !!podSigned) || (k === "INVOICE" && !!invoice) || documents.some((d) => d.kind === k);
  const hasPod = has("POD");
  const fmt = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const fmtDay = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso));
  // Fatura e Rate Con têm valores: quem não vê o financeiro (despacho) não abre esses arquivos
  const visibleDocs = documents.filter((d) => canSeeFinance || (d.kind !== "INVOICE" && d.kind !== "RATE_CON"));

  const upload = async (file?: File) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind);
    const res = await fetch(`/api/routes/${routeId}/documents`, { method: "POST", body: fd }).catch(() => null);
    const body = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : { error: "upload_failed" };
    setUploading(false);
    if (res?.ok) {
      toast.success(t("uploaded"));
      router.refresh();
    } else toast.error(tAll(`rateCon.errors.${body.error ?? "upload_failed"}` as never));
  };

  const remove = (id: string) =>
    start(async () => {
      const res = await deleteRouteDocument(id);
      if (res.ok) router.refresh();
      else toast.error(tAll(res.error as never));
    });

  const cancelInvoice = () =>
    start(async () => {
      if (!invoice || !window.confirm(t("cancelInvoiceConfirm", { number: invoice.number }))) return;
      const res = await deleteInvoice(invoice.id);
      if (res.ok) {
        toast.success(t("invoiceCancelled"));
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  const downloadPackage = async (lang: "en" | "pt" | "es") => {
    if (!invoice) return;
    const id = toast.loading(t("packaging"));
    const res = await fetch(`/api/invoices/${invoice.id}/package?lang=${lang}`).catch(() => null);
    if (!res?.ok) {
      toast.error(t("packageFailed"), { id });
      return;
    }
    const blob = await res.blob();
    const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `${invoice.number}.pdf`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    const skipped = res.headers.get("X-Skipped-Files");
    if (skipped) toast.warning(t("packageSkipped", { files: decodeURIComponent(skipped) }), { id });
    else toast.success(t("packageReady"), { id });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileText className="size-4" /> {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid grid-cols-4 gap-2">
          {STATUS_KINDS.map((k) => (
            <div
              key={k}
              className={cn("flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-xs font-medium", has(k) ? "border-status-good/40 bg-status-good/10 text-status-good" : "text-muted-foreground")}
            >
              {has(k) ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
              {t(`kinds.${k}`)}
            </div>
          ))}
        </div>

        {podSigned && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <FileSignature className="size-4 text-primary" />
            <span className="min-w-0 flex-1">
              {t("podSignedBy", { name: podSigned.receiverName, date: fmt(podSigned.signedAt) })}
              {podSigned.osd && (
                <Badge variant="destructive" className="ml-2">
                  OS&D
                </Badge>
              )}
            </span>
            <Button size="sm" variant="outline" asChild>
              <a href={`/api/routes/${routeId}/pod?lang=en`} target="_blank" rel="noopener noreferrer">
                POD EN
              </a>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`/api/routes/${routeId}/pod?lang=pt`} target="_blank" rel="noopener noreferrer">
                POD PT
              </a>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`/api/routes/${routeId}/pod?lang=es`} target="_blank" rel="noopener noreferrer">
                POD ES
              </a>
            </Button>
          </div>
        )}

        {visibleDocs.length > 0 && (
          <ul className="grid gap-1.5">
            {visibleDocs.map((d) => (
              <li key={d.id} className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm">
                <Badge variant="outline">{t(`kinds.${d.kind}`)}</Badge>
                <button type="button" className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => setViewing(d)}>
                  {d.name}
                </button>
                <span className="text-xs text-muted-foreground tabular-nums">{fmt(d.createdAt)}</span>
                {canWrite && !d.locked && (
                  <Button size="icon-sm" variant="ghost" disabled={pending} onClick={() => remove(d.id)} aria-label={tAll("common.delete")}>
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger className="w-40" aria-label={t("kind")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UPLOAD_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`kinds.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <Loader2 className="animate-spin" /> : <Paperclip />} {t("attach")}
            </Button>
            <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          </div>
        )}

        {canSeeFinance && (
          <div className="grid gap-2 border-t pt-3">
            {invoice ? (
              <>
                <div className="flex items-center gap-2 text-sm">
                  <Receipt className="size-4 text-primary" />
                  <span className="flex-1">
                    <strong>{invoice.number}</strong> · {formatUsd(invoice.total)} · {t("dueOn", { date: fmtDay(invoice.dueDate) })}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button>
                        <Package /> {t("downloadPackage")}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-64">
                      <DropdownMenuLabel>{t("packageHint")}</DropdownMenuLabel>
                      <DropdownMenuItem onSelect={() => downloadPackage("en")}>🇺🇸 English</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => downloadPackage("pt")}>🇧🇷 Português</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => downloadPackage("es")}>🇪🇸 Español</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline">
                        <Download /> {t("invoicePdf")}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem asChild>
                        <a href={`/api/invoices/${invoice.id}/pdf?lang=en`} target="_blank" rel="noopener noreferrer">
                          🇺🇸 English
                        </a>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a href={`/api/invoices/${invoice.id}/pdf?lang=pt`} target="_blank" rel="noopener noreferrer">
                          🇧🇷 Português
                        </a>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a href={`/api/invoices/${invoice.id}/pdf?lang=es`} target="_blank" rel="noopener noreferrer">
                          🇪🇸 Español
                        </a>
                      </DropdownMenuItem>
                      {canBill && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onSelect={cancelInvoice}>
                            {t("cancelInvoice")}
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </>
            ) : (
              <>
                <Button disabled={!canBill || !hasPod || !delivered} onClick={() => setInvoiceOpen(true)}>
                  <Receipt /> {t("generateInvoice")}
                </Button>
                {!hasPod ? (
                  <p className="text-xs text-muted-foreground">{t("needPodHint")}</p>
                ) : !delivered ? (
                  <p className="text-xs text-muted-foreground">{t("notDeliveredHint")}</p>
                ) : null}
              </>
            )}
          </div>
        )}
      </CardContent>

      {viewing && (
        <ReceiptViewer receipt={{ mime: viewing.mime, name: viewing.name, doc: { type: "route", id: viewing.id } }} title={t(`kinds.${viewing.kind}`)} onClose={() => setViewing(null)} />
      )}
      {invoiceOpen && <InvoiceDialog routeId={routeId} suggestion={suggestion} onClose={() => setInvoiceOpen(false)} />}
    </Card>
  );
}

/** Revisão dos adicionais aprovados antes de emitir a fatura. */
function InvoiceDialog({ routeId, suggestion, onClose }: { routeId: string; suggestion: Props["suggestion"]; onClose: () => void }) {
  const t = useTranslations("loadDocs.invoice");
  const tAll = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    detention: suggestion.detention ? String(suggestion.detention) : "",
    lumper: suggestion.lumper ? String(suggestion.lumper) : "",
    layover: "",
    other: "",
    otherDescription: "",
    termsDays: String(suggestion.termsDays),
    notes: "",
  });
  const n = (v: string) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

  const submit = () =>
    start(async () => {
      const res = await generateInvoice(routeId, {
        detention: n(f.detention),
        lumper: n(f.lumper),
        layover: n(f.layover),
        other: n(f.other),
        otherDescription: f.otherDescription || null,
        termsDays: f.termsDays === "" ? null : Math.round(Number(f.termsDays)),
        notes: f.notes || null,
      });
      if (res.ok) {
        toast.success(t("created", { number: res.data?.number ?? "" }));
        onClose();
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("hint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="inv-detention" label={t("detention")} hint={suggestion.detention ? t("detentionHint") : undefined}>
            <NumberInput id="inv-detention" prefix="$" value={f.detention} onChange={(e) => setF({ ...f, detention: e.target.value })} />
          </Field>
          <Field name="inv-lumper" label={t("lumper")}>
            <NumberInput id="inv-lumper" prefix="$" value={f.lumper} onChange={(e) => setF({ ...f, lumper: e.target.value })} />
          </Field>
          <Field name="inv-layover" label={t("layover")}>
            <NumberInput id="inv-layover" prefix="$" value={f.layover} onChange={(e) => setF({ ...f, layover: e.target.value })} />
          </Field>
          <Field name="inv-terms" label={t("terms")}>
            <NumberInput id="inv-terms" step="1" suffix={t("days")} value={f.termsDays} onChange={(e) => setF({ ...f, termsDays: e.target.value })} />
          </Field>
          <Field name="inv-other" label={t("other")}>
            <NumberInput id="inv-other" prefix="$" value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} />
          </Field>
          <Field name="inv-otherDesc" label={t("otherDescription")}>
            <Input id="inv-otherDesc" value={f.otherDescription} onChange={(e) => setF({ ...f, otherDescription: e.target.value })} />
          </Field>
          <Field name="inv-notes" label={t("notes")} className="sm:col-span-2">
            <Input id="inv-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">{t("arHint")}</p>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {tAll("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
