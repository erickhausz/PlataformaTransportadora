import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import type { UserRole } from "@/generated/prisma/enums";
import { RULES, clearAttempts, clientIp, consumeAttempt } from "@/server/security/throttle";

declare module "next-auth" {
  interface User {
    companyId?: string;
    role?: UserRole;
    sessionVersion?: number;
  }
  interface Session {
    user: { id: string; companyId: string; role: UserRole; name: string; email: string };
    sessionVersion?: number;
  }
}

const credentialsSchema = z.object({
  email: z.email().transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1),
});

// Hash real (custo 12) calculado uma vez: e-mail inexistente leva o mesmo tempo que senha errada,
// então o tempo de resposta não revela quais e-mails têm conta
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Credenciais exigem sessão JWT (Auth.js não persiste sessões de Credentials no banco).
  // 12 h: um dia de trabalho; cookie roubado expira rápido
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  pages: { signIn: "/login" },
  trustHost: true,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email;

        // Limite por e-mail e por IP, consumido antes de conferir a senha (vale também para
        // quem chama o endpoint do Auth.js direto, sem passar pela tela de login)
        const ip = await clientIp(request.headers);
        const allowed = (await consumeAttempt(`login:${email}`, RULES.loginEmail)) && (await consumeAttempt(`login-ip:${ip}`, RULES.loginIp));
        if (!allowed) return null;

        const user = await db.user.findUnique({ where: { email } });
        const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !ok || !user.active) return null;

        await clearAttempts(`login:${email}`);
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        return { id: user.id, name: user.name, email: user.email, companyId: user.companyId, role: user.role, sessionVersion: user.sessionVersion };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.companyId = user.companyId;
        token.role = user.role;
        token.sv = user.sessionVersion ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.uid as string;
      session.user.companyId = token.companyId as string;
      session.user.role = token.role as UserRole;
      session.sessionVersion = (token.sv as number | undefined) ?? 0;
      return session;
    },
  },
});
