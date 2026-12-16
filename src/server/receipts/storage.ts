import "server-only";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Comprovantes ficam no Supabase Storage, bucket privado "receipts", com a chave secreta
 * (service role) usada só no servidor. O navegador nunca acessa o bucket direto: vê o
 * arquivo por URL assinada e temporária.
 */
export const RECEIPTS_BUCKET = "receipts";
/** Documentos operacionais: BOL/POD das cargas, fotos do DVIR e porta-luvas digital dos veículos */
export const DOCUMENTS_BUCKET = "documents";
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
// Link assinado só para ver/baixar na hora: 10 min (quem tiver o link acessa enquanto vale)
export const SIGNED_URL_SECONDS = 10 * 60;

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};
export const ACCEPTED_MIME = Object.keys(EXT_BY_MIME);

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("storage_not_configured");
  }
}

let client: SupabaseClient | null = null;
const readyBuckets = new Set<string>();

function storage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new StorageNotConfiguredError();
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/** Cria o bucket privado na primeira vez (idempotente). */
async function ensureBucket(sb: SupabaseClient, bucket = RECEIPTS_BUCKET) {
  if (readyBuckets.has(bucket)) return;
  const { data } = await sb.storage.getBucket(bucket);
  if (!data) {
    const { error } = await sb.storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: MAX_RECEIPT_BYTES,
      allowedMimeTypes: ACCEPTED_MIME,
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  readyBuckets.add(bucket);
}

export const extensionFor = (mime: string) => EXT_BY_MIME[mime] ?? "bin";

/** Upload genérico para o bucket de documentos, no caminho informado (já com a pasta da empresa). */
export async function uploadDocument(folder: string, file: { bytes: Buffer; mime: string }) {
  const sb = storage();
  await ensureBucket(sb, DOCUMENTS_BUCKET);
  const path = `${folder}/${randomUUID()}.${extensionFor(file.mime)}`;
  const { error } = await sb.storage.from(DOCUMENTS_BUCKET).upload(path, file.bytes, { contentType: file.mime, upsert: false });
  if (error) throw error;
  return path;
}

export async function signedDocumentUrl(path: string, seconds = SIGNED_URL_SECONDS, download?: string) {
  const { data, error } = await storage()
    .storage.from(DOCUMENTS_BUCKET)
    .createSignedUrl(path, seconds, download ? { download } : undefined);
  if (error || !data) throw error ?? new Error("signed_url_failed");
  return data.signedUrl;
}

export async function downloadDocument(path: string) {
  const { data, error } = await storage().storage.from(DOCUMENTS_BUCKET).download(path);
  if (error || !data) throw error ?? new Error("download_failed");
  return Buffer.from(await data.arrayBuffer());
}

export async function deleteDocuments(paths: string[]) {
  if (paths.length) await storage().storage.from(DOCUMENTS_BUCKET).remove(paths);
}

function newPath(companyId: string, mime: string) {
  const now = new Date();
  return `${companyId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${EXT_BY_MIME[mime] ?? "bin"}`;
}

/** Sobe o arquivo em {companyId}/{ano}/{mês}/{uuid}.{ext} e devolve o caminho no bucket. */
export async function uploadReceipt(companyId: string, file: { bytes: Buffer; mime: string }) {
  const sb = storage();
  await ensureBucket(sb);
  const path = newPath(companyId, file.mime);
  const { error } = await sb.storage.from(RECEIPTS_BUCKET).upload(path, file.bytes, { contentType: file.mime, upsert: false });
  if (error) throw error;
  return path;
}

/**
 * Upload direto do navegador ao Storage (arquivos grandes): a Vercel limita o corpo das
 * requisições a ~4,5 MB, então o arquivo não passa pelo servidor. Devolve a URL assinada.
 */
export async function createSignedUpload(companyId: string, mime: string) {
  const sb = storage();
  await ensureBucket(sb);
  const path = newPath(companyId, mime);
  const { data, error } = await sb.storage.from(RECEIPTS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("signed_upload_failed");
  return { path, signedUrl: data.signedUrl, token: data.token };
}

/** Baixa o arquivo do bucket (para a leitura por IA depois do upload direto). */
export async function downloadReceipt(path: string) {
  const { data, error } = await storage().storage.from(RECEIPTS_BUCKET).download(path);
  if (error || !data) throw error ?? new Error("download_failed");
  return Buffer.from(await data.arrayBuffer());
}

/** URL assinada temporária para ver ou baixar o comprovante. */
export async function signedReceiptUrl(path: string, { download, seconds = SIGNED_URL_SECONDS }: { download?: string; seconds?: number } = {}) {
  const { data, error } = await storage()
    .storage.from(RECEIPTS_BUCKET)
    .createSignedUrl(path, seconds, download ? { download } : undefined);
  if (error || !data) throw error ?? new Error("signed_url_failed");
  return data.signedUrl;
}

/** Apaga o comprovante só se nenhum outro lançamento ou gasto do motorista ainda aponta para ele. */
export async function deleteReceipt(path: string) {
  const { db } = await import("@/lib/db");
  const [tx, exp] = await Promise.all([db.transaction.count({ where: { receiptPath: path } }), db.driverExpense.count({ where: { receiptPath: path } })]);
  if (tx + exp > 0) return;
  await storage().storage.from(RECEIPTS_BUCKET).remove([path]);
}

/** O caminho precisa estar na pasta da empresa: impede vincular arquivo de outra empresa. */
export const belongsToCompany = (path: string, companyId: string) => path.startsWith(`${companyId}/`) && !path.includes("..");
