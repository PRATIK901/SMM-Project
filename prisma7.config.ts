// Prisma CLI configuration (Prisma ORM 7.10+ uses the name prisma7.config.ts).
// Docs: https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql
//
// The CLI (migrate, db pull, studio) must use the DIRECT connection, not the
// pooled one — the schema engine does not work through a transaction pooler.
// The running app uses DATABASE_URL (pooled) via src/server/db.ts instead.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Same files Next.js reads locally; the first file that defines a key wins.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // Prisma 7 runs this only via `prisma db seed` (never automatically).
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // process.env (not env()) so `prisma generate` works before .env.local exists.
    url: process.env["DIRECT_URL"],
  },
});
