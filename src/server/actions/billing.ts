"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { assertPermission } from "@/lib/session";
import { runAction, type ActionResult } from "@/server/action-utils";
import { applyRouteStatus } from "@/server/routes/status";
import { deleteDocuments, uploadDocument } from "@/server/receipts/storage";
import { laneOf, nextNumber } from "@/server/billing/common";
import { renderInvoicePdf } from "@/server/billing/render";
import { buildSettlementPreview, type SettlementPreview } from "@/server/billing/settlement-calc";
import type { InvoiceLine } from "@/server/billing/invoice-document";
import type { Prisma, TransactionCategory } from "@/generated/prisma/client";

const r2 = (n: number) => Math.round(n * 100) / 100;
const addDays = (d: Date, days: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days));
const today = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

function revalidateBilling(routeId?: string) {
  if (routeId) revalidatePath(`/routes/${routeId}`);
  revalidatePath("/routes");
  revalidatePath("/finance", "layout");
  revalidatePath("/dashboard");
}

// ─── Freight Invoice ────────────────────────────────────────────

const money = z.coerce.number().min(0).max(1_000_000).default(0);
const invoiceSchema = z.object({
  detention: money,
  lumper: money,
  layover: money,
  other: money,
  otherDescription: z.string().trim().max(120).nullable().default(null),
  termsDays: z.coerce.number().int().min(0).max(120).nullable().default(null),
  notes: z.string().trim().max(500).nullable().default(null),
});

// Categoria da receita de cada adicional (layover entra junto com detention no DRE)
const LINE_CATEGORY: Record<Exclude<InvoiceLine["code"], "FREIGHT">, TransactionCategory> = {
  DETENTION: "DETENTION_REVENUE",
  LAYOVER: "DETENTION_REVENUE",
  LUMPER: "LUMPER_REIMBURSEMENT",
  OTHER: "OTHER_INCOME",
};

/**
 * Gera a Freight Invoice de uma carga entregue (exige POD). Congela as linhas, numera
 * (INV-AAAA-NNN), marca a carga como faturada e lança o contas a receber: a receita do frete
 * passa a ser realizada com a referência e o vencimento da fatura, e cada adicional
 * aprovado (detention, lumper, layover) vira uma receita em aberto.
 */
