/**
 * Analytics against the LIVE database (npm run test:db): the doc-style
 * query service (profiles and posts, paging, limits, premium metrics), the
 * reports' figures checked by hand, and that no read reaches another
 * workspace. Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });
vi.setConfig({ testTimeout: 60_000 });

const { getDb } = await import("@/server/db");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createProfile } = await import("@/server/repositories/social-profiles");
const { storeProviderMessages } =
  await import("@/server/repositories/messages");
const { upsertProfileMetricsDaily, addPostMetricSnapshots } =
  await import("@/server/repositories/metrics");
const repo = await import("@/server/repositories/analytics");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const query = await import("@/server/services/analytics/query");
const reports = await import("@/server/services/analytics/reports");
const { parsePostAnalyticsRequest, parseProfileAnalyticsRequest } =
  await import("@/lib/analytics/request");

type ProviderMessage = import("@/providers/types").ProviderMessage;

const run = randomUUID().slice(0, 8);
const created = { users: [] as string[], workspaces: [] as string[] };
let A: string;
let B: string;
let profileA: string;
let profileB: string;
let tagA: string;
let tagB: string;
const post: Record<string, string> = {};

async function makeWorkspace(label: string) {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `analytics-${label}-${run}@test.invalid`,
    name: `Analytics ${label}`,
  });
  created.users.push(user.id);
  const workspace = await createWorkspaceForUser(user, {
    name: `Analytics ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return workspace.id;
}

function tweet(guid: string, createdTime: string): ProviderMessage {
  return {
    guid: `${run}_${guid}`,
    postType: "TWEET",
    contentCategory: "TEXT",
    text: `Post ${guid}`,
    title: null,
    permaLink: `https://example.test/${guid}`,
    fromGuid: "brand",
    fromName: "Brand",
    fromScreenName: "brand",
    fromProfilePicture: null,
    createdTime: new Date(createdTime),
    languageCode: "en",
    hashtags: [],
    clickthroughLink: null,
    reviewRatings: null,
    isBoosted: null,
    pinterestBoardName: null,
    visualMedia: [],
    parentGuid: null,
    sentByProfile: true,
  };
}

const day = (
  date: string,
  values: Record<string, number>,
): { date: string; metrics: Record<string, number> } => ({
  date,
  metrics: values,
});

beforeAll(async () => {
  A = await makeWorkspace("a");
  B = await makeWorkspace("b");
  const newProfile = (workspaceId: string) =>
    createProfile(workspaceId, {
      networkType: "TWITTER",
      name: `X ${run}`,
      nativeName: "brand",
      nativeId: randomUUID(),
      providerKey: "demo",
      groupIds: [],
    });
  profileA = (await newProfile(A)).id;
  profileB = (await newProfile(B)).id;

  // Previous period (Nov 1-2) and this period (Nov 3-4) for A.
  await upsertProfileMetricsDaily(A, profileA, [
    day("2026-11-01", {
      "lifetime_snapshot.followers_count": 900,
      impressions: 500,
      likes: 20,
      comments_count: 5,
      net_follower_growth: 4,
    }),
    day("2026-11-02", { impressions: 500, likes: 30, net_follower_growth: 6 }),
    day("2026-11-03", {
      "lifetime_snapshot.followers_count": 1000,
      impressions: 1000,
      likes: 40,
      comments_count: 10,
      shares_count: 5,
      post_link_clicks: 20,
      post_content_clicks_other: 15,
      engagements_other: 10,
      net_follower_growth: 10,
      post_media_views: 77, // premium
    }),
    day("2026-11-04", {
      // No followers_count: the last available one (1000) counts.
      impressions: 1000,
      likes: 60,
      comments_count: 10,
      shares_count: 5,
      post_link_clicks: 20,
      post_content_clicks_other: 5,
      engagements_other: 0,
      net_follower_growth: 5,
    }),
  ]);
  await upsertProfileMetricsDaily(B, profileB, [
    day("2026-11-03", {
      "lifetime_snapshot.followers_count": 999_999,
      impressions: 999_999,
      likes: 999_999,
    }),
  ]);

  const db = getDb();
  tagA = (
    await db.tag.create({
      data: { workspaceId: A, text: `Launch ${run}`, type: "CAMPAIGN" },
    })
  ).id;
  tagB = (
    await db.tag.create({
      data: { workspaceId: B, text: `B ${run}`, type: "CAMPAIGN" },
    })
  ).id;

  const stored = await storeProviderMessages(
    A,
    { id: profileA, networkType: "TWITTER" },
    [
      tweet("p1", "2026-11-03T10:00:00Z"),
      tweet("p2", "2026-11-04T10:00:00Z"),
      tweet("old", "2026-10-01T10:00:00Z"),
    ],
  );
  for (const s of stored) post[s.message.guid.slice(run.length + 1)] = s.id;
  const bStored = await storeProviderMessages(
    B,
    { id: profileB, networkType: "TWITTER" },
    [tweet("b1", "2026-11-03T12:00:00Z")],
  );
  post.b1 = bStored[0]!.id;
  await db.messageTag.create({
    data: { workspaceId: A, messageId: post.p1!, tagId: tagA },
  });
  await db.messageTag.create({
    data: { workspaceId: B, messageId: post.b1!, tagId: tagB },
  });

  // p1 has two snapshots: the later one counts.
  await addPostMetricSnapshots(
    A,
    [{ messageId: post.p1!, metrics: { "lifetime.impressions": 1 } }],
    new Date("2026-11-03T12:00:00Z"),
  );
  await addPostMetricSnapshots(
    A,
    [
      {
        messageId: post.p1!,
        metrics: {
          "lifetime.impressions": 400,
          "lifetime.likes": 30,
          "lifetime.comments_count": 5,
          "lifetime.shares_count": 5,
          "lifetime.post_link_clicks": 8,
          "lifetime.post_content_clicks_other": 2,
          "lifetime.engagements_other": 0,
        },
      },
      {
        messageId: post.p2!,
        metrics: {
          "lifetime.impressions": 100,
          "lifetime.likes": 5,
          "lifetime.post_media_views": 9, // premium
        },
      },
    ],
    new Date("2026-11-05T12:00:00Z"),
  );
  await addPostMetricSnapshots(
    B,
    [{ messageId: post.b1!, metrics: { "lifetime.impressions": 999_999 } }],
    new Date("2026-11-05T12:00:00Z"),
  );
});

afterAll(async () => {
  const db = getDb();
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.$disconnect();
});

async function setPlan(workspaceId: string, code: string) {
  const db = getDb();
  const plan = await db.plan.findUniqueOrThrow({ where: { code } });
  await db.workspace.update({
    where: { id: workspaceId },
    data: { planId: plan.id },
  });
}

describe("workspace isolation", () => {
  it("repositories never read another workspace's profiles, days, followers or posts", async () => {
    const range = { start: "2026-11-01", end: "2026-11-30" };
    expect(await repo.findProfileMetricDays(A, [profileB], range)).toEqual([]);
    expect((await repo.findLastFollowers(A, [profileB], range)).size).toBe(0);
    expect(await repo.findAnalyticsProfiles(A, [profileB])).toEqual([]);
    expect(
      await repo.findAnalyticsPosts(A, {
        profileIds: [profileA, profileB],
        createdFrom: new Date("2026-11-01T00:00:00Z"),
        createdTo: new Date("2026-12-01T00:00:00Z"),
        take: 100,
      }),
    ).not.toContainEqual(expect.objectContaining({ id: post.b1 }));
    // B's tag on A's request matches nothing.
    expect(
      await repo.findAnalyticsPosts(A, {
        profileIds: [profileA],
        createdFrom: new Date("2026-11-01T00:00:00Z"),
        createdTo: new Date("2026-12-01T00:00:00Z"),
        tagIds: [tagB],
        take: 100,
      }),
    ).toEqual([]);
  });

  it("the query service refuses another workspace's profile ids", async () => {
    await expect(
      query.queryProfileAnalytics(
        A,
        parseProfileAnalyticsRequest({
          filters: [
            `customer_profile_id.eq(${profileA}, ${profileB})`,
            "reporting_period.in(2026-11-01..2026-11-30)",
          ],
          metrics: ["impressions"],
        }),
      ),
    ).rejects.toThrow(/weren't found in this workspace/);
  });

  it("reports only count the workspace's own data", async () => {
    const scope = await reports.reportScope(
      A,
      { profiles: [], from: "2026-11-03", to: "2026-11-04" },
      new Date(),
    );
    expect(scope.profiles.map((p) => p.id)).toEqual([profileA]);
    await expect(
      reports.reportScope(
        A,
        { profiles: [profileB], from: "2026-11-03", to: "2026-11-04" },
        new Date(),
      ),
    ).rejects.toThrow();
  });
});

describe("profile analytics query", () => {
  const request = (extra: object = {}) =>
    parseProfileAnalyticsRequest({
      filters: [
        `customer_profile_id.eq(${profileA})`,
        "reporting_period.in(2026-11-01..2026-11-04)",
      ],
      metrics: ["impressions", "likes"],
      ...extra,
    });

  it("returns one row per profile per day, in the doc's shape", async () => {
    const result = await query.queryProfileAnalytics(A, request());
    expect(result.paging).toEqual({ current_page: 1, total_pages: 1 });
    expect(result.data).toHaveLength(4);
    expect(result.data[2]).toEqual({
      dimensions: {
        "reporting_period.by(day)": "2026-11-03",
        customer_profile_id: profileA,
      },
      metrics: { impressions: 1000, likes: 40 },
    });
  });

  it("pages, and a page past the last one is an error", async () => {
    const page2 = await query.queryProfileAnalytics(
      A,
      request({ limit: 3, page: 2 }),
    );
    expect(page2.paging).toEqual({ current_page: 2, total_pages: 2 });
    expect(page2.data).toHaveLength(1);
    await expect(
      query.queryProfileAnalytics(A, request({ limit: 3, page: 3 })),
    ).rejects.toThrow(/past the last page/);
  });

  it("premium metrics need a plan with premium analytics", async () => {
    await setPlan(A, "FREE");
    await expect(
      query.queryProfileAnalytics(
        A,
        request({ metrics: ["post_media_views"] }),
      ),
    ).rejects.toThrow(/premium analytics/);
    await setPlan(A, "PRO");
    const result = await query.queryProfileAnalytics(
      A,
      request({ metrics: ["post_media_views"] }),
    );
    expect(result.data[2]!.metrics).toEqual({ post_media_views: 77 });
    await setPlan(A, "FREE");
  });

  it("refuses metrics the network doesn't have", async () => {
    await expect(
      query.queryProfileAnalytics(A, request({ metrics: ["story_replies"] })),
    ).rejects.toThrow(/No selected profile's network/);
  });
});

describe("post analytics query", () => {
  const request = (extra: object = {}, filters: string[] = []) =>
    parsePostAnalyticsRequest({
      filters: [
        `customer_profile_id.eq(${profileA})`,
        "created_time.in(2026-11-01..2026-11-30)",
        ...filters,
      ],
      metrics: ["lifetime.impressions", "lifetime.likes"],
      ...extra,
    });

  it("returns published posts with their latest lifetime metrics", async () => {
    const result = await query.queryPostAnalytics(
      A,
      request({
        fields: ["guid", "created_time", "perma_link", "internal.tags.id"],
      }),
    );
    expect(result.paging).toEqual({ current_page: 1, total_pages: 1 });
    expect(result.data).toEqual([
      {
        guid: `${run}_p2`,
        created_time: "2026-11-04T10:00:00.000Z",
        perma_link: "https://example.test/p2",
        internal: { tags: [] },
        metrics: { "lifetime.impressions": 100, "lifetime.likes": 5 },
      },
      {
        guid: `${run}_p1`,
        created_time: "2026-11-03T10:00:00.000Z",
        perma_link: "https://example.test/p1",
        internal: { tags: [{ id: tagA }] },
        metrics: { "lifetime.impressions": 400, "lifetime.likes": 30 },
      },
    ]);
  });

  it("filters by tag and guid, and sorts by a metric", async () => {
    const tagged = await query.queryPostAnalytics(
      A,
      request({}, [`internal.tags.id.eq(${tagA})`]),
    );
    expect(tagged.data.map((p) => p.guid)).toEqual([`${run}_p1`]);
    const notP1 = await query.queryPostAnalytics(
      A,
      request({}, [`guid.neq(${run}_p1)`]),
    );
    expect(notP1.data.map((p) => p.guid)).toEqual([`${run}_p2`]);
    const ascending = await query.queryPostAnalytics(
      A,
      request({ sort: ["lifetime.impressions:asc"] }),
    );
    expect(ascending.data.map((p) => p.guid)).toEqual([
      `${run}_p2`,
      `${run}_p1`,
    ]);
  });
});

describe("reports (hand-computed)", () => {
  async function scope() {
    return reports.reportScope(
      A,
      { profiles: [], from: "2026-11-03", to: "2026-11-04" },
      new Date(),
    );
  }

  it("Profile Performance: totals, formulas and the previous period", async () => {
    const report = await reports.profilePerformanceReport(A, await scope());
    expect(report.previousPeriod).toEqual({
      start: "2026-11-01",
      end: "2026-11-02",
    });
    const value = Object.fromEntries(
      report.summary.map((s) => [s.key, [s.value, s.previous]]),
    );
    // Engagements (X) = Likes + @Replies + Reposts + Post Link Clicks +
    // Other Post Clicks + Other Engagements
    //   Nov 3: 40 + 10 + 5 + 20 + 15 + 10 = 100; Nov 4: 60 + 10 + 5 + 20 + 5 = 100
    //   previous: Nov 1: 20 + 5 = 25; Nov 2: 30 → 55
    expect(value).toEqual({
      followers: [1000, 900],
      net_follower_growth: [15, 10],
      impressions: [2000, 1000],
      engagements: [200, 55],
      engagement_rate: [0.1, 0.055],
      posts_sent: [null, null],
    });
    expect(report.summary.find((s) => s.key === "impressions")!.change).toBe(1);
    expect(report.trend).toEqual([
      {
        date: "2026-11-03",
        impressions: 1000,
        engagements: 100,
        netFollowerGrowth: 10,
      },
      {
        date: "2026-11-04",
        impressions: 1000,
        engagements: 100,
        netFollowerGrowth: 5,
      },
    ]);
    expect(report.byProfile[0]!.engagementRate).toBe(0.1);
  });

  it("X report: ER per Follower uses the last available followers count; premium hidden on Free", async () => {
    const report = await reports.networkReport(A, await scope(), "TWITTER");
    const calc = Object.fromEntries(
      report.calculatedProfileMetrics.map((m) => [m.label, m.value]),
    );
    expect(calc).toEqual({
      Followers: 1000,
      Engagements: 200,
      "Engagement Rate (per Follower)": 0.2, // 200 / 1000
      "Engagement Rate (per Impression)": 0.1, // 200 / 2000
      "Click-Through Rate": 0.02, // 40 / 2000
    });
    expect(report.profileMetrics.map((m) => m.key)).not.toContain(
      "post_media_views",
    );
    expect(report.lockedMetrics).toContain("Media Views");
    expect(report.timeZoneLabel).toMatch(/UTC/);
    expect(report.posts.count).toBe(2);
  });

  it("Post Performance: columns, formulas per post, sort", async () => {
    const report = await reports.postPerformanceReport(
      A,
      await scope(),
      {
        tags: [],
        postTypes: [],
        categories: [],
        columns: [
          "lifetime.impressions",
          "calc:Engagements",
          "calc:Engagement Rate (per Follower)",
        ],
        sort: "calc:Engagements:desc",
      },
      "UTC",
    );
    expect(report.rows.map((r) => [r.guid, r.values])).toEqual([
      [
        `${run}_p1`,
        {
          "lifetime.impressions": 400,
          // 30 + 5 + 5 + 8 + 2 + 0 = 50; followers 1000
          "calc:Engagements": 50,
          "calc:Engagement Rate (per Follower)": 0.05,
        },
      ],
      [
        `${run}_p2`,
        {
          "lifetime.impressions": 100,
          "calc:Engagements": 5,
          "calc:Engagement Rate (per Follower)": 0.005,
        },
      ],
    ]);
    expect(report.columns.map((c) => c.key)).not.toContain(
      "lifetime.post_media_views",
    );
  });

  it("Tag Performance groups posts by tag", async () => {
    const report = await reports.tagPerformanceReport(A, await scope(), "UTC");
    expect(report.rows).toEqual([
      {
        id: tagA,
        text: `Launch ${run}`,
        posts: 1,
        impressions: 400,
        engagements: 50,
        engagementRate: 0.125,
        videoViews: null,
      },
      {
        id: null,
        text: "No tag",
        posts: 1,
        impressions: 100,
        engagements: 5,
        engagementRate: 0.05,
        videoViews: null,
      },
    ]);
  });
});
