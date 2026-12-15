import { redirect } from "next/navigation";
import { requireDriver } from "@/server/driver/session";
import { FEATURES } from "@/lib/features";
import { getDriverContext, listDayLoads } from "@/server/driver/queries";
import { ActiveRouteTab } from "@/components/driver/route-tab";

export const metadata = { title: "Route" };

export default async function DriverRoutePage() {
  const driver = await requireDriver();
  // Sem o módulo de cargas, o app do motorista abre direto em Gastos
  if (!FEATURES.loads) redirect("/driver/expenses");
  const [ctx, day] = await Promise.all([getDriverContext(driver), listDayLoads(driver)]);
  return <ActiveRouteTab route={ctx.route} day={day} />;
}
