"use server";

import { cookies } from "next/headers";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";

export async function setLocale(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });

  // Guarda a preferência no usuário para o próximo login em outro dispositivo.
  const session = await auth();
  if (session?.user?.id) {
    await db.user.update({ where: { id: session.user.id }, data: { locale: locale === "pt" ? "PT_BR" : "EN_US" } });
  }
}
