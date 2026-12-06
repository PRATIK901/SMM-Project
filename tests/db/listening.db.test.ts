/**
 * Listening against the LIVE database (npm run test:db): topics with the
 * plan's limit, collection from the Demo source, the doc-style messages and
 * metrics queries checked against the stored rows, the data-source and
 * repost rules, editing topics, and that nothing crosses workspaces.
 * Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });
vi.setConfig({ testTimeout: 120_000 });

const { getDb } = await import("@/server/db");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createProfile } = await import("@/server/repositories/social-profiles");
const { createGroup } = await import("@/server/repositories/groups");
const repo = await import("@/server/repositories/listening");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const topics = await import("@/server/services/listening/topics");
const { collectTopic } = await import("@/server/services/listening/collect");
const query = await import("@/server/services/listening/query");
const { parseListeningMessagesRequest, parseListeningMetricsRequest } =
  await import("@/lib/listening/request");
const { dataSourceFilters } = await import("@/lib/listening/filters");

type Actor = import("@/server/services/actor").Actor;
type TopicInput = import("@/lib/listening/topic").TopicInput;

const run = randomUUID().slice(0, 8);
const created = {
  users: [] as string[],
  workspaces: [] as string[],
  plans: [] as string[],
};
const NOW = new Date("2026-12-01T12:00:00Z");
let actorA: Actor;
let actorB: Actor;
let groupA: string;
let groupB: string;
let profileA: string;
let topicA: string;
let topicB: string;

async function makeActor(label: string): Promise<Actor> {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `listening-${label}-${run}@test.invalid`,
    name: `Listening ${label}`,
  });
  created.users.push(user.id);
  const workspace = await createWorkspaceForUser(user, {
    name: `Listening ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return { workspaceId: workspace.id, userId: user.id, role: "OWNER" };
}

function topicInput(groupId: string, over: Partial<TopicInput> = {}) {
  return {
    name: `Coffee ${run}`,
    topicType: "BRAND_HEALTH",
    description: "",
    groupId,
    keywords: ["cold brew", "oat milk"],
    keywordMode: "ANY",
    excludeTerms: ["giveaway"],
    networks: ["INSTAGRAM", "BLUESKY", "WWW", "TIKTOK"],
    themeGroups: [
      {
        name: "Drivers",
        themes: [{ name: "Price", keywords: ["price"] }],
      },
    ],
    ...over,
  } satisfies TopicInput;
}

const ALL_FIELDS = ["text", "network", "created_time"];

async function allMessages(workspaceId: string, topicId: string) {
  return getDb().listeningMessage.findMany({
    where: { workspaceId, topicId },
    include: { themes: true },
  });
}

beforeAll(async () => {
  actorA = await makeActor("a");
  actorB = await makeActor("b");
  groupA = (await createGroup(actorA.workspaceId, { name: `G ${run}` })).id;
  groupB = (await createGroup(actorB.workspaceId, { name: `G ${run}` })).id;
  profileA = (
    await createProfile(actorA.workspaceId, {
      networkType: "INSTAGRAM",
      name: `IG ${run}`,
      nativeName: "brand",
      nativeId: `ig_${run}`,
      providerKey: "demo",
      groupIds: [],
    })
  ).id;
  topicA = (await topics.createTopicForActor(actorA, topicInput(groupA), NOW))
    .id;
  topicB = (await topics.createTopicForActor(actorB, topicInput(groupB), NOW))
    .id;
});

afterAll(async () => {
  const db = getDb();
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.plan.deleteMany({ where: { id: { in: created.plans } } });
  await db.$disconnect();
});

describe("collection", () => {
  it("fills a new topic with matching public and connected messages", async () => {
    const rows = await allMessages(actorA.workspaceId, topicA);
    expect(rows.length).toBeGreaterThan(50);
    const publicRows = rows.filter((r) => r.customerProfileId === null);
    const own = rows.filter((r) => r.customerProfileId === profileA);
    expect(own.length).toBeGreaterThan(0);
    for (const r of publicRows) {
      const text = `${r.text ?? ""} ${r.keywords.join(" ")}`.toLowerCase();
      expect(text.includes("cold brew") || text.includes("oat milk")).toBe(
        true,
      );
      expect(r.text?.toLowerCase().includes("giveaway") ?? false).toBe(false);
      expect(["INSTAGRAM", "BLUESKY", "WWW", "TIKTOK"]).toContain(r.network);
    }
    const priced = rows.filter((r) => /\bprice\b/i.test(r.text ?? ""));
    expect(priced.length).toBeGreaterThan(0);
    expect(priced.every((r) => r.themes.length === 1)).toBe(true);
    const topic = await repo.findTopic(actorA.workspaceId, topicA);
    expect(topic?.lastCollectedAt).toEqual(NOW);
    expect(topic?.availabilityTime).toEqual(
      new Date(NOW.getTime() - 30 * 86_400_000),
    );
  });

  it("a second run stores nothing twice", async () => {
    const before = (await allMessages(actorA.workspaceId, topicA)).length;
    const result = await collectTopic(actorA.workspaceId, topicA, NOW);
    expect(result?.stored).toBe(0);
    expect((await allMessages(actorA.workspaceId, topicA)).length).toBe(before);
  });
});

describe("Topic Messages query", () => {
  it("pages and sorts like the doc", async () => {
    const total = (await allMessages(actorA.workspaceId, topicA)).filter(
      (m) => !(m.network === "BLUESKY" && m.isRepost),
    ).length;
    const page1 = await query.queryTopicMessages(
      actorA.workspaceId,
      topicA,
      parseListeningMessagesRequest({ fields: ALL_FIELDS, limit: 100 }),
    );
    expect(page1.paging).toEqual({
      current_page: 1,
      total_pages: Math.ceil(total / 100),
    });
    expect(page1.data).toHaveLength(Math.min(100, total));
    const times = page1.data.map((m) => String(m.created_time));
    expect([...times].sort().reverse()).toEqual(times);

    await expect(
      query.queryTopicMessages(
        actorA.workspaceId,
        topicA,
        parseListeningMessagesRequest({
          fields: ALL_FIELDS,
          page: Math.ceil(total / 50) + 1,
        }),
      ),
    ).rejects.toThrow("past the last page");

    const byLikes = await query.queryTopicMessages(
      actorA.workspaceId,
      topicA,
      parseListeningMessagesRequest({
        fields: ["guid"],
        metrics: ["likes"],
        sort: ["likes:desc"],
        limit: 20,
      }),
    );
    const likes = byLikes.data.map(
      (m) => (m.metrics as { likes: number | null }).likes ?? -1,
    );
    expect([...likes].sort((a, b) => b - a)).toEqual(likes);
  });

  it("filters with every operator kind", async () => {
    const all = await allMessages(actorA.workspaceId, topicA);
    const visible = all.filter((m) => !(m.network === "BLUESKY" && m.isRepost));
    const count = async (filters: string[], scale = false) =>
      (
        await query.findTopicMessagesPage(
          actorA.workspaceId,
          topicA,
          parseListeningMessagesRequest({
            fields: ["guid"],
            filters,
            scale_metrics_with_reposts: scale,
          }),
        )
      ).total;

    expect(await count(["network.eq(INSTAGRAM)"])).toBe(
      visible.filter((m) => m.network === "INSTAGRAM").length,
    );
    expect(await count(["network.neq(INSTAGRAM)"])).toBe(
      visible.filter((m) => m.network !== "INSTAGRAM").length,
    );
    expect(await count(["likes.gt(50)"])).toBe(
      visible.filter((m) => (m.likes ?? -1) > 50).length,
    );
    expect(await count(["likes.in(10..50)"])).toBe(
      visible.filter((m) => m.likes !== null && m.likes >= 10 && m.likes <= 50)
        .length,
    );
    expect(await count(["likes.in(10...50)"])).toBe(
      visible.filter((m) => m.likes !== null && m.likes >= 10 && m.likes < 50)
        .length,
    );
    expect(await count(["sentiment.eq(positive,negative)"])).toBe(
      visible.filter((m) =>
        ["POSITIVE", "NEGATIVE"].includes(m.sentiment ?? ""),
      ).length,
    );
    expect(await count(["visual_media.exists(true)"])).toBe(
      visible.filter(
        (m) => Array.isArray(m.visualMedia) && m.visualMedia.length > 0,
      ).length,
    );
    expect(await count(["text.match(oat milk)"])).toBe(
      visible.filter(
        (m) => /\boat\b/i.test(m.text ?? "") && /\bmilk\b/i.test(m.text ?? ""),
      ).length,
    );
    expect(await count(['text.match("cold brew" OR "oat milk")'])).toBe(
      visible.filter((m) => /cold brew|oat milk/i.test(m.text ?? "")).length,
    );
    expect(
      await count(["explicit_label.exists(false), explicit_label.eq(false)"]),
    ).toBe(visible.filter((m) => m.explicitLabel !== true).length);
    const pricedTheme = (await repo.findTopic(actorA.workspaceId, topicA))!
      .themeGroups[0]!.themes[0]!.id;
    expect(await count([`document.theme_ids.eq(${pricedTheme})`])).toBe(
      visible.filter((m) => m.themes.some((t) => t.themeId === pricedTheme))
        .length,
    );
    expect(await count(["hashtags.exists(true)"])).toBe(
      visible.filter((m) => m.hashtags.length > 0).length,
    );
  });

  it("data source: public only, connected only (the doc's profile filters)", async () => {
    const all = await allMessages(actorA.workspaceId, topicA);
    const count = async (filters: string[]) =>
      (
        await query.findTopicMessagesPage(
          actorA.workspaceId,
          topicA,
          parseListeningMessagesRequest({
            fields: ["guid"],
            filters,
            scale_metrics_with_reposts: true,
          }),
        )
      ).total;
    expect(await count(dataSourceFilters("public", [profileA]))).toBe(
      all.filter((m) => m.customerProfileId === null).length,
    );
    expect(await count(dataSourceFilters("connected", [profileA]))).toBe(
      all.filter((m) => m.customerProfileId === profileA).length,
    );
    expect(await count([])).toBe(all.length);
  });

  it("Bluesky reposts count only when scaling with reposts", async () => {
    const all = await allMessages(actorA.workspaceId, topicA);
    const reposts = all.filter((m) => m.network === "BLUESKY" && m.isRepost);
    expect(reposts.length).toBeGreaterThan(0);
    const volume = async (scale: boolean) =>
      (
        await query.queryTopicMetrics(
          actorA.workspaceId,
          topicA,
          parseListeningMetricsRequest({
            filters: ["network.eq(BLUESKY)"],
            metrics: ["message_count"],
            scale_metrics_with_reposts: scale,
          }),
        )
      ).data[0]!.metrics.messages_count;
    const bluesky = all.filter((m) => m.network === "BLUESKY").length;
    expect(await volume(true)).toBe(bluesky);
    expect(await volume(false)).toBe(bluesky - reposts.length);
  });
});

describe("Topic Metrics query", () => {
  it("totals match the stored messages", async () => {
    const all = (await allMessages(actorA.workspaceId, topicA)).filter(
      (m) => !(m.network === "BLUESKY" && m.isRepost),
    );
    const res = await query.queryTopicMetrics(
      actorA.workspaceId,
      topicA,
      parseListeningMetricsRequest({
        metrics: [
          "messages_count",
          "likes",
          "engagements",
          "authors_count",
          "from.followers_count",
          "positive_sentiments_count",
          "repost_count",
        ],
      }),
    );
    expect(res.data).toHaveLength(1);
    const m = res.data[0]!.metrics;
    const sum = (f: (x: (typeof all)[number]) => number | null) =>
      all.reduce((a, x) => a + (f(x) ?? 0), 0);
    expect(m.messages_count).toBe(all.length);
    expect(m.likes).toBe(sum((x) => x.likes));
    expect(m.engagements).toBe(sum((x) => x.engagements));
    expect(m.positive_sentiments_count).toBe(
      all.filter((x) => x.sentiment === "POSITIVE").length,
    );
    expect(m.repost_count).toBe(sum((x) => x.repostCount));

    // Authors: from.guid, else network + from.name; followers: each
    // author's latest count, once.
    const latest = new Map<string, { at: number; followers: number | null }>();
    for (const x of all) {
      const key =
        x.fromGuid ?? (x.fromName ? `${x.network}:${x.fromName}` : null);
      if (!key) continue;
      const prev = latest.get(key);
      if (!prev || x.createdTime.getTime() > prev.at) {
        latest.set(key, {
          at: x.createdTime.getTime(),
          followers: x.fromFollowersCount,
        });
      }
    }
    expect(m.authors_count).toBe(latest.size);
    expect(m["from.followers_count"]).toBe(
      [...latest.values()].reduce((a, v) => a + (v.followers ?? 0), 0),
    );
  });

  it("dimensions: by day in the time zone, sentiment, network, media type", async () => {
    const total = (
      await query.queryTopicMetrics(
        actorA.workspaceId,
        topicA,
        parseListeningMetricsRequest({ metrics: ["messages_count"] }),
      )
    ).data[0]!.metrics.messages_count!;

    const byDay = await query.queryTopicMetrics(
      actorA.workspaceId,
      topicA,
      parseListeningMetricsRequest({
        metrics: ["messages_count"],
        dimensions: ["created_time.by(day)", "sentiment"],
        timezone: "America/Chicago",
      }),
    );
    expect(
      byDay.data.reduce((a, r) => a + (r.metrics.messages_count ?? 0), 0),
    ).toBe(total);
    const first = byDay.data[0]!;
    expect(String(first.dimensions.created_time)).toMatch(
      /^\d{4}-\d{2}-\d{2}T00:00:00-0[56]:00$/,
    );
    expect(["positive", "neutral", "negative", "unclassified"]).toContain(
      first.dimensions.sentiment,
    );
    const days = byDay.data.map((r) => String(r.dimensions.created_time));
    expect([...days].sort()).toEqual(days);

    const byNetwork = await query.queryTopicMetrics(
      actorA.workspaceId,
      topicA,
      parseListeningMetricsRequest({
        metrics: ["messages_count"],
        dimensions: ["network"],
        sort: ["messages_count:desc"],
      }),
    );
    const counts = byNetwork.data.map((r) => r.metrics.messages_count!);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);

    const byMedia = await query.queryTopicMetrics(
      actorA.workspaceId,
      topicA,
      parseListeningMetricsRequest({
        metrics: ["messages_count"],
        dimensions: ["visual_media.media_type"],
      }),
    );
    const types = byMedia.data.map(
      (r) => r.dimensions["visual_media.media_type"],
    );
    expect(types).toContain(null);
    expect(
      types
        .filter((t) => t !== null)
        .every((t) => ["PHOTO", "VIDEO"].includes(String(t))),
    ).toBe(true);

    const byMonth = await query.queryTopicMetrics(
      actorA.workspaceId,
      topicA,
      parseListeningMetricsRequest({
        metrics: ["messages_count"],
        dimensions: ["created_time.by(month)"],
      }),
    );
    expect(
      byMonth.data.every((r) =>
        /^\d{4}-\d{2}-01T00:00:00Z$/.test(String(r.dimensions.created_time)),
      ),
    ).toBe(true);

    for (const dimensions of [
      ["explicit_label", "location.country", "language"],
      ["distribution_type", "location.city", "location.province"],
    ]) {
      const res = await query.queryTopicMetrics(
        actorA.workspaceId,
        topicA,
        parseListeningMetricsRequest({
          metrics: ["messages_count"],
          dimensions,
        }),
      );
      expect(
        res.data.reduce((a, r) => a + (r.metrics.messages_count ?? 0), 0),
      ).toBe(total);
    }
  });
});

describe("topics: limit, edits, isolation", () => {
  it("enforces the plan's topic limit", async () => {
    const db = getDb();
    const plan = await db.plan.create({
      data: { code: `TEST_${run}`, name: "Test", maxTopics: 1 },
    });
    created.plans.push(plan.id);
    const before = await db.workspace.findUniqueOrThrow({
      where: { id: actorB.workspaceId },
      select: { planId: true },
    });
    await db.workspace.update({
      where: { id: actorB.workspaceId },
      data: { planId: plan.id },
    });
    await expect(
      topics.createTopicForActor(
        actorB,
        topicInput(groupB, { name: "Second" }),
        NOW,
      ),
    ).rejects.toThrow("Your plan allows 1 listening topic");
    expect(await repo.countTopics(actorB.workspaceId)).toBe(1);
    await db.workspace.update({
      where: { id: actorB.workspaceId },
      data: { planId: before.planId },
    });
  });

  it("can't use another workspace's group", async () => {
    await expect(
      topics.createTopicForActor(actorA, topicInput(groupB), NOW),
    ).rejects.toThrow("Choose a group from this workspace");
  });

  it("a changed query collects again; changed themes are re-applied", async () => {
    await topics.updateTopicForActor(
      actorA,
      { ...topicInput(groupA, { keywords: ["oat milk"] }), id: topicA },
      NOW,
    );
    const rows = await allMessages(actorA.workspaceId, topicA);
    const pub = rows.filter((r) => r.customerProfileId === null);
    expect(pub.length).toBeGreaterThan(0);
    expect(
      pub.every((r) =>
        `${r.text ?? ""} ${r.keywords.join(" ")}`
          .toLowerCase()
          .includes("oat milk"),
      ),
    ).toBe(true);

    const topic = (await repo.findTopic(actorA.workspaceId, topicA))!;
    const theme = topic.themeGroups[0]!.themes[0]!;
    await topics.updateTopicForActor(
      actorA,
      {
        ...topicInput(groupA, {
          keywords: ["oat milk"],
          themeGroups: [
            {
              id: topic.themeGroups[0]!.id,
              name: "Drivers",
              themes: [{ id: theme.id, name: "Mentions", keywords: ["oat"] }],
            },
          ],
        }),
        id: topicA,
      },
      NOW,
    );
    const after = await allMessages(actorA.workspaceId, topicA);
    expect(after.length).toBe(rows.length); // not collected again
    expect(
      after.every((r) => r.themes.some((t) => t.themeId === theme.id)),
    ).toBe(true);
  });

  it("theme ids from another topic aren't taken over", async () => {
    const foreign = (await repo.findTopic(actorB.workspaceId, topicB))!
      .themeGroups[0]!;
    await topics.updateTopicForActor(
      actorA,
      {
        ...topicInput(groupA, {
          keywords: ["oat milk"],
          themeGroups: [
            {
              id: foreign.id,
              name: "Taken?",
              themes: [
                { id: foreign.themes[0]!.id, name: "Taken?", keywords: ["x"] },
              ],
            },
          ],
        }),
        id: topicA,
      },
      NOW,
    );
    const b = (await repo.findTopic(actorB.workspaceId, topicB))!;
    expect(b.themeGroups[0]!.name).toBe("Drivers");
    expect(b.themeGroups[0]!.themes[0]!.name).toBe("Price");
    const a = (await repo.findTopic(actorA.workspaceId, topicA))!;
    expect(a.themeGroups[0]!.id).not.toBe(foreign.id);
  });

  it("no read or write crosses workspaces", async () => {
    await expect(
      query.queryTopicMessages(
        actorB.workspaceId,
        topicA,
        parseListeningMessagesRequest({ fields: ["guid"] }),
      ),
    ).rejects.toThrow("Topic not found");
    await expect(
      query.queryTopicMetrics(
        actorB.workspaceId,
        topicA,
        parseListeningMetricsRequest({ metrics: ["messages_count"] }),
      ),
    ).rejects.toThrow("Topic not found");
    expect(await repo.findTopic(actorB.workspaceId, topicA)).toBeNull();
    expect(
      await repo.updateTopic(
        actorB.workspaceId,
        topicA,
        { ...topicInput(groupB), keywordMode: "ANY" },
        getDb(),
      ),
    ).toBe(false);
    expect(await repo.deleteTopic(actorB.workspaceId, topicA)).toBe(false);
    expect(await repo.deleteTopicMessages(actorB.workspaceId, topicA)).toBe(0);
    await expect(topics.deleteTopicForActor(actorB, topicA)).rejects.toThrow(
      "no longer exists",
    );
    // B's messages query with A's ids sees nothing of A.
    const ids = (await allMessages(actorA.workspaceId, topicA)).map(
      (m) => m.id,
    );
    expect(await repo.findListeningMessages(actorB.workspaceId, ids)).toEqual(
      [],
    );
    expect(await repo.findTopic(actorA.workspaceId, topicA)).not.toBeNull();
    // A's connected profile never appears in B's topic.
    const bRows = await allMessages(actorB.workspaceId, topicB);
    expect(bRows.some((r) => r.customerProfileId === profileA)).toBe(false);
  });

  it("deleting a topic removes its messages", async () => {
    await topics.deleteTopicForActor(actorB, topicB);
    expect(await allMessages(actorB.workspaceId, topicB)).toEqual([]);
  });
});
