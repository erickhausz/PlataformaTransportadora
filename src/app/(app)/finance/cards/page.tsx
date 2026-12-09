import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getCardsView } from "@/server/queries/cards";
import { PageHeader } from "@/components/shared/page-header";
import { CardsBoard } from "@/components/finance/cards-board";

export const metadata = { title: "Credit cards" };

export default async function CardsPage() {
  const user = await requirePermission("finance:read");
  const [t, cards] = await Promise.all([getTranslations("cards"), getCardsView(user.companyId)]);
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <CardsBoard cards={cards} canWrite={can(user.role, "finance:write")} today={new Date().toISOString().slice(0, 10)} />
    </>
  );
}
