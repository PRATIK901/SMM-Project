// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  afterFailure,
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  backoffDelayMs,
} from "@/lib/jobs/backoff";
import { JOB_PAYLOAD_SCHEMAS, JOB_TYPES, jobKeys } from "@/lib/jobs/jobs";
import {
  bucketKey,
  type RateLimitRule,
  refill,
  take,
} from "@/lib/jobs/token-bucket";
import { demoProvider } from "@/providers/registry";

const t0 = new Date("2026-12-10T12:00:00.000Z");
const at = (ms: number) => new Date(t0.getTime() + ms);

describe("exponential backoff", () => {
  it("doubles from 30 seconds, capped at an hour", () => {
    const noJitter = () => 0;
    expect([1, 2, 3, 4, 5].map((n) => backoffDelayMs(n, noJitter))).toEqual([
      30_000, 60_000, 120_000, 240_000, 480_000,
    ]);
    expect(backoffDelayMs(20, noJitter)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelayMs(0, noJitter)).toBe(BACKOFF_BASE_MS);
  });

  it("adds at most 20% jitter", () => {
    expect(backoffDelayMs(1, () => 0.999)).toBeLessThanOrEqual(36_000);
    expect(backoffDelayMs(1, () => 0.5)).toBe(33_000);
  });

  it("requeues until maxAttempts, then fails", () => {
    expect(afterFailure(1, 3, t0, () => 0)).toEqual({
      status: "QUEUED",
      runAfter: at(30_000),
    });
    expect(afterFailure(2, 3, t0, () => 0)).toEqual({
      status: "QUEUED",
      runAfter: at(60_000),
    });
    expect(afterFailure(3, 3, t0)).toEqual({ status: "FAILED" });
    expect(afterFailure(9, 3, t0)).toEqual({ status: "FAILED" });
  });
});

describe("token bucket", () => {
  const rule: RateLimitRule = {
    name: "app",
    scope: "provider",
    capacity: 3,
    refillPerSecond: 0.5,
  };

  it("starts full and takes tokens until empty", () => {
    let state = null as Parameters<typeof take>[0];
    for (let i = 0; i < 3; i++) {
      const result = take(state, rule, t0);
      expect(result.ok).toBe(true);
      state = result.state;
    }
    expect(state).toEqual({ tokens: 0, updatedAt: t0 });
    // Empty: one token comes back in 2 s at 0.5/s.
    const blocked = take(state, rule, t0);
    expect(blocked).toMatchObject({ ok: false, waitMs: 2000 });
  });

  it("refills over time, up to the capacity", () => {
    const empty = { tokens: 0, updatedAt: t0 };
    expect(refill(empty, rule, at(1000))).toBe(0.5);
    expect(refill(empty, rule, at(60_000))).toBe(3);
    expect(take(empty, rule, at(2000)).ok).toBe(true);
    expect(take(empty, rule, at(1000))).toMatchObject({
      ok: false,
      waitMs: 1000,
    });
  });

  it("charges a multi-token call at once, and refuses one that can never fit", () => {
    expect(take(null, rule, t0, 3)).toMatchObject({
      ok: true,
      state: { tokens: 0 },
    });
    expect(take({ tokens: 1, updatedAt: t0 }, rule, t0, 2)).toMatchObject({
      ok: false,
      waitMs: 2000,
    });
    expect(() => take(null, rule, t0, 4)).toThrow(/can never fit/);
  });

  it("keys a bucket by provider and network, or per profile", () => {
    expect(bucketKey("x", "TWITTER", rule, "p1")).toBe("x:TWITTER:app");
    expect(bucketKey("x", "TWITTER", { ...rule, scope: "profile" }, "p1")).toBe(
      "x:TWITTER:app:p1",
    );
  });

  it("the Demo provider declares no limits", () => {
    expect(demoProvider.rateLimits).toBeUndefined();
  });
});

