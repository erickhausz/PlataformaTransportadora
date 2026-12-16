import type { Metadata } from "next";
import { findValidToken } from "@/server/auth/reset";
import { ResetPasswordForm } from "@/components/auth/password-forms";

export const metadata: Metadata = { title: "Set password", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Link do e-mail (convite ou "esqueci a senha"): mostra o formulário só com token válido. */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const valid = !!(await findValidToken(token));
  return <ResetPasswordForm token={token} valid={valid} />;
}
