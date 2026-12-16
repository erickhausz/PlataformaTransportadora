import { NextResponse, type NextRequest } from "next/server";

// Checagem otimista: só confere se existe o cookie de sessão do Auth.js.
// A validação real (assinatura do JWT, usuário ativo, papel) acontece em getCurrentUser().
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];
// /driver tem sessão própria (PIN do motorista), validada nas páginas do app do motorista
// /track: link de rastreio do broker, público por token
const PUBLIC_PATHS = ["/login", "/register", "/forgot-password", "/reset-password", "/driver", "/track", "/manifest.webmanifest", "/sw.js", "/offline"];

/**
 * App do motorista em endereço próprio (DRIVER_APP_URL, ex.: https://csl-driver.vercel.app): nesse
 * domínio só existem as telas e APIs do motorista; qualquer outra rota volta para o app.
 * O motorista nunca vê a plataforma do escritório, e o cookie dele fica só nesse domínio.
 */
const DRIVER_HOST = (() => {
  try {
    return process.env.DRIVER_APP_URL ? new URL(process.env.DRIVER_APP_URL).host.toLowerCase() : null;
  } catch {
    return null;
  }
})();
const DRIVER_ALLOWED = ["/driver", "/api/driver", "/manifest.webmanifest", "/sw.js", "/icons", "/brand", "/icon.png", "/apple-icon.png"];

const startsWithAny = (pathname: string, list: string[]) => list.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase();

  if (DRIVER_HOST) {
    if (host === DRIVER_HOST) {
      if (startsWithAny(pathname, DRIVER_ALLOWED)) return NextResponse.next();
      // APIs do escritório não existem para o motorista
      if (pathname.startsWith("/api/")) return NextResponse.json({ error: "not_found" }, { status: 404 });
      return NextResponse.redirect(new URL("/driver", process.env.DRIVER_APP_URL));
    }
    // No domínio do escritório, quem abrir /driver é levado para o endereço do motorista
    if (pathname === "/driver" || pathname.startsWith("/driver/")) {
      return NextResponse.redirect(new URL(pathname + request.nextUrl.search, process.env.DRIVER_APP_URL));
    }
  }

  // As rotas de API se autenticam sozinhas (o matcher só as inclui por causa do domínio do motorista)
  if (pathname.startsWith("/api/")) return NextResponse.next();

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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|jpg|webp)$).*)"],
};