export async function generateInvoice(routeId: string, input: z.input<typeof invoiceSchema>): Promise<ActionResult<{ id: string; number: string }>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = invoiceSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const d = parsed.data;

    const route = await db.route.findFirst({
      where: { id: routeId, companyId: user.companyId },
      include: { customer: true, invoice: { select: { id: true } }, podSignature: { select: { id: true } }, documents: { where: { kind: "POD" }, select: { id: true } } },
    });
    if (!route) return { ok: false, error: "validation.invalid" };
    if (route.invoice) return { ok: false, error: "loadDocs.alreadyInvoiced" };
    if (!route.podSignature && route.documents.length === 0) return { ok: false, error: "loadDocs.needPod" };
    if (!["DELIVERED", "INVOICED", "PAID"].includes(route.status)) return { ok: false, error: "loadDocs.notDelivered" };

    const lines: InvoiceLine[] = [
      { code: "FREIGHT", description: route.loadNumber ? `Load #${route.loadNumber}` : null, amount: r2(num(route.grossRate)) },
      { code: "DETENTION", description: null, amount: r2(d.detention) },
      { code: "LUMPER", description: null, amount: r2(d.lumper) },
      { code: "LAYOVER", description: null, amount: r2(d.layover) },
      { code: "OTHER", description: d.otherDescription, amount: r2(d.other) },
    ].filter((l) => l.amount > 0) as InvoiceLine[];
    const total = r2(lines.reduce((s, l) => s + l.amount, 0));
    const termsDays = d.termsDays ?? route.customer?.paymentTermsDays ?? 30;
    const issuedAt = today();
    const dueDate = addDays(issuedAt, termsDays);
    const billToInfo = route.customer ? [route.customer.contactName, route.customer.email, route.customer.phone, route.customer.mcNumber && `MC ${route.customer.mcNumber}`].filter(Boolean).join(" · ") || null : null;

    // Faturar confirma os lançamentos previstos da carga (e os cria, se ainda não existirem)
    const status = await applyRouteStatus(user.companyId, routeId, route.status === "PAID" ? "PAID" : "INVOICED", user.id);
    if (!status.ok) return status;

    const invoice = await db.$transaction(async (tx) => {
      const number = await nextNumber(tx, user.companyId, "invoice");
      const inv = await tx.invoice.create({
        data: {
          companyId: user.companyId,
          routeId,
          number,
          issuedAt,
          dueDate,
          termsDays,
          billToName: route.customer?.name ?? route.brokerName ?? "—",
          billToInfo,
          lines: lines as unknown as Prisma.InputJsonValue,
          total,
          notes: d.notes,
          createdById: user.id,
        },
      });
      // Receita do frete: referência e vencimento passam a ser os da fatura (contas a receber)
      await tx.transaction.updateMany({
        where: { routeId, type: "INCOME", category: "FREIGHT_REVENUE", status: { not: "VOID" } },
        data: { reference: number, dueDate, status: "CONFIRMED" },
      });
      const lane = laneOf(route);
      const extras = lines.filter((l) => l.code !== "FREIGHT");
      if (extras.length) {
        await tx.transaction.createMany({
          data: extras.map((l) => ({
            companyId: user.companyId,
            type: "INCOME" as const,
            category: LINE_CATEGORY[l.code as Exclude<InvoiceLine["code"], "FREIGHT">],
            status: "CONFIRMED" as const,
            date: route.deliveryDate ?? issuedAt,
            dueDate,
            amount: l.amount,
            description: `${l.code === "OTHER" ? (l.description ?? "Other") : l.code[0] + l.code.slice(1).toLowerCase()} · ${lane} · ${number}`,
            vendor: route.customer?.name ?? route.brokerName,
            reference: number,
            channel: num(route.factoringFeePct) > 0 ? ("FACTORING" as const) : ("DIRECT" as const),
            routeId,
            truckId: route.truckId,
            trailerId: route.trailerId,
            createdById: user.id,
          })),
        });
      }
      return inv;
    });

    // PDF guardado na carga (em inglês, padrão do broker/factoring). Falha aqui não desfaz a fatura:
    // o PDF é sempre gerado de novo a partir dos dados ao baixar.
    try {
      const rendered = await renderInvoicePdf(user.companyId, invoice.id, "en");
      if (rendered) {
        const path = await uploadDocument(`${user.companyId}/routes/${routeId}`, { bytes: Buffer.from(rendered.pdf), mime: "application/pdf" });
        const doc = await db.routeDocument.create({ data: { companyId: user.companyId, routeId, kind: "INVOICE", path, name: `${invoice.number}.pdf`, mime: "application/pdf" } });
        await db.invoice.update({ where: { id: invoice.id }, data: { documentId: doc.id } });
      }
    } catch (e) {
      console.error("[invoice pdf]", (e as Error).message);
    }

    revalidateBilling(routeId);
    return { ok: true, data: { id: invoice.id, number: invoice.number } };
  });
}

/**
 * Cancela a fatura para corrigir e emitir de novo: remove os adicionais lançados por ela
 * (se ainda não recebidos), tira a referência da receita do frete e volta a carga para entregue.
 * O número cancelado não é reaproveitado (a sequência só avança).
 */
