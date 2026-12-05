/**
 * Publishing against the LIVE database (npm run test:db): fan-out, rounding,
 * the same-group rule, dropped profiles, the monthly limit, Publish now,
 * rescheduling, deleting, the scheduler, and workspace isolation.
 * Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const { createProfile } = await import("@/server/repositories/social-profiles");
const repo = await import("@/server/repositories/publishing");
const posts = await import("@/server/services/publishing/posts");
const { publishDelivery } =
  await import("@/server/services/publishing/publish-delivery");
const { publishDueDeliveries } =
  await import("@/server/services/publishing/due");
const { postInputSchema } = await import("@/lib/publishing/schemas");
const { REAL_PROVIDERS, demoProvider } = await import("@/providers/registry");

type Actor = import("@/server/services/actor").Actor;

const run = randomUUID().slice(0, 8);
const created = {
  users: [] as string[],
  workspaces: [] as string[],
  plans: [] as string[],
};
const DAY = 86_400_000;
const now = new Date();
/** A future time with seconds, in the next month or so. */
const future = (days: number, seconds = 0) =>
  new Date(
    Math.floor((now.getTime() + days * DAY) / 60_000) * 60_000 + seconds * 1000,
  );
const ctx = { timeZone: "UTC", now };

let A: Actor;
let B: Actor;
let groupA: string;
let groupA2: string;
let groupB: string;
let ig: string;
let fb: string;
let li: string; // in groupA2 only
let other: string; // in workspace B
let noMedia: string; // a profile whose provider can't post media
let video: string;
let photo: string;

