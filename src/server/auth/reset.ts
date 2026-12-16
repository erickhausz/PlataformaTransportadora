import "server-only";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { appUrl } from "@/server/app-url";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Cria um link de uso único para definir/redefinir a senha. No banco fica só o hash do token
 * (vazamento do banco não entrega links válidos). Pedido novo invalida os anteriores.
 */
export async function createPasswordLink(userId: string, minutes: number) {
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.passwordResetToken.deleteMany({ where: { userId } }),
    db.passwordResetToken.create({ data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + minutes * 60_000) } }),
  ]);
  return `${appUrl()}/reset-password?token=${token}`;
}

/** Token válido (não usado, não vencido)? Devolve o usuário dono. */
export async function findValidToken(token: string) {
  if (!/^[\w-]{40,60}$/.test(token)) return null;
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, email: true, active: true } } } });
  if (!row || row.usedAt || row.expiresAt < new Date() || !row.user.active) return null;
  return row;
}

/**
 * Troca a senha com o token: marca o token como usado (de forma atômica, só uma vez),
 * grava o hash novo e incrementa a versão da sessão (derruba logins abertos com a senha antiga).
 */
export async function resetPasswordWithToken(token: string, password: string) {
  const row = await findValidToken(token);
  if (!row) return false;
  const hash = await bcrypt.hash(password, 12);
  return db.$transaction(async (tx) => {
    const used = await tx.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    if (!used.count) return false;
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash: hash, sessionVersion: { increment: 1 } } });
    await tx.passwordResetToken.deleteMany({ where: { userId: row.userId, id: { not: row.id } } });
    await tx.authThrottle.deleteMany({ where: { key: `login:${row.user.email}` } });
    return true;
  });
}

/** Hash que não corresponde a nenhuma senha: usuário convidado só entra depois de definir a senha. */
export const unusablePasswordHash = () => bcrypt.hashSync(randomBytes(32).toString("hex"), 10);
