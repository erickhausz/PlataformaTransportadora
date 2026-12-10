import { requireDriver } from "@/server/driver/session";
import { getDriverContext, listGloveboxDocuments } from "@/server/driver/queries";
import { DocumentsTab } from "@/components/driver/documents-tab";

export const metadata = { title: "Documents" };

export default async function DriverDocumentsPage() {
  const driver = await requireDriver();
  const ctx = await getDriverContext(driver);
  const docs = await listGloveboxDocuments(driver.companyId, ctx.truck?.id ?? null, ctx.trailer?.id ?? null);
  return <DocumentsTab docs={docs} hasVehicle={!!ctx.truck} />;
}
