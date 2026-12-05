import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { Prisma, PrismaClient } from "@/generated/prisma/client";
import * as enums from "@/generated/prisma/enums";
import { getServerEnv } from "@/server/env";

/**
 * Prisma Client (v7, driver-adapter based) connected through the POOLED
 * Supabase connection (`DATABASE_URL`). Migrations use `DIRECT_URL` via
 * `prisma7.config.ts`, never this client.
 *
 * In development, Next.js hot reloading re-evaluates modules, so the client is
 * cached on `globalThis` to avoid opening a new pool on every reload. Next
 * compiles separate bundles (pages, route handlers, Server Actions) that each
 * carry their own copy of the generated client, so the cache is keyed by a
 * fingerprint of the generated schema (model, column and enum names), not by
 * the class object: every bundle shares one client, and only `prisma
 * generate` after a schema change swaps it. The old client is closed after a
 * delay so queries already running can finish.
 *
 * Do not query tenant data with this client directly from routes or
 * components — go through a workspace-scoped repository in src/server/repositories.
 */
const SCHEMA_FINGERPRINT = JSON.stringify([
  Object.entries(Prisma)
    .filter(([key]) => key === "ModelName" || key.endsWith("ScalarFieldEnum"))
    .sort(([a], [b]) => a.localeCompare(b)),
  Object.entries(enums).sort(([a], [b]) => a.localeCompare(b)),
]);
const STALE_CLIENT_GRACE_MS = 60_000;

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaFingerprint?: string;
};

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: getServerEnv().DATABASE_URL,
  });
  return new PrismaClient({ adapter });
}

export function getDb(): PrismaClient {
  if (
    globalForPrisma.prisma &&
    globalForPrisma.prismaFingerprint !== SCHEMA_FINGERPRINT
  ) {
    const stale = globalForPrisma.prisma;
    setTimeout(
      () => void stale.$disconnect().catch(() => undefined),
      STALE_CLIENT_GRACE_MS,
    ).unref?.();
    globalForPrisma.prisma = undefined;
  }
  globalForPrisma.prisma ??= createPrismaClient();
  globalForPrisma.prismaFingerprint = SCHEMA_FINGERPRINT;
  return globalForPrisma.prisma;
}
