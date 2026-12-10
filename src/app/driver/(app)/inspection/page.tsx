import { requireDriver } from "@/server/driver/session";
import { getDriverContext, listDriverInspections } from "@/server/driver/queries";
import { InspectionTab } from "@/components/driver/inspection-tab";

export const metadata = { title: "DVIR" };

export default async function DriverInspectionPage() {
  const driver = await requireDriver();
  const [ctx, history] = await Promise.all([getDriverContext(driver), listDriverInspections(driver)]);
  return <InspectionTab truck={ctx.truck?.unitNumber ?? null} trailer={ctx.trailer?.unitNumber ?? null} history={history} />;
}
