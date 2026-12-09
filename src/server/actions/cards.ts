"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/session";
import { statementFor } from "@/lib/finance/credit-card";
import { checkbox, formToObject, optionalNumber, optionalText, requiredText, runAction, zodFieldErrors, type ActionResult } from "@/server/action-utils";

const day = z.coerce.number().int().min(1, "validation.invalid").max(31, "validation.invalid");

const cardSchema = z.object({
  id: optionalText,
  name: requiredText,
  last4: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().regex(/^\d{4}$/, "validation.invalid").nullable()),
  closingDay: day,
  dueDay: day,
  creditLimit: optionalNumber,
  active: checkbox,
});

function revalidate() {
  revalidatePath("/finance", "layout");
  revalidatePath("/dashboard");
}

/**
 * Cria ou edita um cartão. Ao mudar fechamento/vencimento, as compras ainda em aberto
 * são realocadas nas faturas certas (o vencimento delas é recalculado).
 */
export async function saveCard(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = cardSchema.safeParse(formToObject(formData));
    if (!parsed.success) return { ok: false, error: "validation.invalid", fieldErrors: zodFieldErrors(parsed.error) };
    const { id, ...data } = parsed.data;

    if (!id) {
      await db.paymentCard.create({ data: { ...data, companyId: user.companyId } });
    } else {
      const before = await db.paymentCard.findFirst({ where: { id, companyId: user.companyId } });
      if (!before) return { ok: false, error: "validation.invalid" };
      await db.$transaction(async (tx) => {
        await tx.paymentCard.update({ where: { id }, data });
        if (before.closingDay !== data.closingDay || before.dueDay !== data.dueDay) {
          const open = await tx.transaction.findMany({ where: { cardId: id, paidAt: null }, select: { id: true, date: true } });
          for (const t of open) {
            const due = statementFor(t.date, data).dueDate;
            await tx.transaction.update({ where: { id: t.id }, data: { dueDate: new Date(`${due}T00:00:00Z`) } });
          }
        }
      });
    }
    revalidate();
    return { ok: true };
  });
}

/** Exclui o cartão; as compras continuam no financeiro, apenas sem vínculo de fatura. */
export async function deleteCard(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    await db.paymentCard.delete({ where: { id, companyId: user.companyId } });
    revalidate();
    return { ok: true };
  });
}

/** Paga a fatura: dá baixa em todas as compras em aberto do cartão com aquele vencimento. */
export async function payStatement(cardId: string, dueDate: string, paidAt: string): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) return { ok: false, error: "validation.invalid" };
    const card = await db.paymentCard.findFirst({ where: { id: cardId, companyId: user.companyId }, select: { id: true } });
    if (!card) return { ok: false, error: "validation.invalid" };
    const res = await db.transaction.updateMany({
      where: { cardId, dueDate: new Date(`${dueDate}T00:00:00Z`), paidAt: null, status: { not: "VOID" } },
      data: { paidAt: new Date(`${paidAt}T00:00:00Z`), status: "CONFIRMED" },
    });
    revalidate();
    return { ok: true, data: { count: res.count } };
  });
}
