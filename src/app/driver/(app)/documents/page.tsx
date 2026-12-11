import { requireDriver } from "@/server/driver/session";
import { getDriverContext, listGloveboxDocuments } from "@/server/driver/queries";
import { DocumentsTab } from "@/components/driver/documents-tab";
import { listComplianceItems } from "@/server/queries/compliance";

export const metadata = { title: "Documents" };

export default async function DriverDocumentsPage() {
  const driver = await requireDriver();
  const ctx = await getDriverContext(driver);
  const [docs, items] = await Promise.all([
    listGloveboxDocuments(driver.companyId, ctx.truck?.id ?? null, ctx.trailer?.id ?? null),
    listComplianceItems(driver.companyId),
  ]);
  // Só o que é do próprio motorista e do conjunto que ele dirige agora
  const compliance = items.filter(
    (i) => (i.kind === "driver" && i.id === driver.id) || (i.kind === "truck" && i.id === ctx.truck?.id) || (i.kind === "trailer" && i.id === ctx.trailer?.id),
  );
  return <DocumentsTab docs={docs} hasVehicle={!!ctx.truck} compliance={compliance} />;
}
