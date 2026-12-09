import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { toTrailerDTO } from "@/server/queries/fleet";
import { deleteTrailer } from "@/server/actions/fleet";
import { PageHeader } from "@/components/shared/page-header";
import { TrailerForm } from "@/components/fleet/trailer-form";
import { DeleteButton } from "@/components/forms/delete-button";

export default async function EditTrailerPage({ params }: PageProps<"/fleet/trailers/[id]">) {
  const user = await requirePermission("fleet:write");
  const { id } = await params;
  const trailer = await db.trailer.findFirst({ where: { id, companyId: user.companyId } });
  if (!trailer) notFound();
  const t = await getTranslations("trailers");

  return (
    <>
      <PageHeader
        title={`${t("edit")} · ${trailer.unitNumber}`}
        actions={<DeleteButton action={deleteTrailer.bind(null, trailer.id)} redirectTo="/fleet/trailers" />}
      />
      <TrailerForm trailer={toTrailerDTO(trailer)} />
    </>
  );
}
