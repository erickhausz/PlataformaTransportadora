import { requireDriver } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { ActiveRouteTab } from "@/components/driver/route-tab";

export const metadata = { title: "Route" };

export default async function DriverRoutePage() {
  const driver = await requireDriver();
  const ctx = await getDriverContext(driver);
  return <ActiveRouteTab route={ctx.route} />;
}
