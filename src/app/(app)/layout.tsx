import { getCurrentUser } from "@/lib/session";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role, companyName: user.company.name }}>
      {children}
    </AppShell>
  );
}
