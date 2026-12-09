import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Handshake, Repeat } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listCustomers } from "@/server/queries/customers";
import { formatRate, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CustomerDialog } from "@/components/customers/customer-dialog";

export const metadata = { title: "Customers" };

export default async function CustomersPage() {
  const user = await requirePermission("routes:read");
  const [t, tc, customers] = await Promise.all([getTranslations("customers"), getTranslations("common"), listCustomers(user.companyId)]);
  const canWrite = can(user.role, "routes:write");
  const newButton = canWrite && <CustomerDialog />;

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} actions={newButton} />
      {customers.length === 0 ? (
        <EmptyState icon={Handshake} message={t("empty")} action={newButton} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {customers.map((c) => (
            <Link key={c.id} href={`/customers/${c.id}`} className="group">
              <Card className={cn("h-full transition-colors group-hover:border-primary/50", !c.active && "opacity-60")}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate">{c.name}</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t(`types.${c.type}`)} · {t("termsShort", { days: c.paymentTermsDays })}
                      {c.mcNumber && ` · MC ${c.mcNumber}`}
                    </p>
                  </div>
                  <Badge variant={c.activeLanes ? "secondary" : "outline"} className="shrink-0">
                    <Repeat /> {t("lanesCount", { count: c.activeLanes })}
                  </Badge>
                </CardHeader>
                <CardContent>
                  <p className="mb-1.5 text-xs text-muted-foreground">{t("last90")}</p>
                  <dl className="grid grid-cols-4 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("loads")}</dt>
                      <dd className="font-medium tabular-nums">{c.loads90}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("gross")}</dt>
                      <dd className="font-medium tabular-nums">{formatUsd(c.gross90)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("profit")}</dt>
                      <dd className={cn("font-medium tabular-nums", c.profit90 < 0 && "text-status-critical")}>{formatUsd(c.profit90)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">RPM</dt>
                      <dd className="font-medium tabular-nums">
                        {formatRate(c.rpm90)}
                        {tc("perMile")}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
