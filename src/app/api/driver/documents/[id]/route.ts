import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getDriverSession } from "@/server/driver/session";
import { getDriverContext } from "@/server/driver/queries";
import { downloadDocument, signedDocumentUrl } from "@/server/receipts/storage";

// Acima disso a resposta passaria do limite da Vercel (~4,5 MB): redireciona para a URL assinada
const STREAM_LIMIT = 4 * 1024 * 1024;

/**
 * Arquivo de um documento do porta-luvas (ou BOL/POD da carga ativa), servido pela mesma
 * origem do app: assim o Service Worker consegue guardar em cache e mostrar sem internet
 * numa balança ou fiscalização do DOT. Só o motorista do veículo/carga acessa.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const driver = await getDriverSession();
  if (!driver) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const ctx = await getDriverContext(driver);

  let file: { path: string; mime: string; name: string } | null = null;
  if (request.nextUrl.searchParams.get("kind") === "route") {
    const doc = ctx.route ? await db.routeDocument.findFirst({ where: { id, routeId: ctx.route.id, kind: { in: ["BOL", "POD", "OTHER"] } } }) : null;
    if (doc) file = doc;
  } else {
    const doc = await db.vehicleDocument.findFirst({
      where: {
        id,
        companyId: driver.companyId,
        active: true,
        OR: [...(ctx.truck ? [{ truckId: ctx.truck.id }] : []), ...(ctx.trailer ? [{ trailerId: ctx.trailer.id }] : [])],
      },
    });
    if (doc) file = doc;
  }
  if (!file) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const bytes = await downloadDocument(file.path);
    if (bytes.length > STREAM_LIMIT) return NextResponse.redirect(await signedDocumentUrl(file.path, 600));
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
        // Privado: só o navegador do motorista guarda; o SW mantém a cópia offline
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (e) {
    console.error("[driver/documents]", (e as Error).message);
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
