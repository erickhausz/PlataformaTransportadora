import { redirect } from "next/navigation";
import { Truck } from "lucide-react";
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
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Truck className="size-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">{t("name")}</h1>
          <p className="max-w-xs text-sm text-muted-foreground">{t("tagline")}</p>
        </div>
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
