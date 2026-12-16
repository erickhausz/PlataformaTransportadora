import "server-only";
import { cache } from "react";
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { RULES, clearAttempts, consumeAttempt } from "@/server/security/throttle";

/**
 * Sessão do app do motorista (/driver), separada do login do escritório (Auth.js):
 * o motorista não tem usuário/senha, entra com o nome + PIN de 4 dígitos ou pelo
 * link pessoal. O cookie é assinado com AUTH_SECRET (HMAC) e vale 30 dias.
 */
const COOKIE = "driver_session";
const MAX_AGE = 30 * 24 * 60 * 60;

const scrypt = promisify(scryptCb) as (pwd: string, salt: Buffer, len: number) => Promise<Buffer>;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET não configurado");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(pin, salt, 32);
  return `${salt.toString("base64url")}:${hash.toString("base64url")}`;
}

async function verifyPin(pin: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const actual = await scrypt(pin, Buffer.from(salt, "base64url"), 32);
  const expected = Buffer.from(hash, "base64url");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const newAccessToken = () => randomBytes(24).toString("base64url");

// O cookie leva a versão da sessão do motorista: revogar acesso ou trocar o PIN incrementa
// a versão no banco e o celular já logado sai na próxima requisição
async function setSessionCookie(driverId: string, sessionVersion: number) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${driverId}.${sessionVersion}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearDriverSession() {
  (await cookies()).delete(COOKIE);
}

export type PinLoginResult = { ok: true } | { ok: false; error: "invalid" | "locked" | "noPin" };

/**
 * Confere o PIN com limite de tentativas: 5 por motorista e 40 por empresa a cada 15 min.
 * A tentativa é consumida de forma atômica ANTES de conferir o PIN, então disparar muitas
 * requisições em paralelo não dá chutes extras (PIN de 4 dígitos é fraco sem esse limite).
 */
export async function loginWithPin(driverId: string, pin: string): Promise<PinLoginResult> {
  const driver = await db.driver.findUnique({ where: { id: driverId }, select: { id: true, companyId: true, active: true, pinHash: true, sessionVersion: true } });
  if (!driver || !driver.active) return { ok: false, error: "invalid" };
  if (!driver.pinHash) return { ok: false, error: "noPin" };

  const allowed = (await consumeAttempt(`pin:${driver.id}`, RULES.pinDriver)) && (await consumeAttempt(`pin-co:${driver.companyId}`, RULES.pinCompany));
  if (!allowed) return { ok: false, error: "locked" };
  if (!/^\d{4}$/.test(pin) || !(await verifyPin(pin, driver.pinHash))) return { ok: false, error: "invalid" };

  await clearAttempts(`pin:${driver.id}`);
  await db.driver.update({ where: { id: driver.id }, data: { lastLoginAt: new Date() } });
  await setSessionCookie(driver.id, driver.sessionVersion);
  return { ok: true };
}

/** Motorista da sessão atual (ou null). Cacheado por requisição. */
export const getDriverSession = cache(async () => {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [driverId, version, exp, sig] = raw.split(".");
  if (!driverId || !version || !exp || !sig) return null;
  const expected = sign(`${driverId}.${version}.${exp}`);
  if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  if (Number(exp) * 1000 < Date.now()) return null;

  const driver = await db.driver.findUnique({
    where: { id: driverId },
    select: {
      id: true,
      companyId: true,
      firstName: true,
      lastName: true,
      active: true,
      sessionVersion: true,
      defaultTruckId: true,
      company: { select: { name: true } },
    },
  });
  return driver?.active && String(driver.sessionVersion) === version ? driver : null;
});

export type DriverSession = NonNullable<Awaited<ReturnType<typeof getDriverSession>>>;

/** Para páginas do app do motorista. */
export async function requireDriver() {
  const driver = await getDriverSession();
  if (!driver) redirect("/driver/login");
  return driver;
}

export class DriverUnauthorizedError extends Error {
  constructor() {
    super("unauthorized");
  }
}

/** Para Server Actions e rotas de API do app do motorista. */
export async function assertDriver() {
  const driver = await getDriverSession();
  if (!driver) throw new DriverUnauthorizedError();
  return driver;
}
