import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Calculator, Mail, Phone, User } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listCustomers, listLanes } from "@/server/queries/customers";
import { listDrivers, listTrailers, listTrucks } from "@/server/queries/fleet";
import { deleteCustomer } from "@/server/actions/customers";
import { formatRate, formatUsd } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { DeleteButton } from "@/components/forms/delete-button";
import { CustomerDialog } from "@/components/customers/customer-dialog";
import { LanesList } from "@/components/customers/lanes-list";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("routes:read");
  const { id } = await params;
  const [t, tc, customers, lanes, trucks, trailers, drivers] = await Promise.all([
    getTranslations("customers"),
    getTranslations("common"),
    listCustomers(user.companyId),
    listLanes(user.companyId, { customerId: id }),
    listTrucks(user.companyId, { activeOnly: true }),
    listTrailers(user.companyId, { activeOnly: true }),
    listDrivers(user.companyId, { activeOnly: true }),
  ]);
  const customer = customers.find((c) => c.id === id);
  if (!customer) notFound();
  const canWrite = can(user.role, "routes:write");
  const weeklyGross = lanes.filter((l) => l.active).reduce((s, l) => s + l.grossRate * l.weekdays.length, 0);

  const stats = [
    { label: t("lanesActive"), value: String(customer.activeLanes) },
    { label: t("weeklyGross"), value: formatUsd(weeklyGross) },
    { label: `${t("loads")} (90d)`, value: String(customer.loads90) },
    { label: `${t("profit")} (90d)`, value: formatUsd(customer.profit90) },
    { label: "RPM (90d)", value: `${formatRate(customer.rpm90)}${tc("perMile")}` },
  ];

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
        <Link href="/customers">
          <ArrowLeft /> {t("title")}
        </Link>
      </Button>
      <PageHeader
        title={customer.name}
        description={`${t(`types.${customer.type}`)} · ${t("termsShort", { days: customer.paymentTermsDays })}${customer.mcNumber ? ` · MC ${customer.mcNumber}` : ""}`}
        actions={
          canWrite && (
            <div className="flex gap-2">
              <CustomerDialog customer={customer} />
              <DeleteButton action={deleteCustomer.bind(null, customer.id)} redirectTo="/customers" iconOnly />
            </div>
          )
        }
      />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stats.map((s) => (
            <Card key={s.label} className="py-4">
              <CardContent className="px-4">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-lg font-semibold tabular-nums">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        {(customer.contactName || customer.phone || customer.email) && (
          <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
            {customer.contactName && (
              <span className="flex items-center gap-1.5">
                <User className="size-4" /> {customer.contactName}
              </span>
            )}
            {customer.phone && (
              <a href={`tel:${customer.phone}`} className="flex items-center gap-1.5 hover:text-foreground">
                <Phone className="size-4" /> {customer.phone}
              </a>
            )}
            {customer.email && (
              <a href={`mailto:${customer.email}`} className="flex items-center gap-1.5 hover:text-foreground">
                <Mail className="size-4" /> {customer.email}
              </a>
            )}
          </div>
        )}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">{t("lanes")}</CardTitle>
              <CardDescription>{t("lanesHint")}</CardDescription>
            </div>
            {canWrite && lanes.length > 0 && (
              <Button variant="outline" size="sm" asChild>
                <Link href="/analyzer">
                  <Calculator /> {t("newLane")}
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <LanesList
              lanes={lanes}
              canWrite={canWrite}
              trucks={trucks.map((x) => ({ id: x.id, label: x.unitNumber }))}
              trailers={trailers.map((x) => ({ id: x.id, label: x.unitNumber }))}
              drivers={drivers.map((x) => ({ id: x.id, label: x.name }))}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
