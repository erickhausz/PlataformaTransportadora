import { NextResponse, type NextRequest } from "next/server";
import { clearDriverSession } from "@/server/driver/session";

/**
 * Sair do app do motorista. Além de apagar o cookie, manda o navegador limpar o cache
 * (Clear-Site-Data): num celular compartilhado, o próximo motorista não vê documentos,
 * BOL/POD ou telas guardadas offline do anterior.
 */
export async function POST(request: NextRequest) {
  await clearDriverSession();
  const res = NextResponse.redirect(new URL("/driver/login", request.url), 303);
  res.headers.set("Clear-Site-Data", '"cache"');
  return res;
}
