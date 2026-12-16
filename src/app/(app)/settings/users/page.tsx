import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { emailEnabled } from "@/server/email";
import { PageHeader } from "@/components/shared/page-header";
import { UsersAdmin } from "@/components/users/users-admin";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const user = await requirePermission("users:manage");
  const [t, users] = await Promise.all([
    getTranslations("users"),
    db.user.findMany({
      where: { companyId: user.companyId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      select: { id: true, name: true, email: true, role: true, active: true, lastLoginAt: true },
    }),
  ]);
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <UsersAdmin
        currentUserId={user.id}
        emailEnabled={emailEnabled()}
        users={users.map((u) => ({ ...u, lastLoginAt: u.lastLoginAt?.toISOString() ?? null }))}
      />
    </>
  );
}
