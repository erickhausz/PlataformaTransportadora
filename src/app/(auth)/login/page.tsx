import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { signupOpen } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const callbackUrl = typeof sp.callbackUrl === "string" ? sp.callbackUrl : "/dashboard";
  return <LoginForm callbackUrl={callbackUrl} allowSignup={await signupOpen()} passwordReset={sp.reset === "1"} />;
}