export async function deleteInvoice(invoiceId: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const inv = await db.invoice.findFirst({ where: { id: invoiceId, companyId: user.companyId } });
    if (!inv) return { ok: false, error: "validation.invalid" };
    const received = await db.transaction.count({ where: { routeId: inv.routeId, reference: inv.number, paidAt: { not: null } } });
    if (received) return { ok: false, error: "loadDocs.invoicePaid" };
    const doc = inv.documentId ? await db.routeDocument.findUnique({ where: { id: inv.documentId } }) : null;
    await db.$transaction([
      db.transaction.deleteMany({ where: { routeId: inv.routeId, reference: inv.number, category: { not: "FREIGHT_REVENUE" } } }),
      db.transaction.updateMany({ where: { routeId: inv.routeId, reference: inv.number, category: "FREIGHT_REVENUE" }, data: { reference: null } }),
      db.invoice.delete({ where: { id: inv.id } }),
      ...(doc ? [db.routeDocument.delete({ where: { id: doc.id } })] : []),
      db.route.update({ where: { id: inv.routeId }, data: { status: "DELIVERED" } }),
    ]);
    if (doc) await deleteDocuments([doc.path]).catch(() => null);
    revalidateBilling(inv.routeId);
    return { ok: true };
  });
}

/** Remove um documento anexado à carga (o POD digital assinado e a fatura não saem por aqui). */
export async function deleteRouteDocument(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertPermission("routes:write");
    const doc = await db.routeDocument.findFirst({ where: { id, companyId: user.companyId } });
    if (!doc) return { ok: false, error: "validation.invalid" };
    const locked = doc.kind === "INVOICE" || (await db.podSignature.count({ where: { documentId: doc.id } })) > 0;
    if (locked) return { ok: false, error: "loadDocs.locked" };
    await db.routeDocument.delete({ where: { id } });
    await deleteDocuments([doc.path]).catch(() => null);
    revalidatePath(`/routes/${doc.routeId}`);
    revalidatePath("/driver");
    return { ok: true };
  });
}

// ─── Driver Settlement ──────────────────────────────────────────

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const periodSchema = z.object({ driverId: z.string().min(1), start: day, end: day }).refine((p) => p.start <= p.end, { path: ["end"] });

export async function previewSettlement(input: z.input<typeof periodSchema>): Promise<ActionResult<SettlementPreview>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = periodSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation.invalid" };
    const preview = await buildSettlementPreview(user.companyId, parsed.data.driverId, parsed.data.start, parsed.data.end);
    return preview ? { ok: true, data: preview } : { ok: false, error: "validation.invalid" };
  });
}

const closeSchema = z.object({
  driverId: z.string().min(1),
  start: day,
  end: day,
  paidAt: day,
  notes: z.string().trim().max(500).nullable().default(null),
  deductions: z.array(z.object({ description: z.string().trim().min(1).max(120), amount: z.coerce.number().positive().max(1_000_000) })).max(30).default([]),
});

/**
 * Fecha o acerto: recalcula no servidor (o cliente só manda período e deduções), congela o
 * demonstrativo e registra o caixa:
 * - comissão de cada carga: o lançamento DRIVER_PAYROLL da carga passa a ter o valor do acerto e é pago;
 * - reembolsos: as despesas pagas pelo motorista (em aberto) são baixadas como pagas;
 * - deduções (adiantamento, seguro, aluguel de trailer, combustível do owner-operator) entram como
 *   receita recuperada do motorista, de modo que o caixa líquido = valor depositado.
 */
