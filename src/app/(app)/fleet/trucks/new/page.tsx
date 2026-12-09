import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { PageHeader } from "@/components/shared/page-header";
import { TruckForm } from "@/components/fleet/truck-form";

export default async function NewTruckPage() {
  await requirePermission("fleet:write");
  const t = await getTranslations("trucks");
  return (
    <>
      <PageHeader title={t("new")} />
      <TruckForm />
    </>
  );
}
