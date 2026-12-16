"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2 } from "lucide-react";
import { requestPasswordReset, resetPassword } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** "Esqueci minha senha": a resposta é a mesma exista ou não o e-mail. */
export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const tAll = useTranslations();
  const [state, action, pending] = useActionState(requestPasswordReset, null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("forgotTitle")}</CardTitle>
        <CardDescription>{t("forgotSubtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        {state?.ok ? (
          <div className="grid gap-4 text-sm">
            <p className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> {t("forgotSent")}
            </p>
            <Link href="/login" className="font-medium underline-offset-4 hover:underline">
              {t("backToLogin")}
            </Link>
          </div>
        ) : (
          <form action={action} className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="email">{t("email")}</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
            </div>
            {state && !state.ok && (
              <p role="alert" className="text-sm text-destructive">
                {tAll(state.error as never)}
              </p>
            )}
            <Button type="submit" size="lg" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} {t("forgotSubmit")}
            </Button>
            <Link href="/login" className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
              {t("backToLogin")}
            </Link>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

/** Nova senha a partir do link do e-mail (convite de usuário ou recuperação). */
export function ResetPasswordForm({ token, valid }: { token: string; valid: boolean }) {
  const t = useTranslations("auth");
  const tAll = useTranslations();
  const [state, action, pending] = useActionState(resetPassword, null);
  const fieldError = (name: string) => (state && !state.ok && state.fieldErrors?.[name] ? tAll(state.fieldErrors[name] as never) : null);

  if (!valid) {
    return (
      <Card>
        <CardContent className="grid gap-4 text-sm">
          <p>{t("resetInvalid")}</p>
          <Link href="/forgot-password" className="font-medium underline-offset-4 hover:underline">
            {t("forgotTitle")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("resetTitle")}</CardTitle>
        <CardDescription>{t("passwordHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="token" value={token} />
          <div className="grid gap-2">
            <Label htmlFor="password">{t("newPassword")}</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required autoFocus />
            {fieldError("password") && <p className="text-xs text-destructive">{fieldError("password")}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirm">{t("confirmPassword")}</Label>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required />
            {fieldError("confirm") && <p className="text-xs text-destructive">{fieldError("confirm")}</p>}
          </div>
          {state && !state.ok && !state.fieldErrors && (
            <p role="alert" className="text-sm text-destructive">
              {tAll(state.error as never)}
            </p>
          )}
          <Button type="submit" size="lg" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {t("resetSubmit")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
