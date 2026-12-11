import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { apiUser } from "@/server/api-auth";
import { StorageNotConfiguredError, deleteDocuments, signedDocumentUrl, uploadDocument } from "@/server/receipts/storage";

// O react-pdf desenha só PNG e JPEG: o logo precisa ser um deles para sair nos PDFs
const LOGO_MIME = ["image/png", "image/jpeg"];
const MAX_BYTES = 2 * 1024 * 1024;

/** GET → URL assinada do logo atual (prévia nas configurações). */
export async function GET() {
  const user = await apiUser("settings:write");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const c = await db.company.findUnique({ where: { id: user.companyId }, select: { logoPath: true } });
  if (!c?.logoPath) return NextResponse.json({ url: null });
  return NextResponse.json({ url: await signedDocumentUrl(c.logoPath, 600).catch(() => null) });
}

/** POST multipart { file } → troca o logo da empresa usado na fatura, POD e acerto. */
export async function POST(request: NextRequest) {
  const user = await apiUser("settings:write");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (!LOGO_MIME.includes(file.type)) return NextResponse.json({ error: "bad_type" }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  try {
    const old = await db.company.findUnique({ where: { id: user.companyId }, select: { logoPath: true } });
    const path = await uploadDocument(`${user.companyId}/branding`, { bytes: Buffer.from(await file.arrayBuffer()), mime: file.type });
    await db.company.update({ where: { id: user.companyId }, data: { logoPath: path, logoMime: file.type } });
    if (old?.logoPath) await deleteDocuments([old.logoPath]).catch(() => null);
    revalidatePath("/settings");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[company/logo]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}
