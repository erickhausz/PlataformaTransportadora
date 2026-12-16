"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, Loader2, MailWarning, Send, UserPlus } from "lucide-react";
import { intlLocale } from "@/i18n/config";
import { inviteUser, resendPasswordLink, updateUser } from "@/server/actions/users";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field } from "@/components/forms/field";

type Role = "OWNER" | "ADMIN" | "DISPATCHER" | "VIEWER";
type U = { id: string; name: string; email: string; role: Role; active: boolean; lastLoginAt: string | null };
const ROLES: Role[] = ["OWNER", "ADMIN", "DISPATCHER", "VIEWER"];

/**
 * Usuários do escritório: o dono convida (o convidado define a própria senha pelo link),
 * muda o papel, desativa e reenvia o link de senha quando alguém esquece ou o convite vence.
 */
export function UsersAdmin({ users, currentUserId, emailEnabled }: { users: U[]; currentUserId: string; emailEnabled: boolean }) {
  const t = useTranslations("users");
  const tRole = useTranslations("enums.role");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ name: "", email: "", role: "ADMIN" as Role, locale: locale as "en" | "pt" | "es" });
  const [link, setLink] = useState<string | null>(null);

  const showResult = (res: { ok: boolean; error?: string; data?: { link: string | null; emailed: boolean } }) => {
    if (!res.ok) return void toast.error(tAll(res.error as never));
    if (res.data?.emailed) toast.success(t("emailSent"));
    else setLink(res.data?.link ?? null);
    router.refresh();
  };

  const invite = () =>
    start(async () => {
      const res = await inviteUser(form);
      if (res.ok) setForm({ name: "", email: "", role: "ADMIN", locale: locale as "en" | "pt" | "es" });
      showResult(res);
    });

  const patch = (id: string, p: { role?: Role; active?: boolean }) =>
    start(async () => {
      const res = await updateUser(id, p);
      if (res.ok) {
        toast.success(t("updated"));
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  return (
    <div className="grid gap-4">
      {!emailEnabled && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <MailWarning className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span>{t("emailOff")}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("inviteTitle")}</CardTitle>
          <CardDescription>{t("inviteHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-[1fr_1fr_180px_140px_auto] sm:items-end">
          <Field name="u-name" label={t("name")}>
            <Input id="u-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field name="u-email" label={t("email")}>
            <Input id="u-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field name="u-role" label={t("role")}>
            <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Role })}>
              <SelectTrigger id="u-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {tRole(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="u-locale" label={t("language")}>
            <Select value={form.locale} onValueChange={(v) => setForm({ ...form, locale: v as "en" | "pt" | "es" })}>
              <SelectTrigger id="u-locale" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="pt">Português</SelectItem>
                <SelectItem value="es">Español</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Button onClick={invite} disabled={pending || form.name.trim().length < 2 || !form.email.includes("@")}>
            {pending ? <Loader2 className="animate-spin" /> : <UserPlus />} {t("invite")}
          </Button>
          <p className="text-xs text-muted-foreground sm:col-span-5">{t("rolesHint")}</p>
        </CardContent>
      </Card>

      {link && (
        <div className="grid gap-2 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
          <p className="font-medium">{t("linkTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("linkHint")}</p>
          <div className="flex gap-2">
            <Input readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(link).catch(() => null);
                toast.success(t("copied"));
              }}
            >
              <Copy /> {t("copy")}
            </Button>
          </div>
        </div>
      )}

      <Card className="pb-0">
        <CardHeader>
          <CardTitle className="text-base">{t("listTitle")}</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("role")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("lastLogin")}</TableHead>
              <TableHead>{t("active")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => {
              const me = u.id === currentUserId;
              return (
                <TableRow key={u.id} className={u.active ? "" : "opacity-60"}>
                  <TableCell>
                    <span className="block font-medium">
                      {u.name} {me && <Badge variant="outline">{t("you")}</Badge>}
                    </span>
                    <span className="block text-xs text-muted-foreground">{u.email}</span>
                  </TableCell>
                  <TableCell>
                    {me ? (
                      tRole(u.role)
                    ) : (
                      <Select value={u.role} onValueChange={(v) => patch(u.id, { role: v as Role })} disabled={pending}>
                        <SelectTrigger size="sm" className="w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {tRole(r)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {u.lastLoginAt ? new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium", timeStyle: "short" }).format(new Date(u.lastLoginAt)) : t("never")}
                  </TableCell>
                  <TableCell>
                    <Switch checked={u.active} disabled={me || pending} onCheckedChange={(v) => patch(u.id, { active: v })} aria-label={t("active")} />
                  </TableCell>
                  <TableCell className="text-right">
                    {!me && u.active && (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => showResult(await resendPasswordLink(u.id)))}>
                        <Send /> {u.lastLoginAt ? t("sendReset") : t("resendInvite")}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
