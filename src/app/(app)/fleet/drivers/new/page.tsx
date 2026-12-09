import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/shared/page-header";
import { DriverForm } from "@/components/fleet/driver-form";

export default async function NewDriverPage() {
  const user = await requirePermission("fleet:write");
  const [t, trucks] = await Promise.all([
    getTranslations("drivers"),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title={t("new")} />
      <DriverForm trucks={trucks} />
    </>
  );
}
