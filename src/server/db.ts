import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { getServerEnv } from "@/server/env";

/**
 * Prisma Client (v7, driver-adapter based) connected through the POOLED
 * Supabase connection (`DATABASE_URL`). Migrations use `DIRECT_URL` via
 * `prisma7.config.ts`, never this client.
 *
 * In development, Next.js hot reloading re-evaluates modules, so the client is
 * cached on `globalThis` to avoid opening a new pool on every reload. The
 * cache remembers which generated PrismaClient class made it: after
 * `prisma generate` (a schema change) the class is new, so the stale client,
 * which wouldn't know new models, is closed and replaced.
 *
 * Do not query tenant data with this client directly from routes or
 * components — go through a workspace-scoped repository in src/server/repositories.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaClass?: typeof PrismaClient;
};

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: getServerEnv().DATABASE_URL,
  });
  return new PrismaClient({ adapter });
}

export function getDb(): PrismaClient {
  if (globalForPrisma.prisma && globalForPrisma.prismaClass !== PrismaClient) {
    void globalForPrisma.prisma.$disconnect().catch(() => undefined);
    globalForPrisma.prisma = undefined;
  }
  globalForPrisma.prisma ??= createPrismaClient();
  globalForPrisma.prismaClass = PrismaClient;
  return globalForPrisma.prisma;
}
