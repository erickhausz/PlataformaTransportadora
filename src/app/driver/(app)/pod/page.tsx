import { redirect } from "next/navigation";
import { requireDriver } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { PodForm } from "@/components/driver/pod-form";

export const metadata = { title: "POD" };

/** Tela de conclusão da entrega: só existe para a carga ativa ainda sem POD assinado. */
export default async function DriverPodPage() {
  const driver = await requireDriver();
  const ctx = await getDriverContext(driver);
  if (!ctx.route || ctx.route.podSigned) redirect("/driver");
  return <PodForm load={{ id: ctx.route.id, customer: ctx.route.customer, loadNumber: ctx.route.loadNumber, destination: ctx.route.destination }} />;
}
