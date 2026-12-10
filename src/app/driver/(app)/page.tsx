import { requireDriver } from "@/server/driver/session";
import { getDriverContext, listDayLoads } from "@/server/driver/queries";
import { ActiveRouteTab } from "@/components/driver/route-tab";

export const metadata = { title: "Route" };

export default async function DriverRoutePage() {
  const driver = await requireDriver();
  const [ctx, day] = await Promise.all([getDriverContext(driver), listDayLoads(driver)]);
  return <ActiveRouteTab route={ctx.route} day={day} />;
}