describe("job keys", () => {
  it("dedupe the same work within its period", () => {
    const p = "0193b6c4-0000-7000-8000-000000000001";
    expect(jobKeys.syncMessages(p, at(0))).toBe(
      jobKeys.syncMessages(p, at(14 * 60_000)),
    );
    expect(jobKeys.syncMessages(p, at(0))).not.toBe(
      jobKeys.syncMessages(p, at(15 * 60_000)),
    );
    expect(jobKeys.syncProfileMetrics(p, at(0))).toBe(
      jobKeys.syncProfileMetrics(p, at(11 * 3_600_000)),
    );
    expect(jobKeys.syncProfileMetrics(p, at(0))).not.toBe(
      jobKeys.syncProfileMetrics(p, at(12 * 3_600_000)),
    );
    // A delivery moved to another time gets a new publish job.
    expect(jobKeys.publish(p, at(0))).not.toBe(jobKeys.publish(p, at(60_000)));
  });

  it("every type has a payload schema", () => {
    expect(Object.keys(JOB_PAYLOAD_SCHEMAS).sort()).toEqual(
      [...JOB_TYPES].sort(),
    );
    expect(
      JOB_PAYLOAD_SCHEMAS.PUBLISH_DELIVERY.safeParse({ deliveryId: "x" })
        .success,
    ).toBe(false);
  });
});

describe("the jobs secret", () => {
  const SECRET = "s".repeat(40);
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgresql://x");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "media-test");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function check(header?: string) {
    const { hasJobsSecret } = await import("@/server/jobs-auth");
    return hasJobsSecret(
      new Request("http://localhost/api/jobs/tick", {
        method: "POST",
        headers: header === undefined ? {} : { "x-jobs-secret": header },
      }),
    );
  }

  it("refuses everyone while JOBS_SECRET isn't set", async () => {
    vi.stubEnv("JOBS_SECRET", "");
    expect(await check(SECRET)).toBe(false);
    expect(await check("")).toBe(false);
  });

  it("accepts only the exact secret", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    expect(await check(SECRET)).toBe(true);
    expect(await check()).toBe(false);
    expect(await check(`${SECRET}x`)).toBe(false);
    expect(await check(SECRET.slice(1))).toBe(false);
    expect(await check(`Bearer ${SECRET}`)).toBe(false);
  });
});

describe("/api/jobs/tick", () => {
  const SECRET = "t".repeat(40);
  const scheduleJobs = vi.fn(async () => ({
    publish: 1,
    recurring: 2,
    interrupted: 0,
    deletedJobs: 0,
  }));
  const runDueJobs = vi.fn(async () => ({
    claimed: 0,
    succeeded: 0,
    retried: 0,
    failed: 0,
    waiting: 0,
  }));
  const afterCallbacks: (() => Promise<void>)[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgresql://x");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "media-test");
    vi.stubEnv("JOBS_SECRET", SECRET);
    vi.doMock("@/server/services/jobs/schedule", () => ({ scheduleJobs }));
    vi.doMock("@/server/services/jobs/runner", () => ({ runDueJobs }));
    vi.doMock("next/server", () => ({
      after: (fn: () => Promise<void>) => afterCallbacks.push(fn),
    }));
    scheduleJobs.mockClear();
    runDueJobs.mockClear();
    afterCallbacks.length = 0;
  });
  afterEach(() => vi.unstubAllEnvs());

  async function post(secret?: string) {
    const { POST } = await import("@/app/api/jobs/tick/route");
    return POST(
      new Request("http://localhost/api/jobs/tick", {
        method: "POST",
        headers: secret ? { "x-jobs-secret": secret } : {},
      }),
    );
  }

  it("refuses calls without the secret and does nothing", async () => {
    expect((await post()).status).toBe(401);
    expect((await post("wrong".repeat(10))).status).toBe(401);
    expect(scheduleJobs).not.toHaveBeenCalled();
    expect(afterCallbacks).toHaveLength(0);
  });

  it("queues due work, replies 202, then runs jobs after the response", async () => {
    const response = await post(SECRET);
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      queued: { publish: 1, recurring: 2, interrupted: 0, deletedJobs: 0 },
    });
    expect(scheduleJobs).toHaveBeenCalledOnce();
    expect(runDueJobs).not.toHaveBeenCalled();
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]!();
    expect(runDueJobs).toHaveBeenCalledOnce();
  });

  it("gives the route a time limit Vercel Hobby allows", async () => {
    const route = await import("@/app/api/jobs/tick/route");
    expect(route.maxDuration).toBeLessThanOrEqual(300);
  });
});