export async function closeSettlement(input: z.input<typeof closeSchema>): Promise<ActionResult<{ id: string; number: string }>> {
  return runAction(async () => {
    const user = await assertPermission("finance:write");
    const parsed = closeSchema.safeParse(input);
    if (!parsed.success || parsed.data.start > parsed.data.end) return { ok: false, error: "validation.invalid" };
    const d = parsed.data;
    const preview = await buildSettlementPreview(user.companyId, d.driverId, d.start, d.end);
    if (!preview) return { ok: false, error: "validation.invalid" };
    if (!preview.loads.length && !preview.reimbursements.length) return { ok: false, error: "settlements.nothingToPay" };

    const deductions = d.deductions.map((x) => ({ description: x.description, amount: r2(x.amount) }));
    const deductionTotal = r2(deductions.reduce((s, x) => s + x.amount, 0));
    const netPay = r2(preview.earnings + preview.reimbursementTotal - deductionTotal);
    if (netPay < 0) return { ok: false, error: "settlements.negative" };
    const paidAt = new Date(`${d.paidAt}T00:00:00Z`);

    const settlement = await db.$transaction(async (tx) => {
      // Corrida com outro fechamento: tudo precisa continuar livre dentro da transação
      const taken =
        (await tx.route.count({ where: { id: { in: preview.loads.map((l) => l.routeId) }, settlementId: { not: null } } })) +
        (await tx.driverExpense.count({ where: { id: { in: preview.reimbursements.map((r) => r.expenseId) }, settlementId: { not: null } } }));
      if (taken) throw new Error("settlement_conflict");

      const number = await nextNumber(tx, user.companyId, "settlement");
      const s = await tx.driverSettlement.create({
        data: {
          companyId: user.companyId,
          driverId: d.driverId,
          number,
          periodStart: new Date(`${d.start}T00:00:00Z`),
          periodEnd: new Date(`${d.end}T00:00:00Z`),
          details: { loads: preview.loads, reimbursements: preview.reimbursements, deductions, payBasis: preview.driver.payBasis } as unknown as Prisma.InputJsonValue,
          earnings: preview.earnings,
          reimbursements: preview.reimbursementTotal,
          deductions: deductionTotal,
          netPay,
          paidAt,
          notes: d.notes,
          createdById: user.id,
        },
      });

      // Reserva atômica: só marca o que ainda está livre; se outro fechamento pegou antes, desfaz tudo
      const claimedRoutes = await tx.route.updateMany({ where: { id: { in: preview.loads.map((l) => l.routeId) }, settlementId: null }, data: { settlementId: s.id } });
      if (claimedRoutes.count !== preview.loads.length) throw new Error("settlement_conflict");
      if (preview.reimbursements.length) {
        const claimedExp = await tx.driverExpense.updateMany({ where: { id: { in: preview.reimbursements.map((r) => r.expenseId) }, settlementId: null }, data: { settlementId: s.id } });
        if (claimedExp.count !== preview.reimbursements.length) throw new Error("settlement_conflict");
      }
      for (const l of preview.loads) {
        const data = { amount: l.amount, status: "CONFIRMED" as const, paidAt, reference: number, channel: "ACH" as const, driverId: d.driverId };
        if (l.payrollTxId) await tx.transaction.update({ where: { id: l.payrollTxId }, data });
        else {
          const r = await tx.route.findUniqueOrThrow({ where: { id: l.routeId } });
          if (l.amount > 0)
            await tx.transaction.create({
              data: {
                ...data,
                companyId: user.companyId,
                type: "EXPENSE",
                category: "DRIVER_PAYROLL",
                date: r.deliveryDate ?? r.pickupDate ?? paidAt,
                dueDate: paidAt,
                description: `Driver pay · ${l.lane}`,
                routeId: r.id,
                truckId: r.truckId,
                trailerId: r.trailerId,
                createdById: user.id,
              },
            });
        }
      }
      if (preview.reimbursements.length) {
        const txIds = preview.reimbursements.map((r) => r.transactionId).filter((x): x is string => !!x);
        await tx.transaction.updateMany({ where: { id: { in: txIds } }, data: { paidAt, channel: "ACH" } });
      }
      if (deductions.length) {
        await tx.transaction.createMany({
          data: deductions.map((x) => ({
            companyId: user.companyId,
            type: "INCOME" as const,
            category: "OTHER_INCOME" as const,
            status: "CONFIRMED" as const,
            date: paidAt,
            paidAt,
            dueDate: paidAt,
            amount: x.amount,
            description: `Settlement deduction · ${x.description} · ${preview.driver.name}`,
            reference: number,
            driverId: d.driverId,
            createdById: user.id,
          })),
        });
      }
      return s;
    });

    revalidatePath("/finance/settlements");
    revalidateBilling();
    revalidatePath("/reconciliation");
    return { ok: true, data: { id: settlement.id, number: settlement.number } };
  });
}
