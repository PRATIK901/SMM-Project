import "server-only";

import type { Network } from "@/generated/prisma/enums";
import { bucketKey, type RateLimitRule, take } from "@/lib/jobs/token-bucket";
import type { SocialProvider } from "@/providers/types";
import { getDb } from "@/server/db";
import {
  ensureBuckets,
  lockBuckets,
  saveBucket,
} from "@/server/repositories/rate-limits";

import { RateLimitedError } from "./errors";

/**
 * Takes `cost` tokens from every bucket of the provider's rate limits for
 * this network (and profile), all or nothing, or throws RateLimitedError
 * with the longest wait. A provider without `rateLimits` (Demo) has none:
 * nothing is read or written.
 */
export async function takeProviderTokens(input: {
  provider: SocialProvider;
  network: Network;
  profileId: string;
  cost: number;
  now: Date;
}): Promise<void> {
  const rules: RateLimitRule[] =
    input.provider.rateLimits?.(input.network) ?? [];
  if (rules.length === 0 || input.cost <= 0) return;

  const buckets = rules.map((rule) => ({
    rule,
    key: bucketKey(input.provider.key, input.network, rule, input.profileId),
  }));
  const db = getDb();
  await ensureBuckets(
    buckets.map((b) => ({ key: b.key, tokens: b.rule.capacity })),
    input.now,
    db,
  );
  await db.$transaction(async (tx) => {
    const states = await lockBuckets(
      buckets.map((b) => b.key),
      tx,
    );
    const results = buckets.map((b) => ({
      ...b,
      result: take(states.get(b.key) ?? null, b.rule, input.now, input.cost),
    }));
    const blocked = results.filter((r) => !r.result.ok);
    if (blocked.length > 0) {
      const longest = blocked.reduce((a, b) =>
        (a.result.ok ? 0 : a.result.waitMs) >=
        (b.result.ok ? 0 : b.result.waitMs)
          ? a
          : b,
      );
      // Nothing is taken from any bucket when one is short.
      throw new RateLimitedError(
        longest.result.ok ? 0 : longest.result.waitMs,
        longest.key,
      );
    }
    for (const r of results) await saveBucket(r.key, r.result.state, tx);
  });
}
