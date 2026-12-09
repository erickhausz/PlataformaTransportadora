"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { registerAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function RegisterForm({ enabled }: { enabled: boolean }) {
  const t = useTranslations("auth");
  const tAll = useTranslations();
  const [state, action, pending] = useActionState(registerAction, null);
  const fieldError = (name: string) =>
    state && !state.ok && state.fieldErrors?.[name] ? tAll(state.fieldErrors[name] as never) : null;

  if (!enabled) {
    return (
      <Card>
        <CardContent className="grid gap-4 text-sm">
          <p>{t("signupDisabled")}</p>
          <Link href="/login" className="font-medium underline-offset-4 hover:underline">
            {t("signIn")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  const fields = [
    { name: "companyName", label: t("companyName"), type: "text", autoComplete: "organization" },
    { name: "name", label: t("yourName"), type: "text", autoComplete: "name" },
    { name: "email", label: t("email"), type: "email", autoComplete: "email" },
    { name: "password", label: t("password"), type: "password", autoComplete: "new-password", hint: t("passwordHint") },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("registerTitle")}</CardTitle>
        <CardDescription>{t("registerSubtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          {fields.map((f) => (
            <div key={f.name} className="grid gap-2">
              <Label htmlFor={f.name}>{f.label}</Label>
              <Input id={f.name} name={f.name} type={f.type} autoComplete={f.autoComplete} required aria-invalid={!!fieldError(f.name)} />
              {fieldError(f.name) ? (
                <p className="text-xs text-destructive">{fieldError(f.name)}</p>
              ) : f.hint ? (
                <p className="text-xs text-muted-foreground">{f.hint}</p>
              ) : null}
            </div>
          ))}
          {state && !state.ok && !state.fieldErrors && (
            <p role="alert" className="text-sm text-destructive">
              {tAll(state.error as never)}
            </p>
          )}
          <Button type="submit" size="lg" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {t("createAccount")}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {t("haveAccount")}{" "}
            <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
              {t("signIn")}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
