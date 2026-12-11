"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, MapPin, X } from "lucide-react";
import { searchPhoton } from "@/lib/geo/photon";
import type { LocationValue } from "@/lib/geo/types";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

const DEBOUNCE_MS = 350;
const PHOTON_TIMEOUT_MS = 4000;

/** ZIP sozinho ou endereço começando pelo número: o Photon (OpenStreetMap) quase nunca acha nos EUA. */
const looksLikeAddress = (q: string) => /^\d{5}$/.test(q.trim()) || /^\d+\s+\S/.test(q.trim());

async function searchAddress(q: string, signal: AbortSignal): Promise<LocationValue[]> {
  const res = await fetch(`/api/geo/address?q=${encodeURIComponent(q)}`, { signal });
  return res.ok ? res.json() : [];
}

/**
 * Busca no Photon; ZIP e endereço com número também vão ao servidor (Census/ZIP), que vem
 * primeiro na lista. Se nada achar, cai na base local de cidades.
 */
async function searchLocations(q: string, signal: AbortSignal): Promise<LocationValue[]> {
  const address = looksLikeAddress(q) ? searchAddress(q, signal).catch(() => [] as LocationValue[]) : Promise.resolve([] as LocationValue[]);
  let photon: LocationValue[] = [];
  try {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(PHOTON_TIMEOUT_MS)]);
    photon = await searchPhoton(q, timeout);
  } catch (e) {
    if (signal.aborted) throw e;
  }
  const merged = [...(await address), ...photon].slice(0, 6);
  if (merged.length) return merged;
  const res = await fetch(`/api/geo/cities?q=${encodeURIComponent(q)}`, { signal });
  if (!res.ok) throw new Error("local search failed");
  return res.json();
}

interface Props {
  id: string;
  value: LocationValue | null;
  onChange: (value: LocationValue | null) => void;
  placeholder?: string;
  /** Cor do marcador, igual à do pin no mapa */
  markerClassName?: string;
  invalid?: boolean;
}

export function LocationAutocomplete({ id, value, onChange, placeholder, markerClassName, invalid }: Props) {
  const t = useTranslations("geo");
  const listId = useId();
  // draft = texto sendo digitado; null = mostrar o rótulo do valor selecionado
  const [draft, setDraft] = useState<string | null>(null);
  const [results, setResults] = useState<LocationValue[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const query = draft ?? value?.label ?? "";
  const searching = draft !== null && draft.trim().length >= 2;
  const visibleResults = searching ? results : [];

  useEffect(() => {
    if (!searching) return;
    const q = draft!.trim();
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(false);
      try {
        const found = await searchLocations(q, controller.signal);
        setResults(found);
        setActive(found.length ? 0 : -1);
        setOpen(true);
      } catch {
        if (!controller.signal.aborted) {
          setError(true);
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
      setLoading(false);
    };
  }, [draft, searching]);

  // Fecha a lista ao clicar fora
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const select = (loc: LocationValue) => {
    setDraft(null);
    setResults([]);
    setOpen(false);
    onChange(loc);
  };

  const clear = () => {
    setDraft(null);
    setResults([]);
    onChange(null);
  };

  return (
    <div ref={boxRef} className="relative">
      <MapPin className={cn("pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2", markerClassName ?? "text-muted-foreground")} />
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        placeholder={placeholder ?? t("searchPlaceholder")}
        className="pr-8 pl-8"
        value={query}
        onChange={(e) => {
          setDraft(e.target.value);
          // Editar o texto desfaz a seleção anterior: coordenadas antigas não valem mais
          if (value) onChange(null);
        }}
        onFocus={() => visibleResults.length > 0 && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || !visibleResults.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % visibleResults.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? visibleResults.length - 1 : a - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            select(visibleResults[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <span className="absolute top-1/2 right-2 -translate-y-1/2">
        {loading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : query ? (
          <button type="button" onClick={clear} aria-label={t("clear")} className="flex text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        ) : null}
      </span>

      {open && searching && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {visibleResults.length === 0 ? (
            <li className="px-2 py-2 text-muted-foreground">{error ? t("searchError") : t("noResults")}</li>
          ) : (
            visibleResults.map((r, i) => (
              <li
                key={`${r.label}-${r.lat}-${r.lon}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(r)}
                onMouseEnter={() => setActive(i)}
                className={cn("flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5", i === active && "bg-accent text-accent-foreground")}
              >
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.label}</span>
                  {r.detail && <span className="block truncate text-xs text-muted-foreground">{r.detail}</span>}
                </span>
              </li>
            ))
          )}
          <li className="px-2 pt-1 text-[10px] text-muted-foreground">© OpenStreetMap contributors</li>
        </ul>
      )}
    </div>
  );
}
