import { NextResponse } from "next/server";
import { getDriverSession } from "@/server/driver/session";

export const dynamic = "force-dynamic";

/**
 * Verificação periódica do app do motorista:
 * - version: versão publicada no servidor (o app instalado compara com a dele);
 * - authorized: falso quando a sessão expirou ou o motorista foi desativado.
 */
export async function GET() {
  const driver = await getDriverSession();
  return NextResponse.json(
    { version: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev", authorized: !!driver },
    { headers: { "Cache-Control": "no-store" } },
  );
}
