import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { countOfficeAlerts } from "@/server/queries/reconciliation";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // Contador do menu: gastos dos motoristas em análise + defeitos de DVIR sem solução
  const alerts = can(user.role, "fleet:read") ? await countOfficeAlerts(user.companyId, { finance: can(user.role, "finance:read") }) : 0;
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role, companyName: user.company.name }} badges={{ reconciliation: alerts }}>
      {children}
    </AppShell>
  );
}
