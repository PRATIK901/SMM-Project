/**
 * Token bucket: a bucket holds up to `capacity` tokens and refills at
 * `refillPerSecond`. Each provider call takes tokens; with too few left the
 * caller waits. Pure functions; the shared state lives in the database
 * (src/server/services/jobs/rate-limit.ts).
 */
export interface RateLimitRule {
  /** Short name, part of the bucket key (e.g. "app", "publish"). */
  name: string;
  /** "provider": one bucket per provider and network; "profile": one per profile. */
  scope: "provider" | "profile";
  /** Most tokens the bucket holds (the burst size). */
  capacity: number;
  /** Tokens added per second. */
  refillPerSecond: number;
}

export interface BucketState {
  tokens: number;
  updatedAt: Date;
}

/** Tokens in the bucket at `now` (refilled since the last update, capped). */
export function refill(
  state: BucketState | null,
  rule: RateLimitRule,
  now: Date,
): number {
  if (!state) return rule.capacity;
  const seconds = Math.max(
    0,
    (now.getTime() - state.updatedAt.getTime()) / 1000,
  );
  return Math.min(rule.capacity, state.tokens + seconds * rule.refillPerSecond);
}

export type TakeResult =
  | { ok: true; state: BucketState }
  | { ok: false; waitMs: number; state: BucketState };

/**
 * Takes `cost` tokens if there are enough; otherwise says how long until
 * there will be. A cost above the capacity can never be met: it throws.
 */
export function take(
  state: BucketState | null,
  rule: RateLimitRule,
  now: Date,
  cost = 1,
): TakeResult {
  if (cost > rule.capacity) {
    throw new Error(
      `A call costing ${cost} tokens can never fit the "${rule.name}" limit (${rule.capacity}).`,
    );
  }
  const tokens = refill(state, rule, now);
  if (tokens >= cost) {
    return { ok: true, state: { tokens: tokens - cost, updatedAt: now } };
  }
  const waitMs = Math.ceil(((cost - tokens) / rule.refillPerSecond) * 1000);
  return { ok: false, waitMs, state: { tokens, updatedAt: now } };
}

/** The bucket a rule uses for a call. */
export function bucketKey(
  providerKey: string,
  network: string,
  rule: RateLimitRule,
  profileId: string,
): string {
  const base = `${providerKey}:${network}:${rule.name}`;
  return rule.scope === "profile" ? `${base}:${profileId}` : base;
}
