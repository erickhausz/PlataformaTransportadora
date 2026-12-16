import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { can, type Permission } from "@/lib/permissions";
import { FEATURES } from "@/lib/features";

/**
 * Data Access Layer da sessão: toda página e Server Action passa por aqui.
 * O papel é relido do banco (e não do JWT) para que rebaixar um usuário tenha efeito imediato.
 */
export const getCurrentUser = cache(async () => {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, role: true, locale: true, companyId: true, active: true, sessionVersion: true, company: { select: { name: true } } },
  });
  // Senha trocada/redefinida ou usuário desativado: a versão da sessão muda e o cookie antigo deixa de valer
  if (!user || !user.active || user.sessionVersion !== (session.sessionVersion ?? 0)) redirect("/login");
  return user;
});

export type CurrentUser = Awaited<ReturnType<typeof getCurrentUser>>;

/** Para páginas: redireciona quem não tem permissão para a tela inicial do seu papel. */
export async function requirePermission(permission: Permission) {
  const user = await getCurrentUser();
  // Sem o módulo de cargas, quem não vê o financeiro cai na conciliação (DVIR) em vez da calculadora
  if (!can(user.role, permission)) redirect(can(user.role, "finance:read") ? "/dashboard" : FEATURES.loads ? "/analyzer" : "/reconciliation");
  return user;
}

export class ForbiddenError extends Error {
  constructor() {
    super("forbidden");
  }
}

/** Para Server Actions: lança erro em vez de redirecionar. */
export async function assertPermission(permission: Permission) {
  const user = await getCurrentUser();
  if (!can(user.role, permission)) throw new ForbiddenError();
  return user;
}
