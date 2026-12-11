export const LOCALES = ["en", "pt", "es"] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Locale BCP 47 para Intl (datas): o espanhol usa a variante dos EUA (público hispânico americano). */
export const intlLocale = (locale: string) => (locale === "pt" ? "pt-BR" : locale === "es" ? "es-US" : "en-US");

/** Idioma salvo no usuário (enum Locale do Prisma) e o caminho de volta para o cookie. */
export const toDbLocale = (locale: string) => (locale === "pt" ? "PT_BR" : locale === "es" ? "ES_US" : "EN_US") as "PT_BR" | "ES_US" | "EN_US";
export const fromDbLocale = (locale: string) => (locale === "PT_BR" ? "pt" : locale === "ES_US" ? "es" : "en");
