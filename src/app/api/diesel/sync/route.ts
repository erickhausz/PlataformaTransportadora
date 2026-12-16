import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { EiaError, syncDieselFromEia } from "@/server/eia-diesel";

/**
 * Sincroniza o preço semanal do diesel com a EIA e devolve o último preço por região.
 * GET usa o cache (até 6 h sem consultar a EIA); POST força a consulta (escreve preços: exige quem altera cargas).
 */
async function handle(request: NextRequest, force: boolean) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { companyId: true, role: true, active: true } });
  if (!user || !user.active || !can(user.role, force ? "routes:write" : "routes:read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  try {
    const result = await syncDieselFromEia(user.companyId, { force });
    if (result.synced) {
      revalidatePath("/analyzer");
      revalidatePath("/settings");
    }
    return NextResponse.json(result);
  } catch (e) {
    const code = e instanceof EiaError ? e.code : "unavailable";
    if (!(e instanceof EiaError)) console.error("[diesel/sync]", (e as Error).message);
    return NextResponse.json({ error: code }, { status: code === "missing_key" ? 503 : 502 });
  }
}

export function GET(request: NextRequest) {
  return handle(request, false);
}

export function POST(request: NextRequest) {
  return handle(request, true);
}
