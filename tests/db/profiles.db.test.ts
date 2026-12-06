/**
 * Social profiles, the provider layer and demo data against the LIVE
 * database (npm run test:db): plan limit, disconnect/remove, sync,
 * publishing a delivery, Load/Clear demo data, and that none of it can
 * reach another workspace. Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { subDays } from "date-fns";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { POST_TYPES } = await import("@/providers/networks");
const { listAuditLogs } = await import("@/server/repositories/audit-logs");
const profilesRepo = await import("@/server/repositories/social-profiles");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const connection = await import("@/server/services/profiles/connection");
const { publishDelivery } =
  await import("@/server/services/publishing/publish-delivery");
const demo = await import("@/server/services/demo-data");
const { lastCompleteDay } = await import("@/lib/metrics/time-zones");

type Actor = import("@/server/services/actor").Actor;

const run = randomUUID().slice(0, 8);
/** After every send time below: deliveries are only sent once due. */
const AFTER_SEND = new Date("2026-12-05T12:00:00Z");
const now = new Date();
const created = {
  users: [] as string[],
  workspaces: [] as string[],
  plans: [] as string[],
};
let asA: Actor;
let asB: Actor;
let asC: Actor;

async function makeActor(label: string): Promise<Actor> {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `profiles-${label}-${run}@test.invalid`,
    name: `Profiles ${label}`,
  });
  created.users.push(user.id);
  const workspace = await createWorkspaceForUser(user, {
    name: `Profiles ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return { workspaceId: workspace.id, userId: user.id, role: "OWNER" };
}

async function setProfileLimit(workspaceId: string, maxProfiles: number) {
  const db = getDb();
  const plan = await db.plan.create({
    data: {
      code: `TEST_${run}_${maxProfiles}_${created.plans.length}`,
      name: "Test plan",
      maxProfiles,
    },
  });
  created.plans.push(plan.id);
  await db.workspace.update({
    where: { id: workspaceId },
    data: { planId: plan.id },
  });
}

async function refused(promise: Promise<unknown>, message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UserError);
  if (message) expect((error as Error).message).toMatch(message);
}

beforeAll(async () => {
  asA = await makeActor("a");
  asB = await makeActor("b");
  asC = await makeActor("c");
});

afterAll(async () => {
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.plan.deleteMany({ where: { id: { in: created.plans } } });
  await db.$disconnect();
});

describe("demo profiles", () => {
  let profileId: string;

  it("adds a demo profile with 30 days of history and no tokens", async () => {
    const profile = await connection.addDemoProfile(
      asA,
      { network: "INSTAGRAM" },
      now,
    );
    profileId = profile.id;
    const db = getDb();
    const row = await db.socialProfile.findUniqueOrThrow({
      where: { id: profile.id },
    });
    expect(row.providerKey).toBe("demo");
    expect(row.connectionStatus).toBe("CONNECTED");
    expect(row.accessTokenEncrypted).toBeNull();
    expect(row.refreshTokenEncrypted).toBeNull();
    expect(row.lastSyncedAt?.getTime()).toBe(now.getTime());
    expect(row.demoData).toBe(false);

    const messages = await db.message.findMany({
      where: { profileId: profile.id },
    });
    expect(messages.length).toBeGreaterThan(20);
    expect(
      messages.every((m) => POST_TYPES[m.postType].network === "INSTAGRAM"),
    ).toBe(true);
    expect(messages.every((m) => m.workspaceId === asA.workspaceId)).toBe(true);
    expect(messages.some((m) => m.parentMessageId !== null)).toBe(true);
    // From 30 days ago to the last complete day in Instagram's own time
    // zone (PST/PDT, the doc's Profile Time Zone table): 29 or 30 days.
    const firstDay = subDays(now, 30).toISOString().slice(0, 10);
    const lastDay = lastCompleteDay("INSTAGRAM", now);
    const expectedDays =
      (Date.parse(lastDay) - Date.parse(firstDay)) / 86_400_000 + 1;
    expect([29, 30]).toContain(expectedDays);
    expect(
      await db.profileMetricDaily.count({ where: { profileId: profile.id } }),
    ).toBe(expectedDays);
    expect(
      await db.postMetricLifetime.count({
        where: { workspaceId: asA.workspaceId },
      }),
    ).toBeGreaterThan(0);

    const logs = await listAuditLogs(asA.workspaceId);
    expect(logs.map((l) => l.action)).toContain("profile.connected");
  });

  it("syncing again adds nothing new", async () => {
    const before = await getDb().message.count({ where: { profileId } });
    const result = await connection.syncSocialProfile(
      asA,
      { id: profileId },
      now,
    );
    expect(result.messages).toBe(0);
    expect(await getDb().message.count({ where: { profileId } })).toBe(before);
  });

  it("limits Google My Business history to 30 days", async () => {
    const profile = await connection.addDemoProfile(
      asC,
      { network: "GOOGLE_MY_BUSINESS" },
      now,
    );
    const oldest = await getDb().message.findFirst({
      where: { profileId: profile.id },
      orderBy: { createdTime: "asc" },
    });
    expect(oldest!.createdTime.getTime()).toBeGreaterThanOrEqual(
      now.getTime() - 30 * 86_400_000,
    );
  });

  it("another workspace can't see, disconnect, remove or sync it", async () => {
    expect(
      (await profilesRepo.listProfiles(asB.workspaceId)).map((p) => p.id),
    ).not.toContain(profileId);
    expect(
      await profilesRepo.findProfileForProvider(asB.workspaceId, profileId),
    ).toBeNull();
    expect(
      await profilesRepo.disconnectProfile(asB.workspaceId, profileId),
    ).toBe(false);
    expect(await profilesRepo.deleteProfile(asB.workspaceId, profileId)).toBe(
      false,
    );
    await refused(
      connection.disconnectSocialProfile(asB, { id: profileId }),
      /no longer exists/,
    );
    await refused(
      connection.removeSocialProfile(asB, { id: profileId }),
      /no longer exists/,
    );
    await refused(
      connection.syncSocialProfile(asB, { id: profileId }),
      /no longer exists/,
    );
    const row = await getDb().socialProfile.findUniqueOrThrow({
      where: { id: profileId },
    });
    expect(row.connectionStatus).toBe("CONNECTED");
  });

  it("disconnect keeps history, wipes tokens and stops counting", async () => {
    const db = getDb();
    await db.socialProfile.update({
      where: { id: profileId },
      data: {
        accessTokenEncrypted: "v1.x.y.z",
        refreshTokenEncrypted: "v1.x.y.z",
      },
    });
    const messages = await db.message.count({ where: { profileId } });
    const active = await profilesRepo.countActiveProfiles(asA.workspaceId);
    await connection.disconnectSocialProfile(asA, { id: profileId });
    const row = await db.socialProfile.findUniqueOrThrow({
      where: { id: profileId },
    });
    expect(row.connectionStatus).toBe("DISCONNECTED");
    expect(row.accessTokenEncrypted).toBeNull();
    expect(row.refreshTokenEncrypted).toBeNull();
    expect(await db.message.count({ where: { profileId } })).toBe(messages);
    expect(await profilesRepo.countActiveProfiles(asA.workspaceId)).toBe(
      active - 1,
    );
    await refused(
      connection.syncSocialProfile(asA, { id: profileId }),
      /can't be synced/,
    );
  });

  it("remove deletes the profile and its data", async () => {
    await connection.removeSocialProfile(asA, { id: profileId });
    const db = getDb();
    expect(
      await db.socialProfile.findUnique({ where: { id: profileId } }),
    ).toBeNull();
    expect(await db.message.count({ where: { profileId } })).toBe(0);
    expect(await db.profileMetricDaily.count({ where: { profileId } })).toBe(0);
    const actions = (await listAuditLogs(asA.workspaceId)).map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining(["profile.disconnected", "profile.removed"]),
    );
  });
});

describe("plan profile limit", () => {
  it("refuses a profile over the limit; disconnected ones don't count", async () => {
    await setProfileLimit(asB.workspaceId, 2);
    const first = await connection.addDemoProfile(
      asB,
      { network: "WHATSAPP" },
      now,
    );
    await connection.addDemoProfile(asB, { network: "BLUESKY" }, now);
    await refused(
      connection.addDemoProfile(asB, { network: "THREADS" }, now),
      /allows 2 connected profiles/,
    );
    await connection.disconnectSocialProfile(asB, { id: first.id });
    await connection.addDemoProfile(asB, { network: "THREADS" }, now);
    expect(await profilesRepo.countActiveProfiles(asB.workspaceId)).toBe(2);
  });

  it("two adds at once can't both pass the limit", async () => {
    await setProfileLimit(asB.workspaceId, 3);
    const results = await Promise.allSettled([
      connection.addDemoProfile(asB, { network: "TIKTOK" }, now),
      connection.addDemoProfile(asB, { network: "YOUTUBE" }, now),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await profilesRepo.countActiveProfiles(asB.workspaceId)).toBe(3);
  });

  it(
    "Load demo data creates only as many profiles as fit",
    { timeout: 240_000 },
    async () => {
      await setProfileLimit(asB.workspaceId, 5);
      const result = await demo.loadDemoData(asB, now);
      expect(result).toMatchObject({ status: "loaded", profiles: 2 });
      if (result.status === "loaded")
        expect(result.skippedNetworks).toHaveLength(11);
      expect(await profilesRepo.countActiveProfiles(asB.workspaceId)).toBe(5);
      await demo.clearDemoData(asB);
    },
  );
});

describe("publishing a delivery", () => {
  it("marks it PUBLISHED and stores a matching message, once", async () => {
    const profile = await connection.addDemoProfile(
      asA,
      { network: "LINKEDIN" },
      now,
    );
    const db = getDb();
    const group = await db.group.create({
      data: { workspaceId: asA.workspaceId, name: `Pub ${run}` },
    });
    const post = await db.publishingPost.create({
      data: {
        workspaceId: asA.workspaceId,
        groupId: group.id,
        text: "Hello from the test",
        isDraft: false,
        createdById: asA.userId,
        profiles: { create: { profileId: profile.id } },
        deliveries: {
          create: {
            profileId: profile.id,
            scheduledTime: new Date("2026-12-05T10:00:00Z"),
          },
        },
      },
      select: { id: true, deliveries: { select: { id: true } } },
    });
    const deliveryId = post.deliveries[0].id;

    expect(
      await publishDelivery(asB.workspaceId, deliveryId, undefined, AFTER_SEND),
    ).toMatchObject({
      status: "SKIPPED",
    });

    const outcome = await publishDelivery(
      asA.workspaceId,
      deliveryId,
      undefined,
      AFTER_SEND,
    );
    expect(outcome.status).toBe("PUBLISHED");
    const delivery = await db.postDelivery.findUniqueOrThrow({
      where: { id: deliveryId },
    });
    expect(delivery.deliveryStatus).toBe("PUBLISHED");
    const message = await db.message.findUniqueOrThrow({
      where: { id: delivery.publishedMessageId! },
    });
    expect(message).toMatchObject({
      workspaceId: asA.workspaceId,
      profileId: profile.id,
      publishingPostId: post.id,
      text: "Hello from the test",
      sentById: asA.userId,
    });
    expect(POST_TYPES[message.postType]).toMatchObject({
      network: "LINKEDIN",
      kind: "POST",
    });

    expect(
      await publishDelivery(asA.workspaceId, deliveryId, undefined, AFTER_SEND),
    ).toMatchObject({
      status: "SKIPPED",
    });
  });

  it("fails (doesn't fake) on a network that can't publish", async () => {
    const profile = await connection.addDemoProfile(
      asA,
      { network: "GOOGLE_PLAYSTORE" },
      now,
    );
    const db = getDb();
    const group = await db.group.findFirstOrThrow({
      where: { workspaceId: asA.workspaceId, name: `Pub ${run}` },
    });
    const post = await db.publishingPost.create({
      data: {
        workspaceId: asA.workspaceId,
        groupId: group.id,
        text: "Can't go out",
        isDraft: false,
        profiles: { create: { profileId: profile.id } },
        deliveries: {
          create: {
            profileId: profile.id,
            scheduledTime: new Date("2026-12-05T11:00:00Z"),
          },
        },
      },
      select: { deliveries: { select: { id: true } } },
    });
    const outcome = await publishDelivery(
      asA.workspaceId,
      post.deliveries[0].id,
      undefined,
      AFTER_SEND,
    );
    expect(outcome).toMatchObject({ status: "FAILED" });
    const delivery = await db.postDelivery.findUniqueOrThrow({
      where: { id: post.deliveries[0].id },
    });
    expect(delivery.deliveryStatus).toBe("FAILED");
    expect(delivery.errorMessage).toMatch(/publish is not supported/);
  });
});

describe("Load / Clear demo data", () => {
  let keptProfileId: string;

  it(
    "loads every network with 90 days of history, posts, cases and topics",
    { timeout: 240_000 },
    async () => {
      keptProfileId = (
        await connection.addDemoProfile(asC, { network: "FACEBOOK" }, now)
      ).id;
      const result = await demo.loadDemoData(asC, now);
      expect(result).toEqual({
        status: "loaded",
        profiles: 13,
        skippedNetworks: [],
      });

      const db = getDb();
      const ws = asC.workspaceId;
      const group = await db.group.findFirstOrThrow({
        where: { workspaceId: ws, demoData: true },
      });
      const profiles = await db.socialProfile.findMany({
        where: { workspaceId: ws, demoData: true },
      });
      expect(new Set(profiles.map((p) => p.networkType)).size).toBe(13);
      expect(
        await db.socialProfileGroup.count({ where: { groupId: group.id } }),
      ).toBe(13);

      const oldest = await db.message.findFirstOrThrow({
        where: { workspaceId: ws, profile: { demoData: true } },
        orderBy: { createdTime: "asc" },
      });
      expect(now.getTime() - oldest.createdTime.getTime()).toBeGreaterThan(
        85 * 86_400_000,
      );
      expect(
        await db.profileMetricDaily.count({ where: { workspaceId: ws } }),
      ).toBeGreaterThan(8 * 85);
      expect(
        await db.publishingPost.count({
          where: { workspaceId: ws, groupId: group.id, isDraft: false },
        }),
      ).toBeGreaterThan(9);
      expect(
        await db.postDelivery.count({
          where: { workspaceId: ws, deliveryStatus: "PENDING" },
        }),
      ).toBeGreaterThan(0);
      expect(
        await db.publishingPost.count({
          where: { workspaceId: ws, isDraft: true },
        }),
      ).toBe(1);
      expect(
        await db.case.count({ where: { workspaceId: ws } }),
      ).toBeGreaterThanOrEqual(3);
      const topics = await db.topic.findMany({
        where: { workspaceId: ws },
        select: { topicType: true, _count: { select: { messages: true } } },
      });
      expect(topics.map((t) => t.topicType).sort()).toEqual([
        "BRAND_HEALTH",
        "INDUSTRY_INSIGHTS",
      ]);
      expect(topics.every((t) => t._count.messages > 90)).toBe(true);
      expect(
        await db.listeningMessageTheme.count({ where: { workspaceId: ws } }),
      ).toBeGreaterThan(0);
    },
  );

  it("is idempotent", async () => {
    const db = getDb();
    const before = await db.message.count({
      where: { workspaceId: asC.workspaceId },
    });
    expect(await demo.loadDemoData(asC, now)).toEqual({
      status: "already_loaded",
    });
    expect(
      await db.message.count({ where: { workspaceId: asC.workspaceId } }),
    ).toBe(before);
    expect(
      await db.group.count({
        where: { workspaceId: asC.workspaceId, demoData: true },
      }),
    ).toBe(1);
  });

  it("another workspace's clear doesn't touch it", async () => {
    await demo.clearDemoData(asA);
    expect(
      await getDb().socialProfile.count({
        where: { workspaceId: asC.workspaceId, demoData: true },
      }),
    ).toBe(13);
  });

  it("clear removes only the demo data", { timeout: 120_000 }, async () => {
    await demo.clearDemoData(asC);
    const db = getDb();
    const ws = asC.workspaceId;
    expect(
      await db.socialProfile.count({
        where: { workspaceId: ws, demoData: true },
      }),
    ).toBe(0);
    expect(
      await db.group.count({ where: { workspaceId: ws, demoData: true } }),
    ).toBe(0);
    expect(await db.topic.count({ where: { workspaceId: ws } })).toBe(0);
    expect(await db.case.count({ where: { workspaceId: ws } })).toBe(0);
    expect(await db.publishingPost.count({ where: { workspaceId: ws } })).toBe(
      0,
    );
    const kept = await db.socialProfile.findUnique({
      where: { id: keptProfileId },
    });
    expect(kept).not.toBeNull();
    expect(
      await db.message.count({ where: { profileId: keptProfileId } }),
    ).toBeGreaterThan(0);
    const actions = (await listAuditLogs(ws)).map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining(["demo_data.loaded", "demo_data.cleared"]),
    );
    expect(await demo.demoDataStatus(ws)).toEqual({
      loaded: false,
      activeProfiles: 2,
    });
  });
});
