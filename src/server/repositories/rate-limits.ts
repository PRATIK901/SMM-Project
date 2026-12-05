import "server-only";

import { type BucketState } from "@/lib/jobs/token-bucket";

import { type Db, resolveDb } from "./db";

/*
 * Token buckets for providers' rate limits. Not tenant data: keys name a
 * provider and network, or a profile id (src/lib/jobs/token-bucket.ts).
 * Call inside a transaction: lockBuckets holds the rows until it ends.
 */

/**
 * Creates missing buckets full, so that lockBuckets always has rows to lock
 * (two first callers then queue on the same row instead of both seeing an
 * empty table).
 */
export async function ensureBuckets(
  buckets: { key: string; tokens: number }[],
  now: Date,
  db: Db,
) {
  if (buckets.length === 0) return;
  await resolveDb(db).rateLimitBucket.createMany({
    data: buckets.map((b) => ({
      key: b.key,
      tokens: b.tokens,
      updatedAt: now,
    })),
    skipDuplicates: true,
  });
}

/** Locks the buckets until the transaction ends and returns their state. */
export async function lockBuckets(
  keys: string[],
  db: Db,
): Promise<Map<string, BucketState | null>> {
  const states = new Map<string, BucketState | null>(
    keys.map((k) => [k, null]),
  );
  if (keys.length === 0) return states;
  const rows = await resolveDb(db).$queryRaw<
    { key: string; tokens: number; updatedAt: Date }[]
  >`SELECT "key", "tokens", "updatedAt" FROM "rate_limit_buckets"
     WHERE "key" = ANY(${keys}::text[]) ORDER BY "key" FOR UPDATE`;
  for (const row of rows) {
    states.set(row.key, { tokens: row.tokens, updatedAt: row.updatedAt });
  }
  return states;
}

export async function saveBucket(key: string, state: BucketState, db: Db) {
  await resolveDb(db).rateLimitBucket.upsert({
    where: { key },
    create: { key, tokens: state.tokens, updatedAt: state.updatedAt },
    update: { tokens: state.tokens, updatedAt: state.updatedAt },
  });
}
