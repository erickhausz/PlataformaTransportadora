"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { LOCALE_COOKIE, fromDbLocale, toDbLocale } from "@/i18n/config";
import type { ActionResult } from "@/server/action-utils";
import { RULES, clientIp, consumeAttempt, isLocked } from "@/server/security/throttle";
import { passwordSchema } from "@/lib/password";
import { createPasswordLink, resetPasswordWithToken } from "@/server/auth/reset";
import { actionEmail, emailEnabled, sendEmail } from "@/server/email";
import { getTranslations } from "next-intl/server";

/** Evita open redirect: só aceita caminhos internos. */
function safeCallback(value: FormDataEntryValue | null) {
  const v = typeof value === "string" ? value : "";
  // "/\\evil.com" vira "//evil.com" no navegador: barra invertida e controles também são recusados
  return /^\/(?![\/\\])[^\s\\]*$/.test(v) ? v : "/dashboard";
}

export async function loginAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  try {
    await signIn("credentials", {
      email,
      password: formData.get("password"),
      redirect: false,
    });
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: (await isLocked(`login:${email}`)) ? "auth.locked" : "auth.invalid" };
    throw e;
  }

  // Aplica o idioma salvo no perfil ao entrar.
  const user = await db.user.findUnique({ where: { email }, select: { locale: true } });
  if (user) {
    (await cookies()).set(LOCALE_COOKIE, fromDbLocale(user.locale), { path: "/", maxAge: 31536000, sameSite: "lax" });
  }
  redirect(safeCallback(formData.get("callbackUrl")));
}

const registerSchema = z.object({
  companyName: z.string().trim().min(2, "validation.required"),
  name: z.string().trim().min(2, "validation.required"),
  email: z.email("validation.invalid").transform((v) => v.trim().toLowerCase()),
  password: passwordSchema,
});

/**
 * Cadastro aberto só em dois casos: ALLOW_SIGNUP=true ou base vazia (primeiro acesso, sem
 * nenhum usuário). Assim, depois da base limpa, o primeiro administrador se cadastra e o
 * cadastro público fecha sozinho.
 */
export async function signupOpen() {
  if (process.env.ALLOW_SIGNUP === "true") return true;
  return (await db.user.count()) === 0;
}

export async function registerAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!(await signupOpen())) return { ok: false, error: "auth.signupDisabled" };

  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: "validation.invalid", fieldErrors };
  }
  const { companyName, name, email, password } = parsed.data;

  if (await db.user.findUnique({ where: { email } })) {
    // Mensagem genérica: não confirma quais e-mails já têm conta
    return { ok: false, error: "auth.signupFailed" };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const locale = toDbLocale((await cookies()).get(LOCALE_COOKIE)?.value ?? "en");
  await db.company.create({
    data: { name: companyName, users: { create: { name, email, passwordHash, role: "OWNER", locale } } },
  });

  await signIn("credentials", { email, password, redirect: false });
  redirect("/settings");
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}

// ─── Recuperação de senha ───────────────────────────────────────

const emailSchema = z.email("validation.invalid").transform((v) => v.trim().toLowerCase());

/** Textos do e-mail no idioma da tela em que o pedido foi feito. */
async function emailTexts() {
  const locale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const t = (await getTranslations({ locale: locale === "pt" || locale === "es" ? locale : "en" })) as unknown as (k: string, v?: Record<string, string>) => string;
  return (k: string, v?: Record<string, string>) => t(`email.${k}`, v);
}

/**
 * "Esqueci minha senha": responde SEMPRE a mesma coisa (não revela se o e-mail existe) e limita
 * pedidos por e-mail e por IP. Com o e-mail cadastrado e ativo, envia o link (vale 30 min).
 */
export async function requestPasswordReset(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { ok: false, error: "validation.invalid" };
  const email = parsed.data;
  if (!emailEnabled()) return { ok: false, error: "auth.emailNotConfigured" };

  const ip = await clientIp();
  const allowed = (await consumeAttempt(`reset:${email}`, RULES.resetEmail)) && (await consumeAttempt(`reset-ip:${ip}`, RULES.resetIp));
  if (allowed) {
    const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, active: true } });
    if (user?.active) {
      const url = await createPasswordLink(user.id, 30);
      const t = await emailTexts();
      const { html, text } = actionEmail({ title: t("resetTitle"), body: t("resetBody", { name: user.name }), button: t("resetButton"), url, footer: t("resetFooter") });
      await sendEmail(email, t("resetSubject"), html, text);
    }
  }
  return { ok: true };
}

const resetSchema = z
  .object({ token: z.string().min(1), password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "auth.passwordMismatch" });

/** Define a senha nova com o link (uso único). Sessões abertas com a senha antiga caem. */
export async function resetPassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: "validation.invalid", fieldErrors };
  }
  const ok = await resetPasswordWithToken(parsed.data.token, parsed.data.password);
  if (!ok) return { ok: false, error: "auth.resetInvalid" };
  redirect("/login?reset=1");
}
