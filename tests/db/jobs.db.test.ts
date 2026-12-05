/**
 * Background jobs against the LIVE database (npm run test:db): claiming
 * with SKIP LOCKED, backoff and max attempts, rate-limit waits, idempotent
 * publishing (a delivery is never published twice), the recurring jobs,
 * cleanup, credential refresh, owner retry and workspace isolation.
 * Every run is scoped to this file's workspaces; all data is deleted after.
 */
import { randomBytes, randomUUID } from "node:crypto";

import { config } from "dotenv";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

config({ path: [".env.local", ".env"], quiet: true });
// Each test makes many round trips to the remote database.
vi.setConfig({ testTimeout: 90_000 });
// Token storage needs a key; tests use their own.
process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const { createProfile } = await import("@/server/repositories/social-profiles");
const jobsRepo = await import("@/server/repositories/jobs");
const { INTERRUPTED_MESSAGE } =
  await import("@/server/repositories/deliveries");
const posts = await import("@/server/services/publishing/posts");
const { publishDelivery } =
  await import("@/server/services/publishing/publish-delivery");
const { runDueJobs } = await import("@/server/services/jobs/runner");
const { scheduleJobs } = await import("@/server/services/jobs/schedule");
const { retryJob } = await import("@/server/services/jobs/system");
const { takeProviderTokens } =
  await import("@/server/services/jobs/rate-limit");
const { PermanentJobError, RateLimitedError } =
  await import("@/server/services/jobs/errors");
const { postInputSchema } = await import("@/lib/publishing/schemas");
const { jobKeys } = await import("@/lib/jobs/jobs");
const { REAL_PROVIDERS, demoProvider } = await import("@/providers/registry");
const { ProviderError } = await import("@/providers/errors");
const { encryptSecret, decryptSecret } =
  await import("@/server/crypto/encryption");
const { tokenContext } =
  await import("@/server/services/profiles/provider-context");

type Actor = import("@/server/services/actor").Actor;
type SocialProvider = import("@/providers/types").SocialProvider;
type JobHandler =
  import("@/server/services/jobs/handlers").JobHandler<"CLEANUP">;

const run = randomUUID().slice(0, 8);
const created = {
  users: [] as string[],
  workspaces: [] as string[],
  buckets: [] as string[],
};
const MIN = 60_000;
const minute = (d: Date) => new Date(Math.floor(d.getTime() / MIN) * MIN);
/** A fixed clock for the runner. */
const clockAt = (d: Date) => () => d;
const noJitter = () => 0;

let A: Actor;
let B: Actor;
let groupA: string;
let ig: string;
let li: string; // LinkedIn, on the test's fake provider

/** The fake LinkedIn adapter's publish, swapped per test. */
let fakePublish: SocialProvider["publish"] = demoProvider.publish;
const FAKE_KEY = `fake-${run}`;

