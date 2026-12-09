import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { apiUser } from "@/server/api-auth";
import {
  ACCEPTED_MIME,
  MAX_RECEIPT_BYTES,
  StorageNotConfiguredError,
  belongsToCompany,
  createSignedUpload,
  deleteReceipt,
  downloadReceipt,
  uploadReceipt,
} from "@/server/receipts/storage";
import { scanReceipt, scannerEnabled, type ReceiptScan } from "@/server/receipts/scanner";

// Leitura por IA de PDF pode levar alguns segundos
export const maxDuration = 60;

const jsonBody = z.discriminatedUnion("action", [
  // 1º passo do upload direto: pede a URL assinada para o navegador enviar ao Storage
  z.object({ action: z.literal("sign"), mime: z.string(), size: z.number().int().positive() }),
  // 2º passo: arquivo já no Storage; o servidor só lê com IA (e anexa ao lançamento, se houver)
  z.object({ action: z.literal("process"), path: z.string(), mime: z.string(), name: z.string().max(200), scan: z.boolean(), transactionId: z.string().nullable() }),
]);

function fail(e: unknown, where: string) {
  if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  console.error(`[receipts/${where}]`, (e as Error).message);
  return NextResponse.json({ error: "upload_failed" }, { status: 502 });
}

/** Lê com IA (melhor esforço), anexa ao lançamento se pedido e monta a resposta. */
async function finish(companyId: string, file: { path: string; name: string; mime: string; bytes: () => Promise<Buffer> }, opts: { scan: boolean; transactionId: string | null }) {
  let scan: ReceiptScan | null = null;
  let scanError: string | null = null;
  if (opts.scan && scannerEnabled()) {
    try {
      scan = await scanReceipt({ bytes: await file.bytes(), mime: file.mime });
    } catch (e) {
      console.error("[receipts/scan]", (e as Error).message);
      scanError = "scan_failed";
    }
  }

  if (opts.transactionId) {
    const prev = await db.transaction.findFirst({ where: { id: opts.transactionId, companyId }, select: { receiptPath: true } });
    if (!prev) return NextResponse.json({ error: "not_found" }, { status: 404 });
    await db.transaction.update({
      where: { id: opts.transactionId },
      data: { receiptPath: file.path, receiptName: file.name.slice(0, 200), receiptMime: file.mime, receiptScan: scan ?? Prisma.DbNull },
    });
    if (prev.receiptPath && prev.receiptPath !== file.path) await deleteReceipt(prev.receiptPath).catch(() => null);
    revalidatePath("/finance/transactions");
  }

  return NextResponse.json({ path: file.path, name: file.name, mime: file.mime, scan, scanError, scanEnabled: scannerEnabled() });
}

/**
 * Upload de comprovante (imagem ou PDF até 10 MB) para o bucket privado "receipts".
 * - multipart/form-data: file, scan ("1" para ler com IA), transactionId (opcional);
 * - JSON { action: "sign" } / { action: "process" }: upload direto ao Storage para
 *   arquivos acima do limite de corpo da Vercel (~4,5 MB).
 * Resposta: { path, name, mime, scan, scanError, scanEnabled }.
 */
export async function POST(request: NextRequest) {
  const user = await apiUser("finance:write");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (request.headers.get("content-type")?.includes("application/json")) {
    const parsed = jsonBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
    const body = parsed.data;
    if (!ACCEPTED_MIME.includes(body.mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });

    if (body.action === "sign") {
      if (body.size > MAX_RECEIPT_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
      try {
        return NextResponse.json(await createSignedUpload(user.companyId, body.mime));
      } catch (e) {
        return fail(e, "sign");
      }
    }

    if (!belongsToCompany(body.path, user.companyId)) return NextResponse.json({ error: "invalid" }, { status: 400 });
    return finish(user.companyId, { path: body.path, name: body.name, mime: body.mime, bytes: () => downloadReceipt(body.path) }, body);
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "no_file" }, { status: 400 });
  if (file.size > MAX_RECEIPT_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  // Alguns celulares mandam o arquivo sem tipo: deduz PDF pela extensão
  const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!ACCEPTED_MIME.includes(mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });
  const transactionId = typeof form?.get("transactionId") === "string" ? (form.get("transactionId") as string) : null;

  const bytes = Buffer.from(await file.arrayBuffer());
  let path: string;
  try {
    path = await uploadReceipt(user.companyId, { bytes, mime });
  } catch (e) {
    return fail(e, "upload");
  }
  return finish(user.companyId, { path, name: file.name, mime, bytes: async () => bytes }, { scan: form?.get("scan") === "1", transactionId });
}
