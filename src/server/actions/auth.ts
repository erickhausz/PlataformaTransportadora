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

/** Evita open redirect: só aceita caminhos internos. */
function safeCallback(value: FormDataEntryValue | null) {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/dashboard";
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
    if (e instanceof AuthError) return { ok: false, error: "auth.invalid" };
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
  password: z.string().min(8, "auth.passwordHint"),
});

export async function registerAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (process.env.ALLOW_SIGNUP !== "true") return { ok: false, error: "auth.signupDisabled" };

  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: "validation.invalid", fieldErrors };
  }
  const { companyName, name, email, password } = parsed.data;

  if (await db.user.findUnique({ where: { email } })) {
    return { ok: false, error: "auth.emailTaken", fieldErrors: { email: "auth.emailTaken" } };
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
