import "server-only";

/**
 * Endereço público do sistema para links enviados por e-mail (convite, redefinir senha).
 * Nunca usa o cabeçalho Host da requisição: um atacante poderia trocar o host e receber o
 * token no próprio domínio (password reset poisoning). Configure APP_URL na Vercel.
 */
export function appUrl() {
  const raw = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}
