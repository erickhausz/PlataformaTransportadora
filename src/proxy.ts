import { NextResponse, type NextRequest } from "next/server";

// Checagem otimista: só confere se existe o cookie de sessão do Auth.js.
// A validação real (assinatura do JWT, usuário ativo, papel) acontece em getCurrentUser().
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];
const PUBLIC_PATHS = ["/login", "/register"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!hasSession && !isPublic) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  // Quem já tem cookie e abre /login é redirecionado pela própria página, após validar
  // a sessão: um cookie expirado aqui causaria loop entre /login e /dashboard.
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|jpg|webp)$).*)"],
};
