import { requireDriver } from "@/server/driver/session";
import { getDriverContext, listDriverExpenses, listDriverLogs } from "@/server/driver/queries";
import { ExpensesTab } from "@/components/driver/expenses-tab";

export const metadata = { title: "Expenses" };

/** Manutenção por milhas depende do odômetro: pede de novo depois de 7 dias sem leitura. */
function isOdometerStale(updatedAt: Date | null) {
  return !updatedAt || Date.now() - updatedAt.getTime() > 7 * 86_400_000;
}

export default async function DriverExpensesPage() {
  const driver = await requireDriver();
  const [ctx, expenses, logs] = await Promise.all([getDriverContext(driver), listDriverExpenses(driver), listDriverLogs(driver)]);
  const odometerStale = !!ctx.truck && isOdometerStale(ctx.truck.odometerUpdatedAt);
  return <ExpensesTab truck={ctx.truck} expenses={expenses} logs={logs} odometerStale={odometerStale} />;
}
