import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Versão do app = commit publicado na Vercel. O app do motorista compara a versão que está
// rodando no celular com a do servidor e bloqueia o uso até atualizar.
const appVersion = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "dev";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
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
