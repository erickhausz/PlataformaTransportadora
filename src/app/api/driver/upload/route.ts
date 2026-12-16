import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { getDriverSession } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { ACCEPTED_MIME, StorageNotConfiguredError, uploadDocument, uploadReceipt } from "@/server/receipts/storage";
import { scanReceipts, scannerEnabled, type ReceiptScan } from "@/server/receipts/scanner";
import { NEVER_AUTO_APPROVE } from "@/lib/finance/auto-approve";

export const maxDuration = 60;

// O app comprime fotos antes de enviar; o limite real da Vercel é ~4,5 MB por requisição
const MAX_BYTES = 4.4 * 1024 * 1024;
const KINDS = ["receipt", "bol", "pod", "dvir"] as const;
type Kind = (typeof KINDS)[number];

/**
 * Uploads do app do motorista (multipart: file, kind e campos do tipo):
 * - receipt: recibo de gasto → lê com IA e cria DriverExpense "em análise" (paidBy obrigatório);
 * - bol / pod: documento da carga ativa → RouteDocument no bucket "documents";
 * - dvir: foto de defeito → devolve o caminho para anexar à inspeção.
 */
export async function POST(request: NextRequest) {
  const driver = await getDriverSession();
  if (!driver) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind") as Kind | null;
  if (!(file instanceof File) || !kind || !KINDS.includes(kind)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!ACCEPTED_MIME.includes(mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });
  if (kind === "dvir" && mime === "application/pdf") return NextResponse.json({ error: "bad_type" }, { status: 415 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const name = file.name.slice(0, 200) || `${kind}.${mime === "application/pdf" ? "pdf" : "jpg"}`;

  try {
    if (kind === "dvir") {
      const path = await uploadDocument(`${driver.companyId}/dvir`, { bytes, mime });
      return NextResponse.json({ path });
    }

    const ctx = await getDriverContext(driver);

    if (kind === "bol" || kind === "pod") {
      const routeId = String(form?.get("routeId") ?? "");
      if (!ctx.route || ctx.route.id !== routeId) return NextResponse.json({ error: "no_route" }, { status: 409 });
      const path = await uploadDocument(`${driver.companyId}/routes/${routeId}`, { bytes, mime });
      const doc = await db.routeDocument.create({
        data: { companyId: driver.companyId, routeId, driverId: driver.id, kind: kind === "bol" ? "BOL" : "POD", path, name, mime },
      });
      revalidatePath("/driver");
      revalidatePath(`/routes/${routeId}`);
      return NextResponse.json({ id: doc.id });
    }

    // Recibo de gasto
    const paidBy: "DRIVER" | "COMPANY_CARD" | null = form?.get("paidBy") === "DRIVER" ? "DRIVER" : form?.get("paidBy") === "COMPANY_CARD" ? "COMPANY_CARD" : null;
    if (!paidBy) return NextResponse.json({ error: "invalid" }, { status: 400 });
    const note = String(form?.get("note") ?? "").trim().slice(0, 500) || null;
    const path = await uploadReceipt(driver.companyId, { bytes, mime });

    // Uma foto pode ter várias notas (ex.: dois abastecimentos lado a lado): um gasto por nota,
    // todos com a mesma imagem anexada. Sem leitura da IA, vira um gasto só para preencher à mão.
    let scans: ReceiptScan[] = [];
    if (scannerEnabled()) {
      try {
        scans = (await scanReceipts({ bytes, mime })) ?? [];
      } catch (e) {
        console.error("[driver/receipt scan]", (e as Error).message);
      }
    }
    const company = await db.company.findUniqueOrThrow({
      where: { id: driver.companyId },
      select: { autoApproveSmallExpenses: true, autoApproveMaxAmount: true, autoApproveCategories: true, cards: { select: { last4: true } } },
    });

    const base = { companyId: driver.companyId, driverId: driver.id, truckId: ctx.truck?.id ?? null, routeId: ctx.route?.id ?? null, paidBy: paidBy as "DRIVER" | "COMPANY_CARD", note, receiptPath: path, receiptName: name, receiptMime: mime };
    const created: { id: string; autoApproved: boolean }[] = [];
    for (const scan of scans.length ? scans : [null]) {
      // Final do cartão que não bate com um cartão da empresa: sempre revisão humana
      // Fast-track exige final de cartão lido E igual a um cartão da empresa (recibo sem cartão não passa)
      const cardMismatch = !scan?.cardLast4 || !company.cards.some((c) => c.last4?.trim() === scan.cardLast4);
      if (scan && !cardMismatch && fastTrackEligible(scan, paidBy, company)) {
        const date = new Date(`${scan.date}T00:00:00Z`);
        const expense = await db.$transaction(async (tx) => {
          const t = await tx.transaction.create({
            data: {
              companyId: driver.companyId,
              type: "EXPENSE",
              category: scan.category,
              status: "CONFIRMED",
              date,
              dueDate: date,
              paidAt: date,
              amount: scan.totalAmount!,
              description: [scan.vendor, scan.summary].filter(Boolean).join(" · ") || scan.category,
              vendor: scan.vendor,
              channel: "CARD",
              truckId: base.truckId,
              driverId: driver.id,
              routeId: base.routeId,
              receiptPath: path,
              receiptName: name,
              receiptMime: mime,
              receiptScan: scan,
              autoApproved: true,
            },
          });
          return tx.driverExpense.create({
            data: { ...base, status: "APPROVED", scan, amount: scan.totalAmount, date, vendor: scan.vendor, category: scan.category, state: scan.state, reviewedAt: new Date(), transactionId: t.id, autoApproved: true },
          });
        });
        created.push({ id: expense.id, autoApproved: true });
        continue;
      }
      const expense = await db.driverExpense.create({
        data: {
          ...base,
          scan: scan ?? Prisma.DbNull,
          amount: scan?.totalAmount ?? null,
          date: scan?.date ? new Date(`${scan.date}T00:00:00Z`) : null,
          vendor: scan?.vendor ?? null,
          category: scan?.category ?? null,
          state: scan?.state ?? null,
          gallons: scan?.gallons ?? null,
          pricePerGallon: scan?.pricePerGallon ?? null,
        },
      });
      created.push({ id: expense.id, autoApproved: false });
    }

    revalidatePath("/driver/expenses");
    revalidatePath("/reconciliation");
    if (created.some((c) => c.autoApproved)) revalidatePath("/finance", "layout");
    return NextResponse.json({
      id: created[0].id,
      count: created.length,
      autoApproved: created.every((c) => c.autoApproved),
      scan: scans[0] ?? null,
    });
  } catch (e) {
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[driver/upload]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}

/**
 * Regras do fast-track (todas obrigatórias):
 * 1. auto-aprovação ligada na empresa; 2. pago no cartão da empresa (reembolso ao motorista
 * sempre passa por gente); 3. a IA leu valor e data com confiança alta; 4. categoria liberada
 * e fora das que sempre exigem revisão (diesel/IFTA, oficina, pneus); 5. valor até o limite.
 */
function fastTrackEligible(
  scan: ReceiptScan | null,
  paidBy: "DRIVER" | "COMPANY_CARD",
  company: { autoApproveSmallExpenses: boolean; autoApproveMaxAmount: Prisma.Decimal; autoApproveCategories: string[] },
) {
  if (!company.autoApproveSmallExpenses || paidBy !== "COMPANY_CARD" || !scan) return false;
  if (!scan.totalAmount || !scan.date || (scan.confidence ?? 0) < 0.8) return false;
  if (NEVER_AUTO_APPROVE.has(scan.category) || !company.autoApproveCategories.includes(scan.category)) return false;
  return scan.totalAmount <= Number(company.autoApproveMaxAmount);
}
