import Link from "next/link";
import { notFound } from "next/navigation";
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { toTruckDTO } from "@/server/queries/fleet";
import { deleteTruck } from "@/server/actions/fleet";
import { PageHeader } from "@/components/shared/page-header";
import { TruckForm } from "@/components/fleet/truck-form";
import { DeleteButton } from "@/components/forms/delete-button";

export default async function EditTruckPage({ params }: PageProps<"/fleet/trucks/[id]">) {
  const user = await requirePermission("fleet:write");
  const { id } = await params;
  const truck = await db.truck.findFirst({ where: { id, companyId: user.companyId } });
  if (!truck) notFound();
  const [t, tn] = await Promise.all([getTranslations("trucks"), getTranslations("nav")]);

  return (
    <>
      <PageHeader
        title={`${t("edit")} · ${truck.unitNumber}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/maintenance/${truck.id}`}>
                <Wrench /> {tn("maintenance")}
              </Link>
            </Button>
            <DeleteButton action={deleteTruck.bind(null, truck.id)} redirectTo="/fleet/trucks" />
          </>
        }
      />
      <TruckForm truck={toTruckDTO(truck)} />
    </>
  );
}
