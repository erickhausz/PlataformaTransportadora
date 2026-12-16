import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Versão do app = commit publicado na Vercel. O app do motorista compara a versão que está
// rodando no celular com a do servidor e bloqueia o uso até atualizar.
const appVersion = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "dev";

// Cabeçalhos de segurança em todas as respostas: sem embutir em iframe de outro site (clickjacking),
// sem adivinhar tipo de arquivo, HTTPS obrigatório e URLs (tokens do /track, links assinados)
// não vazam no Referer para terceiros como os tiles do mapa
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
];

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Link do broker: nenhum Referer sai da página (o token fica só na URL)
      { source: "/track/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  // Gerador de PDF roda só no servidor; o logo da proposta precisa ir junto na função da Vercel
  serverExternalPackages: ["@react-pdf/renderer"],
  outputFileTracingIncludes: { "/api/routes/[id]/proposal": ["./public/brand/csl-logo.png"] },
  // Cache Components desligado: todas as telas dependem da sessão e de dados por empresa,
  // então a renderização dinâmica por requisição é o modelo mais simples e seguro aqui.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
