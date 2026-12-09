import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { PageHeader } from "@/components/shared/page-header";
import { TrailerForm } from "@/components/fleet/trailer-form";

export default async function NewTrailerPage() {
  await requirePermission("fleet:write");
  const t = await getTranslations("trailers");
  return (
    <>
      <PageHeader title={t("new")} />
      <TrailerForm />
    </>
  );
}
