import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { toDriverDTO } from "@/server/queries/fleet";
import { deleteDriver } from "@/server/actions/fleet";
import { PageHeader } from "@/components/shared/page-header";
import { DriverForm } from "@/components/fleet/driver-form";
import { DriverAccessCard } from "@/components/fleet/driver-access-card";
import { DeleteButton } from "@/components/forms/delete-button";

export default async function EditDriverPage({ params }: PageProps<"/fleet/drivers/[id]">) {
  const user = await requirePermission("fleet:write");
  const { id } = await params;
  const [driver, trucks, t] = await Promise.all([
    db.driver.findFirst({ where: { id, companyId: user.companyId } }),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
    getTranslations("drivers"),
  ]);
  if (!driver) notFound();

  return (
    <>
      <PageHeader
        title={`${t("edit")} · ${driver.firstName} ${driver.lastName}`}
        actions={<DeleteButton action={deleteDriver.bind(null, driver.id)} redirectTo="/fleet/drivers" />}
      />
      <div className="grid gap-4">
        <DriverForm driver={toDriverDTO(driver)} trucks={trucks} />
        <DriverAccessCard
          driverId={driver.id}
          companyId={user.companyId}
          appUrl={process.env.DRIVER_APP_URL?.replace(/\/$/, "") || null}
          hasPin={!!driver.pinHash}
          token={driver.accessToken}
          lastLoginAt={driver.lastLoginAt?.toISOString() ?? null}
        />
      </div>
    </>
  );
}
