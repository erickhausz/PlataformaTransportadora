import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";
import { signupOpen } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

/** Primeiro acesso (base vazia) ou cadastro liberado por ALLOW_SIGNUP. */
export default async function RegisterPage() {
  return <RegisterForm enabled={await signupOpen()} />;
}
