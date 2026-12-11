import { NextResponse, type NextRequest } from "next/server";
import { apiUser } from "@/server/api-auth";
import { ACCEPTED_MIME, StorageNotConfiguredError, uploadDocument } from "@/server/receipts/storage";
import { scanRateCon } from "@/server/rate-con/scanner";
import { scannerEnabled } from "@/server/receipts/scanner";
import { lookupCity } from "@/server/geo/city-lookup";

export const maxDuration = 60;
const MAX_BYTES = 4.4 * 1024 * 1024;

/**
 * POST multipart { file }: guarda o Rate Con original em documents/{companyId}/rate-cons/ e
 * devolve os dados lidos pela IA para a revisão na calculadora. A carga só é criada quando
 * o usuário salva; o caminho do arquivo segue junto e vira o anexo RATE_CON da carga.
 */
export async function POST(request: NextRequest) {
  const user = await apiUser("routes:write");
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!ACCEPTED_MIME.includes(mime)) return NextResponse.json({ error: "bad_type" }, { status: 415 });

  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    const path = await uploadDocument(`${user.companyId}/rate-cons`, { bytes, mime });
    let scan = null;
    let scanError = false;
    if (scannerEnabled()) {
      try {
        scan = await scanRateCon({ bytes, mime });
      } catch (e) {
        scanError = true;
        console.error("[rate-con scan]", (e as Error).message);
      }
    }
    const pickup = scan ? lookupCity(scan.pickup.city, scan.pickup.state, { zip: scan.pickup.zip, detail: scan.pickup.address }) : null;
    const delivery = scan ? lookupCity(scan.delivery.city, scan.delivery.state, { zip: scan.delivery.zip, detail: scan.delivery.address }) : null;
    return NextResponse.json({
      file: { path, name: file.name.slice(0, 200) || "rate-con.pdf", mime },
      scan,
      pickup,
      delivery,
      aiEnabled: scannerEnabled(),
      scanError,
    });
  } catch (e) {
    if (e instanceof StorageNotConfiguredError) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
    console.error("[rate-con upload]", (e as Error).message);
    return NextResponse.json({ error: "upload_failed" }, { status: 502 });
  }
}