async function makeActor(label: string): Promise<Actor> {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `jobs-${label}-${run}@test.invalid`,
    name: `Jobs ${label}`,
  });
  created.users.push(user.id);
  const workspace = await createWorkspaceForUser(user, {
    name: `Jobs ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return { workspaceId: workspace.id, userId: user.id, role: "OWNER" };
}

const scopeA = () => ({ workspaceIds: [A.workspaceId] });
const enqueue = (jobs: Parameters<typeof jobsRepo.enqueueJobs>[0]) =>
  jobsRepo.enqueueJobs(jobs, new Date());

/** Schedules a post for one profile, then moves its delivery into the past. */
async function dueDelivery(profileId: string, minutesAgo = 2) {
  const parsed = postInputSchema.parse({
    groupId: groupA,
    profileIds: [profileId],
    text: `Due ${randomUUID()}`,
    networkTexts: [],
    media: [],
    tagIds: [],
    intent: "schedule",
    scheduledTimes: [new Date(Date.now() + 3 * 86_400_000).toISOString()],
  });
  const result = await posts.savePost(A, parsed, {
    timeZone: "UTC",
    now: new Date(),
    readMedia: async () => new Uint8Array(),
  });
  if (result.status !== "saved") throw new Error("not saved");
  const db = getDb();
  const delivery = await db.postDelivery.findFirstOrThrow({
    where: { publishingPostId: result.postId },
  });
  const scheduledTime = minute(new Date(Date.now() - minutesAgo * MIN));
  await db.postDelivery.update({
    where: { id: delivery.id },
    data: { scheduledTime },
  });
  return { postId: result.postId, deliveryId: delivery.id, scheduledTime };
}

const messagesFor = (postId: string) =>
  getDb().message.count({ where: { publishingPostId: postId } });
const publishJobsFor = (deliveryId: string) =>
  getDb().job.findMany({
    where: {
      type: "PUBLISH_DELIVERY",
      payload: { path: ["deliveryId"], equals: deliveryId },
    },
  });

beforeAll(async () => {
  A = await makeActor("a");
  B = await makeActor("b");
  groupA = (
    await getDb().group.create({
      data: { workspaceId: A.workspaceId, name: `Jobs ${run}` },
    })
  ).id;
  REAL_PROVIDERS.LINKEDIN = {
    ...demoProvider,
    key: FAKE_KEY,
    publish: (profile, delivery) => fakePublish(profile, delivery),
  };
  ig = (
    await createProfile(A.workspaceId, {
      networkType: "INSTAGRAM",
      name: `IG ${run}`,
      nativeName: null,
      nativeId: randomUUID(),
      providerKey: "demo",
      groupIds: [groupA],
    })
  ).id;
  li = (
    await createProfile(A.workspaceId, {
      networkType: "LINKEDIN",
      name: `LI ${run}`,
      nativeName: null,
      nativeId: randomUUID(),
      providerKey: FAKE_KEY,
      groupIds: [groupA],
    })
  ).id;
});

afterAll(async () => {
  delete REAL_PROVIDERS.LINKEDIN;
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await db.message.updateMany({
    where: { workspaceId: { in: created.workspaces } },
    data: { publishingPostId: null },
  });
  await db.postDelivery.updateMany({
    where: { workspaceId: { in: created.workspaces } },
    data: { publishedMessageId: null },
  });
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.rateLimitBucket.deleteMany({
    where: { key: { startsWith: `rl-${run}` } },
  });
  await db.$disconnect();
}, 180_000);

describe("claiming jobs", () => {
  it("claims due jobs once, in order, with SKIP LOCKED between concurrent ticks", async () => {
    const t = minute(new Date());
    const keys = Array.from({ length: 6 }, (_, i) => `claim-${run}-${i}`);
    await enqueue(
      keys.map((dedupeKey, i) => ({
        workspaceId: A.workspaceId,
        type: "CLEANUP",
        payload: {},
        dedupeKey,
        runAfter: new Date(t.getTime() - (10 - i) * 1000),
      })),
    );
    // Queueing the same keys again adds nothing.
    expect(
      await enqueue(
        keys.map((dedupeKey) => ({
          workspaceId: A.workspaceId,
          type: "CLEANUP" as const,
          payload: {},
          dedupeKey,
        })),
      ),
    ).toBe(0);
    // Not due yet: never claimed.
    await enqueue([
      {
        workspaceId: A.workspaceId,
        type: "CLEANUP",
        payload: {},
        dedupeKey: `claim-${run}-later`,
        runAfter: new Date(t.getTime() + 60 * MIN),
      },
    ]);

    const claim = () =>
      jobsRepo.claimJobs(t, {
        limit: 4,
        staleBefore: new Date(t.getTime() - 5 * MIN),
        ...scopeA(),
      });
    const [first, second] = await Promise.all([claim(), claim()]);
    const ids = [...first, ...second].map((j) => j.id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6); // no job claimed twice
    expect([...first, ...second].every((j) => j.attempts === 1)).toBe(true);
    expect(await claim()).toEqual([]);

    const rows = await getDb().job.findMany({
      where: { dedupeKey: { in: keys } },
    });
    expect(rows.every((r) => r.status === "RUNNING")).toBe(true);
    expect(rows.every((r) => r.lockedAt?.getTime() === t.getTime())).toBe(true);

    // A run that died: once its lock is older than the timeout, claimed again.
    const later = new Date(t.getTime() + 6 * MIN);
    const reclaimed = await jobsRepo.claimJobs(later, {
      limit: 10,
      staleBefore: new Date(later.getTime() - 5 * MIN),
      ...scopeA(),
    });
    expect(reclaimed.map((j) => j.id).sort()).toEqual([...ids].sort());
    expect(reclaimed.every((j) => j.attempts === 2)).toBe(true);
    // The first run can no longer record a result over the second.
    expect(
      await jobsRepo.finishJob(ids[0]!, t, { status: "SUCCEEDED" }, later),
    ).toBe(false);
    await getDb().job.deleteMany({
      where: { dedupeKey: { startsWith: `claim-${run}` } },
    });
  });
});

describe("clocks", () => {
  it("a job queued now can be claimed at once, even if the database clock runs ahead", async () => {
    const key = `clock-${run}`;
    const now = new Date();
    await jobsRepo.enqueueJobs(
      [
        {
          workspaceId: A.workspaceId,
          type: "CLEANUP",
          payload: {},
          dedupeKey: key,
        },
      ],
      now,
    );
    const claimed = await jobsRepo.claimJobs(now, {
      limit: 5,
      staleBefore: new Date(now.getTime() - 5 * MIN),
      ...scopeA(),
    });
    expect(claimed.map((j) => j.id)).toHaveLength(1);
    await getDb().job.deleteMany({ where: { dedupeKey: key } });
  });
});

describe("running jobs: backoff, max attempts, rate limits", () => {
  async function oneJob(key: string, maxAttempts = 5) {
    const t = minute(new Date());
    await enqueue([
      {
        workspaceId: A.workspaceId,
        type: "CLEANUP",
        payload: {},
        dedupeKey: key,
        runAfter: t,
        maxAttempts,
      },
    ]);
    return t;
  }
  const job = (key: string) =>
    getDb().job.findUniqueOrThrow({ where: { dedupeKey: key } });

  it("retries with exponential backoff, then fails after maxAttempts", async () => {
    const key = `backoff-${run}`;
    const t = await oneJob(key, 3);
    const onGiveUp = vi.fn(async () => undefined);
    const handler: JobHandler = {
      run: async () => {
        throw new Error("Network down");
      },
      onGiveUp,
    };
    const go = (at: Date) =>
      runDueJobs({
        clock: clockAt(at),
        random: noJitter,
        handlers: { CLEANUP: handler },
        media: null,
        ...scopeA(),
      });

    expect(await go(t)).toMatchObject({ claimed: 1, retried: 1 });
    let row = await job(key);
    expect(row).toMatchObject({
      status: "QUEUED",
      attempts: 1,
      lastError: "Network down",
      lockedAt: null,
    });
    expect(row.runAfter.getTime()).toBe(t.getTime() + 30_000);

    // Not due before its backoff.
    expect(await go(new Date(t.getTime() + 29_000))).toMatchObject({
      claimed: 0,
    });

    const t2 = new Date(t.getTime() + 30_000);
    expect(await go(t2)).toMatchObject({ retried: 1 });
    row = await job(key);
    expect(row.attempts).toBe(2);
    expect(row.runAfter.getTime()).toBe(t2.getTime() + 60_000);

    const t3 = new Date(t2.getTime() + 60_000);
    expect(await go(t3)).toMatchObject({ failed: 1 });
    row = await job(key);
    expect(row).toMatchObject({ status: "FAILED", attempts: 3 });
    expect(row.finishedAt?.getTime()).toBe(t3.getTime());
    expect(onGiveUp).toHaveBeenCalledOnce();
    // Nothing left to run.
    expect(await go(new Date(t3.getTime() + 3_600_000))).toMatchObject({
      claimed: 0,
    });
  });

  it("fails at once on a permanent error; succeeds with a note", async () => {
    const bad = `permanent-${run}`;
    const good = `ok-${run}`;
    const t = await oneJob(bad);
    await oneJob(good);
    const summary = await runDueJobs({
      clock: clockAt(t),
      media: null,
      handlers: {
        CLEANUP: {
          run: async (_p, ctx) => {
            const row = await getDb().job.findFirst({
              where: {
                workspaceId: ctx.workspaceId,
                status: "RUNNING",
                dedupeKey: bad,
              },
            });
            if (row) throw new PermanentJobError("Token revoked");
            return "All tidy.";
          },
        },
      },
      ...scopeA(),
    });
    expect(summary).toMatchObject({ claimed: 2, failed: 1, succeeded: 1 });
    expect(await job(bad)).toMatchObject({
      status: "FAILED",
      attempts: 1,
      lastError: "Token revoked",
    });
    expect(await job(good)).toMatchObject({
      status: "SUCCEEDED",
      lastError: "All tidy.",
    });
  });

  it("waits for a rate limit without using up an attempt", async () => {
    const key = `ratelimited-${run}`;
    const t = await oneJob(key);
    await runDueJobs({
      clock: clockAt(t),
      media: null,
      handlers: {
        CLEANUP: {
          run: async () => {
            throw new RateLimitedError(20_000, "x");
          },
        },
      },
      ...scopeA(),
    });
    const row = await job(key);
    expect(row).toMatchObject({ status: "QUEUED", attempts: 0 });
    expect(row.runAfter.getTime()).toBe(t.getTime() + 20_000);
  });

  it("token buckets are shared through the database", async () => {
    const provider: SocialProvider = {
      ...demoProvider,
      key: `rl-${run}`,
      rateLimits: () => [
        { name: "app", scope: "provider", capacity: 2, refillPerSecond: 1 },
        { name: "user", scope: "profile", capacity: 5, refillPerSecond: 1 },
      ],
    };
    const t = new Date();
    const takeOne = (at: Date, profileId = ig) =>
      takeProviderTokens({
        provider,
        network: "TWITTER",
        profileId,
        cost: 1,
        now: at,
      });
    await Promise.all([takeOne(t), takeOne(t)]);
    const error = await takeOne(t).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as InstanceType<typeof RateLimitedError>).waitMs).toBe(1000);
    // The provider-wide bucket is shared by every profile.
    await expect(takeOne(t, li)).rejects.toBeInstanceOf(RateLimitedError);
    // A second later one token is back.
    await takeOne(new Date(t.getTime() + 1000));
    const buckets = await getDb().rateLimitBucket.findMany({
      where: { key: { startsWith: `rl-${run}` } },
      orderBy: { key: "asc" },
    });
    expect(buckets.map((b) => b.key)).toEqual([
      `rl-${run}:TWITTER:app`,
      `rl-${run}:TWITTER:user:${ig}`,
      `rl-${run}:TWITTER:user:${li}`,
    ]);
    // A refused call takes nothing from the other buckets.
    expect(buckets.find((b) => b.key.endsWith(li))?.tokens).toBe(5);
  });
});

describe("idempotent publishing: a delivery is never published twice", () => {
  // The first tick also queues each profile's first (30-day) sync: run those
  // once here so the tests below only wait on their own jobs.
  beforeAll(async () => {
    await scheduleJobs(new Date(), scopeA());
    await runDueJobs({ media: null, budgetMs: 110_000, ...scopeA() });
  }, 120_000);
  afterEach(() => {
    fakePublish = demoProvider.publish;
  });

  it("queues one job per due delivery, however often the tick runs", async () => {
    const { deliveryId, postId } = await dueDelivery(ig);
    const now = new Date();
    await scheduleJobs(now, scopeA());
    await scheduleJobs(now, scopeA());
    expect(await publishJobsFor(deliveryId)).toHaveLength(1);

    // Two ticks running at the same time.
    const [one, two] = await Promise.all([
      runDueJobs({ media: null, ...scopeA() }),
      runDueJobs({ media: null, ...scopeA() }),
    ]);
    expect(one.claimed + two.claimed).toBeGreaterThanOrEqual(1);
    expect(await messagesFor(postId)).toBe(1);
    const delivery = await getDb().postDelivery.findUniqueOrThrow({
      where: { id: deliveryId },
    });
    expect(delivery.deliveryStatus).toBe("PUBLISHED");
    const [job] = await publishJobsFor(deliveryId);
    expect(job).toMatchObject({ status: "SUCCEEDED", attempts: 1 });

    // Sent: later ticks don't queue it again, and re-running the job is a no-op.
    await scheduleJobs(new Date(), scopeA());
    expect(await publishJobsFor(deliveryId)).toHaveLength(1);
    await getDb().job.update({
      where: { id: job!.id },
      data: { status: "QUEUED", runAfter: new Date(0) },
    });
    await runDueJobs({ media: null, ...scopeA() });
    expect(
      await getDb().job.findUniqueOrThrow({ where: { id: job!.id } }),
    ).toMatchObject({
      status: "SUCCEEDED",
      lastError: "Already published; not sent again.",
    });
    expect(await messagesFor(postId)).toBe(1);
  });

  it("two publishers racing for the same delivery: exactly one sends", async () => {
    const { deliveryId, postId } = await dueDelivery(ig);
    const outcomes = await Promise.all(
      Array.from({ length: 4 }, () =>
        publishDelivery(A.workspaceId, deliveryId),
      ),
    );
    expect(outcomes.filter((o) => o.status === "PUBLISHED")).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === "SKIPPED")).toHaveLength(3);
    expect(await messagesFor(postId)).toBe(1);
  });

  it("never sends a delivery whose send time is still ahead", async () => {
    const { deliveryId, postId } = await dueDelivery(ig);
    const later = minute(new Date(Date.now() + 60 * MIN));
    await getDb().postDelivery.update({
      where: { id: deliveryId },
      data: { scheduledTime: later },
    });
    expect(await publishDelivery(A.workspaceId, deliveryId)).toMatchObject({
      status: "SKIPPED",
    });
    expect(await messagesFor(postId)).toBe(0);
  });

  it("a send interrupted mid-way is marked failed, never resent", async () => {
    const { deliveryId, postId } = await dueDelivery(ig);
    const db = getDb();
    await db.postDelivery.update({
      where: { id: deliveryId },
      data: { deliveryStatus: "PUBLISHING" },
    });
    await db.$executeRaw`UPDATE "post_deliveries" SET "updatedAt" = now() - interval '11 minutes' WHERE "id" = ${deliveryId}::uuid`;
    const summary = await scheduleJobs(new Date(), scopeA());
    expect(summary.interrupted).toBeGreaterThanOrEqual(1);
    expect(
      await db.postDelivery.findUniqueOrThrow({ where: { id: deliveryId } }),
    ).toMatchObject({
      deliveryStatus: "FAILED",
      errorMessage: INTERRUPTED_MESSAGE,
    });
    expect(await publishJobsFor(deliveryId)).toHaveLength(0);
    await runDueJobs({ media: null, ...scopeA() });
    expect(await messagesFor(postId)).toBe(0);
  });

  it("a retryable provider error goes back to pending and is sent once later", async () => {
    let calls = 0;
    fakePublish = async (profile, delivery) => {
      calls += 1;
      if (calls === 1) {
        throw new ProviderError("Busy, try later", {
          retryable: true,
          retryAfterMs: 90_000,
        });
      }
      return demoProvider.publish(profile, delivery);
    };
    const { deliveryId, postId } = await dueDelivery(li);
    const t = new Date();
    await scheduleJobs(t, scopeA());
    expect(
      await runDueJobs({
        clock: clockAt(t),
        random: noJitter,
        media: null,
        ...scopeA(),
      }),
    ).toMatchObject({ retried: 1 });
    const db = getDb();
    expect(
      await db.postDelivery.findUniqueOrThrow({ where: { id: deliveryId } }),
    ).toMatchObject({
      deliveryStatus: "PENDING",
      errorMessage: "Busy, try later",
    });
    const [job] = await publishJobsFor(deliveryId);
    // The network's "retry after" (90 s) beats the 30 s backoff.
    expect(job!.runAfter.getTime()).toBe(t.getTime() + 90_000);
    // The next ticks keep the one job.
    await scheduleJobs(new Date(t.getTime() + MIN), scopeA());
    expect(await publishJobsFor(deliveryId)).toHaveLength(1);

    const t2 = new Date(t.getTime() + 90_000);
    await runDueJobs({ clock: clockAt(t2), media: null, ...scopeA() });
    expect((await publishJobsFor(deliveryId))[0]?.status).toBe("SUCCEEDED");
    expect(await messagesFor(postId)).toBe(1);
    expect(calls).toBe(2);
    fakePublish = demoProvider.publish;
  });

  it("after the last retry the delivery is failed", async () => {
    fakePublish = async () => {
      throw new ProviderError("Still busy", { retryable: true });
    };
    const { deliveryId, postId } = await dueDelivery(li);
    const t = new Date();
    await scheduleJobs(t, scopeA());
    const db = getDb();
    const [job] = await publishJobsFor(deliveryId);
    await db.job.update({ where: { id: job!.id }, data: { maxAttempts: 2 } });
    await runDueJobs({
      clock: clockAt(t),
      random: noJitter,
      media: null,
      ...scopeA(),
    });
    await runDueJobs({
      clock: clockAt(new Date(t.getTime() + 30_000)),
      random: noJitter,
      media: null,
      ...scopeA(),
    });
    expect(
      await db.job.findUniqueOrThrow({ where: { id: job!.id } }),
    ).toMatchObject({
      status: "FAILED",
      attempts: 2,
    });
    expect(
      await db.postDelivery.findUniqueOrThrow({ where: { id: deliveryId } }),
    ).toMatchObject({
      deliveryStatus: "FAILED",
      errorMessage: "Still busy",
    });
    expect(await messagesFor(postId)).toBe(0);
    fakePublish = demoProvider.publish;
  });

  it("any other failure fails at once (it may have posted); an owner can retry", async () => {
    fakePublish = async () => {
      throw new Error("Connection reset");
    };
    const { deliveryId, postId } = await dueDelivery(li);
    await scheduleJobs(new Date(), scopeA());
    await runDueJobs({ media: null, ...scopeA() });
    const db = getDb();
    const [job] = await publishJobsFor(deliveryId);
    expect(job).toMatchObject({
      status: "FAILED",
      attempts: 1,
      lastError: "Connection reset",
    });
    expect(
      (await db.postDelivery.findUniqueOrThrow({ where: { id: deliveryId } }))
        .deliveryStatus,
    ).toBe("FAILED");

    // Another workspace can't see or retry it.
    expect(await jobsRepo.findJob(B.workspaceId, job!.id)).toBeNull();
    expect(
      (await jobsRepo.listJobs(B.workspaceId, { take: 100 })).map((j) => j.id),
    ).not.toContain(job!.id);
    await expect(retryJob({ ...B }, { jobId: job!.id })).rejects.toBeInstanceOf(
      UserError,
    );
    expect(
      await jobsRepo.requeueFailedJob(B.workspaceId, job!.id, new Date()),
    ).toBe(false);

    fakePublish = demoProvider.publish;
    await retryJob(A, { jobId: job!.id });
    expect(
      (await db.postDelivery.findUniqueOrThrow({ where: { id: deliveryId } }))
        .deliveryStatus,
    ).toBe("PENDING");
    await expect(retryJob(A, { jobId: job!.id })).rejects.toThrow(
      /Only failed jobs/,
    );
    await runDueJobs({ media: null, ...scopeA() });
    expect(await messagesFor(postId)).toBe(1);
    expect(
      (await db.job.findUniqueOrThrow({ where: { id: job!.id } })).status,
    ).toBe("SUCCEEDED");
    const audit = await db.auditLog.findFirst({
      where: {
        workspaceId: A.workspaceId,
        action: "job.retried",
        entityId: job!.id,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("drafts are never queued or sent", async () => {
    const { deliveryId, postId } = await dueDelivery(ig);
    await getDb().publishingPost.update({
      where: { id: postId },
      data: { isDraft: true },
    });
    await scheduleJobs(new Date(), scopeA());
    expect(await publishJobsFor(deliveryId)).toHaveLength(0);
    expect(await publishDelivery(A.workspaceId, deliveryId)).toMatchObject({
      status: "SKIPPED",
    });
  });
});

describe("recurring jobs through the provider", () => {
  it("queues syncs per profile and capability, and cleanup per workspace, once per period", async () => {
    const t = new Date();
    await scheduleJobs(t, scopeA());
    await scheduleJobs(t, scopeA());
    const keys = [ig, li].flatMap((p) => [
      jobKeys.syncMessages(p, t),
      jobKeys.syncProfileMetrics(p, t),
      jobKeys.syncPostMetrics(p, t),
    ]);
    keys.push(jobKeys.cleanup(A.workspaceId, t));
    const find = () =>
      getDb().job.findMany({ where: { dedupeKey: { in: keys } } });
    const jobs = await find();
    expect(jobs.map((j) => j.dedupeKey).sort()).toEqual([...keys].sort());
    expect(jobs.every((j) => j.workspaceId === A.workspaceId)).toBe(true);
    // Demo profiles have no tokens to refresh.
    expect(
      await getDb().job.count({
        where: { workspaceId: A.workspaceId, type: "REFRESH_CREDENTIALS" },
      }),
    ).toBe(0);
    // Workspace B wasn't in scope.
    expect(
      await getDb().job.count({ where: { workspaceId: B.workspaceId } }),
    ).toBe(0);

    await runDueJobs({ media: null, ...scopeA() });
    expect(
      (await find())
        .filter((j) => j.status !== "SUCCEEDED")
        .map((j) => [j.type, j.status, j.lastError]),
    ).toEqual([]);
    // The demo provider's messages and metrics were stored.
    expect(
      await getDb().message.count({ where: { profileId: ig } }),
    ).toBeGreaterThan(0);
    expect(
      await getDb().profileMetricDaily.count({ where: { profileId: ig } }),
    ).toBeGreaterThan(0);
    const cleanup = (await find()).find((j) => j.type === "CLEANUP");
    expect(cleanup?.lastError).toMatch(/invitations? deleted/);
  });

  it("CLEANUP deletes expired and revoked invitations, keeps open and accepted ones", async () => {
    const db = getDb();
    const now = new Date();
    const invite = (label: string, data: object) =>
      db.invitation.create({
        data: {
          workspaceId: A.workspaceId,
          email: `${label}-${run}@test.invalid`,
          role: "MEMBER",
          tokenHash: randomUUID(),
          expiresAt: new Date(now.getTime() + 86_400_000),
          ...data,
        },
      });
    const expired = await invite("expired", {
      expiresAt: new Date(now.getTime() - 1000),
    });
    const revoked = await invite("revoked", { revokedAt: now });
    const open = await invite("open", {});
    const accepted = await invite("accepted", {
      expiresAt: new Date(now.getTime() - 1000),
      acceptedAt: now,
    });
    const key = `cleanup-test-${run}`;
    await enqueue([
      {
        workspaceId: A.workspaceId,
        type: "CLEANUP",
        payload: {},
        dedupeKey: key,
      },
    ]);
    await runDueJobs({ media: null, ...scopeA() });
    const left = await db.invitation.findMany({
      where: { id: { in: [expired.id, revoked.id, open.id, accepted.id] } },
    });
    expect(left.map((i) => i.id).sort()).toEqual([open.id, accepted.id].sort());
    expect(
      (await db.job.findUniqueOrThrow({ where: { dedupeKey: key } })).lastError,
    ).toMatch(
      /^2 expired or revoked invitations deleted\. Orphaned uploads not checked/,
    );
  });

  it("refreshes credentials before they expire; a refused refresh asks for reconnection", async () => {
    let refreshOk = true;
    REAL_PROVIDERS.TIKTOK = {
      ...demoProvider,
      key: `refresh-${run}`,
      capabilities: (n) => ({
        ...demoProvider.capabilities(n),
        refreshCredentials: true,
      }),
      refreshCredentials: async (profile) => {
        if (!refreshOk)
          throw new ProviderError("Refresh token revoked", {
            retryable: false,
          });
        expect(profile.credentials?.refreshToken).toBe("old-refresh");
        return {
          accessToken: "new-access",
          refreshToken: null,
          expiresAt: new Date(Date.now() + 86_400_000 * 30),
        };
      },
    };
    try {
      const db = getDb();
      const profile = await createProfile(A.workspaceId, {
        networkType: "TIKTOK",
        name: `TT ${run}`,
        nativeName: null,
        nativeId: randomUUID(),
        providerKey: `refresh-${run}`,
        groupIds: [groupA],
      });
      const seed = async () =>
        db.socialProfile.update({
          where: { id: profile.id },
          data: {
            connectionStatus: "CONNECTED",
            accessTokenEncrypted: encryptSecret(
              "old-access",
              tokenContext(profile.id, "access"),
            ),
            refreshTokenEncrypted: encryptSecret(
              "old-refresh",
              tokenContext(profile.id, "refresh"),
            ),
            tokenExpiresAt: new Date(Date.now() + 3_600_000),
          },
        });
      await seed();
      await scheduleJobs(new Date(), scopeA());
      await runDueJobs({ media: null, ...scopeA() });
      const refreshed = await db.socialProfile.findUniqueOrThrow({
        where: { id: profile.id },
      });
      expect(
        decryptSecret(
          refreshed.accessTokenEncrypted!,
          tokenContext(profile.id, "access"),
        ),
      ).toBe("new-access");
      // No new refresh token returned: the old one is kept.
      expect(
        decryptSecret(
          refreshed.refreshTokenEncrypted!,
          tokenContext(profile.id, "refresh"),
        ),
      ).toBe("old-refresh");

      refreshOk = false;
      await seed();
      await scheduleJobs(new Date(), scopeA());
      await runDueJobs({ media: null, ...scopeA() });
      expect(
        (
          await db.socialProfile.findUniqueOrThrow({
            where: { id: profile.id },
          })
        ).connectionStatus,
      ).toBe("NEEDS_REAUTH");
    } finally {
      delete REAL_PROVIDERS.TIKTOK;
    }
  });
});

describe("workspace isolation of job views", () => {
  it("lists and counts only the workspace's own jobs", async () => {
    const mine = await jobsRepo.listJobs(A.workspaceId, { take: 500 });
    expect(mine.length).toBeGreaterThan(0);
    expect(await jobsRepo.listJobs(B.workspaceId, { take: 500 })).toEqual([]);
    const counts = await jobsRepo.countJobsByStatus(B.workspaceId, new Date(0));
    expect(Object.values(counts).every((n) => n === 0)).toBe(true);
    expect(await jobsRepo.findLastFinishedAt(B.workspaceId)).toBeNull();
    expect(await jobsRepo.findLastFinishedAt(A.workspaceId)).not.toBeNull();
  });
});
