import "server-only";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { can, type Permission } from "@/lib/permissions";

/** Usuário da sessão para rotas de API (sem redirect): null quando não autenticado ou sem permissão. */
export async function apiUser(permission: Permission) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { id: true, companyId: true, role: true } });
  if (!user || !can(user.role, permission)) return null;
  return user;
}
