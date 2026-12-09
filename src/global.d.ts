import type messages from "../messages/en.json";
import type { AppLocale } from "@/i18n/config";

// Tipagem das chaves de tradução: uma chave inexistente em en.json vira erro de compilação.
declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: typeof messages;
  }
}
