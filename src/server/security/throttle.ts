import "server-only";
import { headers } from "next/headers";
import { db } from "@/lib/db";

type Rule = { max: number; windowMinutes: number; lockMinutes: number };

/** Regras de tentativa: login do escritório, PIN do motorista e pedidos de recuperação de senha. */
export const RULES = {
  loginEmail: { max: 5, windowMinutes: 15, lockMinutes: 15 },
  loginIp: { max: 30, windowMinutes: 15, lockMinutes: 30 },
  pinDriver: { max: 5, windowMinutes: 15, lockMinutes: 15 },
  pinCompany: { max: 40, windowMinutes: 15, lockMinutes: 15 },
  resetEmail: { max: 3, windowMinutes: 60, lockMinutes: 60 },
  resetIp: { max: 10, windowMinutes: 60, lockMinutes: 60 },
} satisfies Record<string, Rule>;

/**
 * Consome uma tentativa ANTES de conferir a senha/PIN, num único UPDATE atômico no Postgres:
 * requisições em paralelo não conseguem "ler 0" ao mesmo tempo e ganhar chutes extras.
 * Devolve false quando a chave está bloqueada ou passou do limite na janela.
 */
export async function consumeAttempt(key: string, rule: Rule): Promise<boolean> {
  const rows = await db.$queryRaw<{ attempts: number; locked: boolean }[]>`
    INSERT INTO "AuthThrottle" ("key", "attempts", "windowStart")
    VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE
        WHEN "AuthThrottle"."lockedUntil" > now() THEN "AuthThrottle"."attempts"
        WHEN "AuthThrottle"."windowStart" < now() - make_interval(mins => ${rule.windowMinutes}) THEN 1
        ELSE "AuthThrottle"."attempts" + 1 END,
      "windowStart" = CASE
        WHEN "AuthThrottle"."lockedUntil" > now() THEN "AuthThrottle"."windowStart"
        WHEN "AuthThrottle"."windowStart" < now() - make_interval(mins => ${rule.windowMinutes}) THEN now()
        ELSE "AuthThrottle"."windowStart" END,
      "lockedUntil" = CASE
        WHEN "AuthThrottle"."lockedUntil" > now() THEN "AuthThrottle"."lockedUntil"
        WHEN "AuthThrottle"."windowStart" >= now() - make_interval(mins => ${rule.windowMinutes})
             AND "AuthThrottle"."attempts" + 1 > ${rule.max} THEN now() + make_interval(mins => ${rule.lockMinutes})
        ELSE NULL END
    RETURNING "attempts", ("lockedUntil" IS NOT NULL AND "lockedUntil" > now()) AS "locked"`;
  const r = rows[0];
  return !!r && !r.locked && r.attempts <= rule.max;
}

/** Bloqueada agora? (só leitura, para mostrar a mensagem certa sem gastar tentativa) */
export async function isLocked(key: string) {
  const row = await db.authThrottle.findUnique({ where: { key }, select: { lockedUntil: true } });
  return !!row?.lockedUntil && row.lockedUntil > new Date();
}

/** Acerto: zera o contador da chave. */
export async function clearAttempts(key: string) {
  await db.authThrottle.deleteMany({ where: { key } });
}

/** IP do cliente atrás da Vercel (primeiro da lista x-forwarded-for). */
export async function clientIp(h?: Headers) {
  const hdrs = h ?? (await headers());
  return (hdrs.get("x-forwarded-for")?.split(",")[0] ?? hdrs.get("x-real-ip") ?? "unknown").trim();
}