async function makeActor(label: string): Promise<Actor> {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `publishing-${label}-${run}@test.invalid`,
    name: `Publishing ${label}`,
  });
  created.users.push(user.id);
  const workspace = await createWorkspaceForUser(user, {
    name: `Publishing ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return { workspaceId: workspace.id, userId: user.id, role: "OWNER" };
}

async function group(actor: Actor, name: string) {
  return (
    await getDb().group.create({
      data: { workspaceId: actor.workspaceId, name: `${name} ${run}` },
    })
  ).id;
}

async function profile(
  actor: Actor,
  networkType: "INSTAGRAM" | "FACEBOOK" | "LINKEDIN",
  groupIds: string[],
  providerKey = "demo",
) {
  return (
    await createProfile(actor.workspaceId, {
      networkType,
      name: `${networkType} ${run}`,
      nativeName: null,
      nativeId: randomUUID(),
      providerKey,
      groupIds,
    })
  ).id;
}

async function asset(actor: Actor, mediaType: "PHOTO" | "VIDEO") {
  const id = randomUUID();
  await getDb().mediaAsset.create({
    data: {
      id,
      workspaceId: actor.workspaceId,
      storagePath: `${actor.workspaceId}/${id}`,
      contentType: mediaType === "VIDEO" ? "video/mp4" : "image/png",
      sizeBytes: BigInt(100),
      originalFilename: mediaType === "VIDEO" ? "clip.mp4" : "photo.png",
      mediaType,
    },
  });
  return id;
}

/** Validates like the Server Action, then saves. */
function save(actor: Actor, input: Record<string, unknown>, at = ctx) {
  const parsed = postInputSchema.parse({
    networkTexts: [],
    media: [],
    tagIds: [],
    scheduledTimes: [],
    text: "Hello",
    ...input,
  });
  return posts.savePost(actor, parsed, at);
}

async function saved(promise: ReturnType<typeof save>) {
  const result = await promise;
  if (result.status !== "saved") throw new Error("expected saved");
  return result;
}

async function refused(promise: Promise<unknown>, message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UserError);
  if (message) expect((error as Error).message).toMatch(message);
}

async function setLimit(actor: Actor, limit: number | null) {
  const db = getDb();
  const plan = await db.plan.create({
    data: {
      code: `TEST_${run}_${created.plans.length}`,
      name: "Test plan",
      maxScheduledPostsPerMonth: limit,
    },
  });
  created.plans.push(plan.id);
  await db.workspace.update({
    where: { id: actor.workspaceId },
    data: { planId: plan.id },
  });
}

const deliveriesOf = (postId: string) =>
  getDb().postDelivery.findMany({
    where: { publishingPostId: postId },
    orderBy: [{ scheduledTime: "asc" }, { profileId: "asc" }],
  });

beforeAll(async () => {
  A = await makeActor("a");
  B = await makeActor("b");
  groupA = await group(A, "Main");
  groupA2 = await group(A, "Other");
  groupB = await group(B, "B");
  ig = await profile(A, "INSTAGRAM", [groupA]);
  fb = await profile(A, "FACEBOOK", [groupA]);
  li = await profile(A, "LINKEDIN", [groupA2]);
  other = await profile(B, "INSTAGRAM", [groupB]);
  // A LinkedIn adapter that publishes but can't post media.
  REAL_PROVIDERS.LINKEDIN = {
    ...demoProvider,
    key: `nomedia-${run}`,
    capabilities: (network) => ({
      ...demoProvider.capabilities(network),
      uploadMedia: false,
    }),
  };
  noMedia = await profile(A, "LINKEDIN", [groupA], `nomedia-${run}`);
  video = await asset(A, "VIDEO");
  photo = await asset(A, "PHOTO");
});

afterAll(async () => {
  delete REAL_PROVIDERS.LINKEDIN;
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  // Messages point at posts (NoAction FK): unlink before workspaces go.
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
  await db.plan.deleteMany({ where: { id: { in: created.plans } } });
  await db.$disconnect();
});

describe("fan-out and rounding", () => {
  it("2 profiles × 2 times → 1 post, 4 deliveries, seconds dropped", async () => {
    const t1 = future(3, 42);
    const t2 = future(4, 59);
    const result = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig, fb],
        intent: "schedule",
        scheduledTimes: [t1.toISOString(), t2.toISOString()],
      }),
    );
    expect(result.deliveries).toBe(4);

    const db = getDb();
    const post = await db.publishingPost.findUniqueOrThrow({
      where: { id: result.postId },
      include: { profiles: true },
    });
    expect(post.isDraft).toBe(false);
    expect(post.groupId).toBe(groupA);
    expect(post.profiles.map((p) => p.profileId).sort()).toEqual(
      [ig, fb].sort(),
    );

    const deliveries = await deliveriesOf(result.postId);
    expect(deliveries).toHaveLength(4);
    const minute = (d: Date) =>
      new Date(Math.floor(d.getTime() / 60_000) * 60_000);
    expect(
      new Set(deliveries.map((d) => d.scheduledTime.toISOString())),
    ).toEqual(new Set([minute(t1).toISOString(), minute(t2).toISOString()]));
    expect(deliveries.every((d) => d.scheduledTime.getUTCSeconds() === 0)).toBe(
      true,
    );
    expect(deliveries.every((d) => d.deliveryStatus === "PENDING")).toBe(true);
    for (const p of [ig, fb]) {
      expect(deliveries.filter((d) => d.profileId === p)).toHaveLength(2);
    }
  });

  it("refuses past times and the current minute", async () => {
    await refused(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "schedule",
        scheduledTimes: [new Date(now.getTime() - 60_000).toISOString()],
      }),
      /must be in the future/,
    );
    await refused(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "schedule",
        scheduledTimes: [
          new Date(
            Math.floor(now.getTime() / 60_000) * 60_000 + 59_000,
          ).toISOString(),
        ],
      }),
      /must be in the future/,
    );
  });

  it("a draft without times has no deliveries; a draft with times is never sent", async () => {
    const draft = await saved(
      save(A, { groupId: groupA, profileIds: [ig], intent: "draft" }),
    );
    expect(await deliveriesOf(draft.postId)).toHaveLength(0);

    const dated = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "draft",
        scheduledTimes: [future(2).toISOString()],
      }),
    );
    const [delivery] = await deliveriesOf(dated.postId);
    expect(await publishDelivery(A.workspaceId, delivery!.id)).toMatchObject({
      status: "SKIPPED",
    });
  });
});

describe("the same-group rule", () => {
  it("refuses a profile from another group", async () => {
    await refused(
      save(A, {
        groupId: groupA,
        profileIds: [ig, li],
        intent: "draft",
      }),
      /same group/,
    );
  });

  it("refuses a profile from another workspace", async () => {
    await refused(
      save(A, { groupId: groupA, profileIds: [other], intent: "draft" }),
      /same group/,
    );
    await refused(
      save(A, { groupId: groupB, profileIds: [other], intent: "draft" }),
      /group no longer exists/,
    );
  });

  it("accepts profiles that are all in the group", async () => {
    const result = await saved(
      save(A, { groupId: groupA2, profileIds: [li], intent: "draft" }),
    );
    expect(result.postId).toBeTruthy();
  });
});

describe("media, Facebook tracking, tags and per-network text", () => {
  it("warns before dropping profiles that can't take the media", async () => {
    const input = {
      groupId: groupA,
      profileIds: [ig, noMedia],
      intent: "schedule",
      scheduledTimes: [future(5).toISOString()],
      media: [{ mediaId: photo, facebook: null }],
    };
    const first = await save(A, input);
    expect(first).toEqual({
      status: "needs_confirmation",
      dropped: [
        expect.objectContaining({
          id: noMedia,
          network: "LINKEDIN",
          reason: "can't post media",
        }),
      ],
    });
    // Nothing was saved yet.
    expect(
      await getDb().publishingPostMedia.count({
        where: { mediaAssetId: photo },
      }),
    ).toBe(0);

    const second = await saved(
      save(A, { ...input, acknowledgeDroppedProfiles: true }),
    );
    expect(second.dropped.map((d) => d.id)).toEqual([noMedia]);
    const deliveries = await deliveriesOf(second.postId);
    expect(deliveries.map((d) => d.profileId)).toEqual([ig]);
  });

  it("refuses when every profile would be dropped", async () => {
    await refused(
      save(A, {
        groupId: groupA,
        profileIds: [noMedia],
        intent: "draft",
        media: [{ mediaId: photo, facebook: null }],
      }),
      /None of the selected profiles/,
    );
  });

  it("keeps media order, and Facebook tracking only on Facebook videos", async () => {
    const tracking = { universalVideoId: "EP8", customLabels: ["A", "B"] };
    const withFb = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig, fb],
        intent: "draft",
        media: [
          { mediaId: video, facebook: tracking },
          { mediaId: photo, facebook: tracking },
        ],
      }),
    );
    const rows = await getDb().publishingPostMedia.findMany({
      where: { publishingPostId: withFb.postId },
      orderBy: { position: "asc" },
    });
    expect(rows.map((r) => [r.mediaAssetId, r.position])).toEqual([
      [video, 0],
      [photo, 1],
    ]);
    expect(rows[0]).toMatchObject({
      facebookUniversalVideoId: "EP8",
      facebookCustomLabels: ["A", "B"],
    });
    expect(rows[1]).toMatchObject({
      facebookUniversalVideoId: null,
      facebookCustomLabels: [],
    });

    const noFb = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "draft",
        media: [{ mediaId: video, facebook: tracking }],
      }),
    );
    const [row] = await getDb().publishingPostMedia.findMany({
      where: { publishingPostId: noFb.postId },
    });
    expect(row).toMatchObject({
      facebookUniversalVideoId: null,
      facebookCustomLabels: [],
    });
  });

  it("only active tags available in the group", async () => {
    const db = getDb();
    const any = await db.tag.create({
      data: {
        workspaceId: A.workspaceId,
        text: `any ${run}`,
        type: "LABEL",
        anyGroup: true,
      },
    });
    const elsewhere = await db.tag.create({
      data: { workspaceId: A.workspaceId, text: `g2 ${run}`, type: "LABEL" },
    });
    await db.tagGroup.create({
      data: {
        workspaceId: A.workspaceId,
        tagId: elsewhere.id,
        groupId: groupA2,
      },
    });
    const archived = await db.tag.create({
      data: {
        workspaceId: A.workspaceId,
        text: `old ${run}`,
        type: "LABEL",
        anyGroup: true,
        active: false,
      },
    });
    const base = { groupId: groupA, profileIds: [ig], intent: "draft" };
    await saved(save(A, { ...base, tagIds: [any.id] }));
    await refused(save(A, { ...base, tagIds: [elsewhere.id] }), /tag/);
    await refused(save(A, { ...base, tagIds: [archived.id] }), /tag/);
  });

  it("stores text overrides only for networks on the post", async () => {
    const result = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "draft",
        networkTexts: [
          { network: "INSTAGRAM", text: "For Instagram" },
          { network: "TWITTER", text: "Not on this post" },
        ],
      }),
    );
    const texts = await getDb().publishingPostNetworkText.findMany({
      where: { publishingPostId: result.postId },
    });
    expect(texts.map((t) => [t.network, t.text])).toEqual([
      ["INSTAGRAM", "For Instagram"],
    ]);
  });
});

describe("Publish now", () => {
  it("sends at the current minute, with the network's own text", async () => {
    const result = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig, fb],
        text: "Everyone",
        networkTexts: [{ network: "FACEBOOK", text: "Facebook only" }],
        media: [{ mediaId: video, facebook: null }],
        intent: "publish_now",
      }),
    );
    expect(result.published.map((p) => p.status)).toEqual([
      "PUBLISHED",
      "PUBLISHED",
    ]);
    const deliveries = await getDb().postDelivery.findMany({
      where: { publishingPostId: result.postId },
      include: { publishedMessage: true, profile: true },
    });
    for (const d of deliveries) {
      expect(d.deliveryStatus).toBe("PUBLISHED");
      expect(d.scheduledTime.getTime()).toBe(
        Math.floor(now.getTime() / 60_000) * 60_000,
      );
      expect(d.publishedMessage?.publishingPostId).toBe(result.postId);
      expect(d.publishedMessage?.text).toBe(
        d.profile.networkType === "FACEBOOK" ? "Facebook only" : "Everyone",
      );
    }

    // A sent post can't be edited or deleted any more.
    await refused(
      save(A, {
        postId: result.postId,
        groupId: groupA,
        profileIds: [ig],
        intent: "draft",
      }),
      /already been sent/,
    );
    await refused(
      posts.deletePost(A, { postId: result.postId }),
      /has been sent/,
    );
    await refused(
      posts.rescheduleDelivery(
        A,
        {
          deliveryId: deliveries[0]!.id,
          scheduledTime: future(9).toISOString(),
        },
        ctx,
      ),
      /Sent posts/,
    );
  });
});

describe("editing, rescheduling and deleting", () => {
  it("editing replaces profiles and deliveries", async () => {
    const first = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig, fb],
        intent: "schedule",
        scheduledTimes: [future(6).toISOString()],
      }),
    );
    const edited = await saved(
      save(A, {
        postId: first.postId,
        groupId: groupA,
        profileIds: [fb],
        text: "Edited",
        intent: "schedule",
        scheduledTimes: [future(7).toISOString(), future(8).toISOString()],
      }),
    );
    expect(edited.postId).toBe(first.postId);
    const deliveries = await deliveriesOf(first.postId);
    expect(deliveries).toHaveLength(2);
    expect(deliveries.every((d) => d.profileId === fb)).toBe(true);
    const post = await getDb().publishingPost.findUniqueOrThrow({
      where: { id: first.postId },
    });
    expect(post.text).toBe("Edited");
  });

  it("reschedules with rounding; refuses the past and duplicates; retries failed ones", async () => {
    const result = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "schedule",
        scheduledTimes: [future(10).toISOString(), future(11).toISOString()],
      }),
    );
    const [d1, d2] = await deliveriesOf(result.postId);
    const target = future(12, 33);
    const moved = await posts.rescheduleDelivery(
      A,
      { deliveryId: d1!.id, scheduledTime: target.toISOString() },
      ctx,
    );
    expect(moved.scheduledTime.getUTCSeconds()).toBe(0);
    await refused(
      posts.rescheduleDelivery(
        A,
        {
          deliveryId: d1!.id,
          scheduledTime: new Date(now.getTime() - DAY).toISOString(),
        },
        ctx,
      ),
      /future/,
    );
    await refused(
      posts.rescheduleDelivery(
        A,
        { deliveryId: d1!.id, scheduledTime: d2!.scheduledTime.toISOString() },
        ctx,
      ),
      /already scheduled/,
    );

    await getDb().postDelivery.update({
      where: { id: d2!.id },
      data: { deliveryStatus: "FAILED", errorMessage: "Boom" },
    });
    await posts.rescheduleDelivery(
      A,
      { deliveryId: d2!.id, scheduledTime: future(13).toISOString() },
      ctx,
    );
    const retried = await getDb().postDelivery.findUniqueOrThrow({
      where: { id: d2!.id },
    });
    expect(retried).toMatchObject({
      deliveryStatus: "PENDING",
      errorMessage: null,
    });
  });

  it("deleting the last delivery of a scheduled post deletes the post; a draft stays", async () => {
    const scheduled = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "schedule",
        scheduledTimes: [future(14).toISOString()],
      }),
    );
    const [only] = await deliveriesOf(scheduled.postId);
    await posts.deleteDelivery(A, { deliveryId: only!.id });
    expect(
      await getDb().publishingPost.count({ where: { id: scheduled.postId } }),
    ).toBe(0);

    const draft = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "draft",
        scheduledTimes: [future(14).toISOString()],
      }),
    );
    const [dd] = await deliveriesOf(draft.postId);
    await posts.deleteDelivery(A, { deliveryId: dd!.id });
    expect(
      await getDb().publishingPost.count({ where: { id: draft.postId } }),
    ).toBe(1);
  });

  it("another workspace can't edit, reschedule or delete", async () => {
    const result = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "schedule",
        scheduledTimes: [future(15).toISOString()],
      }),
    );
    const [d] = await deliveriesOf(result.postId);
    await refused(
      save(B, {
        postId: result.postId,
        groupId: groupB,
        profileIds: [other],
        intent: "draft",
      }),
      /no longer exists/,
    );
    await refused(
      posts.rescheduleDelivery(
        B,
        { deliveryId: d!.id, scheduledTime: future(16).toISOString() },
        ctx,
      ),
      /no longer exists/,
    );
    await refused(
      posts.deleteDelivery(B, { deliveryId: d!.id }),
      /no longer exists/,
    );
    await refused(
      posts.deletePost(B, { postId: result.postId }),
      /no longer exists/,
    );
    expect(await repo.findPostForEdit(B.workspaceId, result.postId)).toBeNull();
    expect((await deliveriesOf(result.postId))[0]!.scheduledTime).toEqual(
      d!.scheduledTime,
    );
  });
});

describe("monthly scheduled-post limit", () => {
  let C: Actor;
  let gC: string;
  let p1: string;
  let p2: string;
  beforeAll(async () => {
    C = await makeActor("c");
    gC = await group(C, "C");
    p1 = await profile(C, "INSTAGRAM", [gC]);
    p2 = await profile(C, "FACEBOOK", [gC]);
    await setLimit(C, 3);
  });

  // A fixed month ahead, so other tests' dates don't interfere.
  const inMonth = (day: number) =>
    new Date(Date.UTC(now.getUTCFullYear() + 1, 4, day, 9, 0));
  const schedule = (profileIds: string[], times: Date[]) =>
    save(C, {
      groupId: gC,
      profileIds,
      intent: "schedule",
      scheduledTimes: times.map((t) => t.toISOString()),
    });

  it("counts every delivery in its send month; drafts don't count", async () => {
    await saved(schedule([p1, p2], [inMonth(3)])); // 2 of 3
    await saved(
      save(C, {
        groupId: gC,
        profileIds: [p1, p2],
        intent: "draft",
        scheduledTimes: [inMonth(4).toISOString()],
      }),
    );
    await refused(
      schedule([p1, p2], [inMonth(5)]),
      /allows 3 scheduled posts a month/,
    ); // would be 4
    const ok = await saved(schedule([p1], [inMonth(6)])); // 3 of 3
    await refused(schedule([p1], [inMonth(7)]), /already has 3/);
    // Another month is fine.
    await saved(
      schedule(
        [p1, p2],
        [new Date(Date.UTC(now.getUTCFullYear() + 1, 5, 3, 9, 0))],
      ),
    );

    // Moving a delivery within the full month is fine; into it from another month isn't.
    const [d] = await deliveriesOf(ok.postId);
    await posts.rescheduleDelivery(
      C,
      { deliveryId: d!.id, scheduledTime: inMonth(20).toISOString() },
      ctx,
    );
    const june = await saved(
      schedule(
        [p1],
        [new Date(Date.UTC(now.getUTCFullYear() + 1, 5, 10, 9, 0))],
      ),
    );
    const [j] = await deliveriesOf(june.postId);
    await refused(
      posts.rescheduleDelivery(
        C,
        { deliveryId: j!.id, scheduledTime: inMonth(21).toISOString() },
        ctx,
      ),
      /allows 3/,
    );
  });

  it("two saves at once can't both pass the limit", async () => {
    await setLimit(C, null);
    const D = await makeActor("d");
    const gD = await group(D, "D");
    const pD = await profile(D, "INSTAGRAM", [gD]);
    await setLimit(D, 1);
    const at = (h: number) =>
      new Date(Date.UTC(now.getUTCFullYear() + 1, 7, 1, h, 0)).toISOString();
    const results = await Promise.allSettled([
      save(D, {
        groupId: gD,
        profileIds: [pD],
        intent: "schedule",
        scheduledTimes: [at(9)],
      }),
      save(D, {
        groupId: gD,
        profileIds: [pD],
        intent: "schedule",
        scheduledTimes: [at(10)],
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });
});

describe("the scheduler", () => {
  afterEach(() => undefined);

  it("sends due deliveries of non-draft posts only", async () => {
    const live = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "schedule",
        scheduledTimes: [future(20).toISOString()],
      }),
    );
    const draft = await saved(
      save(A, {
        groupId: groupA,
        profileIds: [ig],
        intent: "draft",
        scheduledTimes: [future(20).toISOString()],
      }),
    );
    // Pretend both came due long ago, so only these two are due at that time.
    const past = new Date("2001-01-01T00:00:00Z");
    await getDb().postDelivery.updateMany({
      where: { publishingPostId: { in: [live.postId, draft.postId] } },
      data: { scheduledTime: past },
    });
    const result = await publishDueDeliveries(new Date("2001-01-01T00:01:00Z"));
    expect(result).toEqual({ due: 1, published: 1, failed: 0, skipped: 0 });
    const [sent] = await deliveriesOf(live.postId);
    const [kept] = await deliveriesOf(draft.postId);
    expect(sent!.deliveryStatus).toBe("PUBLISHED");
    expect(kept!.deliveryStatus).toBe("PENDING");
    // Running again sends nothing twice.
    expect(
      await publishDueDeliveries(new Date("2001-01-01T00:01:00Z")),
    ).toMatchObject({ due: 0 });
  });
});
