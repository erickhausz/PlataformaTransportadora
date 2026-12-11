"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ImageUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Logo da empresa nos documentos (PNG/JPEG). Sem logo, os PDFs usam o da marca. */
export function CompanyLogo({ hasLogo }: { hasLogo: boolean }) {
  const t = useTranslations("settings.billing");
  const tAll = useTranslations();
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hasLogo) return;
    fetch("/api/company/logo")
      .then((r) => r.json())
      .then((b: { url: string | null }) => setUrl(b.url))
      .catch(() => null);
  }, [hasLogo]);

  const upload = async (file?: File) => {
    if (ref.current) ref.current.value = "";
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/company/logo", { method: "POST", body: fd }).catch(() => null);
    const body = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : { error: "upload_failed" };
    setBusy(false);
    if (res?.ok) {
      toast.success(t("logoSaved"));
      setUrl(URL.createObjectURL(file));
      router.refresh();
    } else toast.error(tAll(`rateCon.errors.${body.error ?? "upload_failed"}` as never));
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex h-16 w-28 items-center justify-center overflow-hidden rounded-lg border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária do Storage */}
        {url ? <img src={url} alt={t("logo")} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted-foreground">{t("noLogo")}</span>}
      </div>
      <div className="grid gap-1">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <ImageUp />} {t("uploadLogo")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("logoHint")}</p>
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
    </div>
  );
}
