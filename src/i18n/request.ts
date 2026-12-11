import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "./config";

// Sem prefixo de idioma na URL: o idioma vem do cookie (toggle do header)
// e, na primeira visita, do Accept-Language do navegador.
export default getRequestConfig(async () => {
  const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  let locale = isLocale(cookieLocale) ? cookieLocale : undefined;

  if (!locale) {
    const accept = (await headers()).get("accept-language") ?? "";
    const lang = accept.toLowerCase();
    locale = lang.startsWith("pt") ? "pt" : lang.startsWith("es") ? "es" : DEFAULT_LOCALE;
  }

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    // Datas de competência são gravadas como dia UTC; formatar em UTC evita mostrar o dia anterior.
    timeZone: "UTC",
  };
});
