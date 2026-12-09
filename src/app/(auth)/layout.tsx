import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/layout/brand-logo";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { LocaleToggle } from "@/components/layout/locale-toggle";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Só redireciona se a sessão for válida E o usuário ainda existir; senão um cookie
  // órfão faria loop entre /login e /dashboard.
  const session = await auth();
  if (session?.user?.id && (await db.user.count({ where: { id: session.user.id } }))) redirect("/dashboard");

  const t = await getTranslations("app");
  return (
    <div className="flex min-h-svh flex-col bg-muted/40">
      <header className="flex items-center justify-end gap-1 p-3">
        <LocaleToggle />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <BrandLogo className="mb-2 h-24" priority />
          <h1 className="sr-only">{t("name")}</h1>
          <p className="max-w-xs text-sm text-muted-foreground">{t("tagline")}</p>
        </div>
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
