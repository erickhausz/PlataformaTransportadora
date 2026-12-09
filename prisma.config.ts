import "dotenv/config";
import { defineConfig } from "prisma/config";

// A CLI (migrate, studio, seed) usa a conexão direta, sem pooler: o PgBouncer em
// modo transaction do Supabase/Neon não suporta os comandos de migração.
// O app em runtime usa DATABASE_URL (pooler) via @prisma/adapter-pg, em src/lib/db.ts.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
