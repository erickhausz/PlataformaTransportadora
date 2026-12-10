/**
 * Detention: brokers costumam conceder 2 horas livres na coleta e na entrega; a partir daí
 * a espera é cobrável (em geral por hora). O tempo conta do check-in ao check-out; sem
 * check-out, até agora (o caminhão ainda está parado lá).
 */
export const DETENTION_FREE_MINUTES = 120;

export type StopKind = "PICKUP" | "DELIVERY";
export type EventLike = { type: string; at: Date | string };

export function dwellFor(events: EventLike[], stop: StopKind, now = new Date()) {
  const inEv = events.find((e) => e.type === `${stop}_CHECK_IN`);
  if (!inEv) return null;
  const outEv = events.find((e) => e.type === `${stop}_CHECK_OUT`);
  const start = new Date(inEv.at).getTime();
  const end = outEv ? new Date(outEv.at).getTime() : now.getTime();
  const minutes = Math.max(0, Math.round((end - start) / 60_000));
  return {
    stop,
    start: new Date(start).toISOString(),
    end: outEv ? new Date(end).toISOString() : null,
    minutes,
    open: !outEv,
    eligible: minutes > DETENTION_FREE_MINUTES,
    billableMinutes: Math.max(0, minutes - DETENTION_FREE_MINUTES),
  };
}

export type Dwell = NonNullable<ReturnType<typeof dwellFor>>;

export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}
