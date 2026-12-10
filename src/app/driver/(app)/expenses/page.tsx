import { requireDriver } from "@/server/driver/session";
import { getDriverContext, listDriverExpenses, listDriverLogs } from "@/server/driver/queries";
import { ExpensesTab } from "@/components/driver/expenses-tab";

export const metadata = { title: "Expenses" };

export default async function DriverExpensesPage() {
  const driver = await requireDriver();
  const [ctx, expenses, logs] = await Promise.all([getDriverContext(driver), listDriverExpenses(driver), listDriverLogs(driver)]);
  return <ExpensesTab truck={ctx.truck} expenses={expenses} logs={logs} />;
}
