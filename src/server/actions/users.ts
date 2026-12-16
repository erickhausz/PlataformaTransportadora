"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { runAction, type ActionResult } from "@/server/action-utils";
import { createPasswordLink, unusablePasswordHash } from "@/server/auth/reset";
import { actionEmail, emailEnabled, sendEmail } from "@/server/email";
import { getTranslations } from "next-intl/server";
import { toDbLocale } from "@/i18n/config";

const ROLES = ["OWNER", "ADMIN", "DISPATCHER", "VIEWER"] as const;
const INVITE_HOURS = 48;

const inviteSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().transform((v) => v.trim().toLowerCase()),
  role: z.enum(ROLES),
  locale: z.enum(["en", "pt", "es"]).default("en"),
});

/** E-mail de convite no idioma escolhido para o novo usuário. */
async function sendInvite(to: string, name: string, company: string, locale: string, url: string) {
  const t = (await getTranslations({ locale: locale === "pt" || locale === "es" ? locale : "en" })) as unknown as (k: string, v?: Record<string, string>) => string;
  const { html, text } = actionEmail({
    title: t("email.inviteTitle", { company }),
    body: t("email.inviteBody", { name, company }),
    button: t("email.inviteButton"),
    url,
    footer: t("email.inviteFooter", { hours: String(INVITE_HOURS) }),
  });
  return sendEmail(to, t("email.inviteSubject", { company }), html, text);
}

/**
 * Convida um usuário (ex.: novo administrador). Ninguém digita senha por ele: a conta nasce com
 * senha inutilizável e o convidado define a própria senha pelo link (uso único, 48 h).
 * Sem e-mail configurado, o link volta para o dono copiar e enviar por outro canal.
 */
export async function inviteUser(input: z.input<typeof inviteSchema>): Promise<ActionResult<{ link: string | null; emailed: boolean }>> {
  return runAction(async () => {
    const owner = await assertPermission("users:manage");
    const parsed = inviteSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const d = parsed.data;
    if (await db.user.findUnique({ where: { email: d.email } })) return { ok: false, error: "users.emailInUse" };

    const user = await db.user.create({
      data: { companyId: owner.companyId, name: d.name, email: d.email, role: d.role, locale: toDbLocale(d.locale), passwordHash: unusablePasswordHash() },
    });
    const link = await createPasswordLink(user.id, INVITE_HOURS * 60);
    const emailed = emailEnabled() && (await sendInvite(d.email, d.name, owner.company.name, d.locale, link));
    revalidatePath("/settings/users");
    return { ok: true, data: { link: emailed ? null : link, emailed } };
  });
}

/** Reenvia o link para definir senha (convite vencido ou usuário que pediu ajuda ao dono). */
export async function resendPasswordLink(userId: string): Promise<ActionResult<{ link: string | null; emailed: boolean }>> {
  return runAction(async () => {
    const owner = await assertPermission("users:manage");
    const user = await db.user.findFirst({ where: { id: userId, companyId: owner.companyId, active: true } });
    if (!user) return { ok: false, error: "validation.invalid" };
    const link = await createPasswordLink(user.id, INVITE_HOURS * 60);
    const locale = user.locale === "PT_BR" ? "pt" : user.locale === "ES_US" ? "es" : "en";
    const emailed = emailEnabled() && (await sendInvite(user.email, user.name, owner.company.name, locale, link));
    return { ok: true, data: { link: emailed ? null : link, emailed } };
  });
}

/**
 * Muda papel ou ativa/desativa. Desativar (ou mudar o papel) derruba as sessões abertas.
 * Regras: o dono não mexe em si mesmo por aqui e a empresa nunca fica sem um dono ativo.
 */
export async function updateUser(userId: string, patch: { role?: (typeof ROLES)[number]; active?: boolean }): Promise<ActionResult> {
  return runAction(async () => {
    const owner = await assertPermission("users:manage");
    if (userId === owner.id) return { ok: false, error: "users.notSelf" };
    const user = await db.user.findFirst({ where: { id: userId, companyId: owner.companyId } });
    if (!user) return { ok: false, error: "validation.invalid" };
    if (patch.role && !(ROLES as readonly string[]).includes(patch.role)) return { ok: false, error: "validation.invalid" };

    const losingOwner = user.role === "OWNER" && ((patch.role && patch.role !== "OWNER") || patch.active === false);
    if (losingOwner && (await db.user.count({ where: { companyId: owner.companyId, role: "OWNER", active: true } })) <= 1) {
      return { ok: false, error: "users.lastOwner" };
    }
    await db.user.update({
      where: { id: userId },
      data: {
        ...(patch.role ? { role: patch.role } : {}),
        ...(typeof patch.active === "boolean" ? { active: patch.active } : {}),
        sessionVersion: { increment: 1 },
      },
    });
    revalidatePath("/settings/users");
    return { ok: true };
  });
}
