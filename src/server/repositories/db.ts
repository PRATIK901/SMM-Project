import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getDb } from "@/server/db";

/**
 * A Prisma client or an open transaction. Every repository function takes an
 * optional `db` so services can run several of them in one transaction.
 */
export type Db = PrismaClient | Prisma.TransactionClient;

export function resolveDb(db?: Db): Db {
  return db ?? getDb();
}
