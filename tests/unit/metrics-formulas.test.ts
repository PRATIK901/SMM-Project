// @vitest-environment node
import { describe, expect, it } from "vitest";

import { METRIC_CATALOG } from "@/lib/metrics/catalog";
import {
  calculatedMetrics,
  evaluateCalculated,
  formatMetricValue,
} from "@/lib/metrics/formulas";

/**
 * Every calculated metric in the doc, checked against values worked out by
 * hand. Where the doc's tables have no metric for a term, the value is null
 * (shown as "—").
 */

describe("X (Twitter)", () => {
  const profile = {
    likes: 40,
    comments_count: 10,
    shares_count: 5,
    post_link_clicks: 20,
    post_content_clicks_other: 15,
    engagements_other: 10,
    impressions: 2000,
  };
  it("profile: Followers, Engagements, ER per Follower / Impression, CTR", () => {
    // Engagements = 40 + 10 + 5 + 20 + 15 + 10 = 100
    expect(evaluateCalculated("TWITTER", "profile", profile, 500)).toEqual({
      Followers: 500,
      Engagements: 100,
      "Engagement Rate (per Follower)": 0.2, // 100 / 500
      "Engagement Rate (per Impression)": 0.05, // 100 / 2000
      "Click-Through Rate": 0.01, // 20 / 2000
    });
  });
  it("post: Engagements, ER per Follower / Impression, CTR", () => {
    const post = Object.fromEntries(
      Object.entries(profile).map(([k, v]) => [`lifetime.${k}`, v]),
    );
    expect(evaluateCalculated("TWITTER", "post", post, 400)).toEqual({
      Engagements: 100,
      "Engagement Rate (per Follower)": 0.25, // 100 / 400
      "Engagement Rate (per Impression)": 0.05,
      "Click-Through Rate": 0.01,
    });
  });
});

describe("Facebook", () => {
  it("profile: Fans, Engagements, ER per Follower / Impression, CTR", () => {
    const values = {
      reactions: 30,
      comments_count: 12,
      shares_count: 8,
      post_link_clicks: 25,
      post_content_clicks_other: 25,
      impressions: 4000,
    };
    // Engagements = 30 + 12 + 8 + 25 + 25 = 100
    expect(evaluateCalculated("FACEBOOK", "profile", values, 1000)).toEqual({
      Fans: 1000,
      Engagements: 100,
      "Engagement Rate (per Follower)": 0.1,
      "Engagement Rate (per Impression)": 0.025,
      "Click-Through Rate": 25 / 4000,
    });
  });
  it("post: adds ER per Reach", () => {
    const values = {
      "lifetime.reactions": 6,
      "lifetime.comments_count": 2,
      "lifetime.shares_count": 1,
      "lifetime.post_link_clicks": 1,
      "lifetime.post_content_clicks_other": 0,
      "lifetime.impressions": 200,
      "lifetime.impressions_unique": 50,
    };
    // Engagements = 6 + 2 + 1 + 1 + 0 = 10
    expect(evaluateCalculated("FACEBOOK", "post", values, 100)).toEqual({
      Engagements: 10,
      "Engagement Rate (per Follower)": 0.1,
      "Engagement Rate (per Impression)": 0.05,
      "Engagement Rate (per Reach)": 0.2,
      "Click-Through Rate": 0.005,
    });
  });
});

describe("Instagram", () => {
  it("profile: Engagements include saves and story replies", () => {
    const values = {
      likes: 50,
      comments_count: 20,
      shares_count: 10,
      saves: 15,
      story_replies: 5,
      impressions: 1000,
    };
    // Engagements = 50 + 20 + 10 + 15 + 5 = 100
    expect(evaluateCalculated("INSTAGRAM", "profile", values, 2000)).toEqual({
      Followers: 2000,
      Engagements: 100,
      "Engagement Rate (per Follower)": 0.05,
      "Engagement Rate (per Impression)": 0.1,
    });
  });
  it("post: comments counted once although Story Replies shares their key; no CTR (no link clicks metric)", () => {
    const values = {
      "lifetime.likes": 30,
      "lifetime.comments_count": 10,
      "lifetime.shares_count": 5,
      "lifetime.saves": 5,
      "lifetime.impressions": 500,
      "lifetime.impressions_unique": 250,
    };
    // Engagements = 30 + 10 + 5 + 5 = 50 (comments once)
    expect(evaluateCalculated("INSTAGRAM", "post", values, 1000)).toEqual({
      Engagements: 50,
      "Engagement Rate (per Follower)": 0.05,
      "Engagement Rate (per Impression)": 0.1,
      "Engagement Rate (per Reach)": 0.2,
      "Click-Through Rate": null,
    });
    const ctr = calculatedMetrics("INSTAGRAM", "post").find(
      (f) => f.name === "Click-Through Rate",
    )!;
    expect(ctr.unavailable).toMatch(/Post Link Clicks/);
  });
});

describe("LinkedIn", () => {
  it("profile: Engagements with Post Clicks (All)", () => {
    const values = {
      reactions: 20,
      comments_count: 5,
      shares_count: 5,
      post_content_clicks: 30,
      impressions: 600,
    };
    // Engagements = 20 + 5 + 5 + 30 = 60
    expect(evaluateCalculated("LINKEDIN", "profile", values, 300)).toEqual({
      Followers: 300,
      Engagements: 60,
      "Engagement Rate (per Follower)": 0.2,
      "Engagement Rate (per Impression)": 0.1,
    });
  });
  it("post: ER per Reach uses unique impressions", () => {
    const values = {
      "lifetime.reactions": 4,
      "lifetime.comments_count": 1,
      "lifetime.shares_count": 0,
      "lifetime.post_content_clicks": 5,
      "lifetime.impressions": 100,
      "lifetime.impressions_unique": 40,
    };
    expect(evaluateCalculated("LINKEDIN", "post", values, 200)).toEqual({
      Engagements: 10,
      "Engagement Rate (per Follower)": 0.05,
      "Engagement Rate (per Impression)": 0.1,
      "Engagement Rate (per Reach)": 0.25,
    });
  });
});

describe("YouTube", () => {
  it("profile: Net Follower Growth; video engagements need metrics the doc doesn't list for profiles", () => {
    expect(
      evaluateCalculated(
        "YOUTUBE",
        "profile",
        { followers_gained: 30, followers_lost: 12 },
        null,
      ),
    ).toEqual({
      "Net Follower Growth": 18,
      "Video Engagements": null,
      "Video Engagements Per View": null,
    });
  });
  it("post: Content Click Other, Video Reactions, Video Engagements, per view", () => {
    const values = {
      "lifetime.comments_count": 4,
      "lifetime.likes": 20,
      "lifetime.dislikes": 2,
      "lifetime.shares_count": 3,
      "lifetime.subscribers_gained": 5,
      "lifetime.annotation_clicks": 1,
      "lifetime.card_clicks": 5,
      "lifetime.video_views": 400,
    };
    // Video Engagements = 4 + 20 + 2 + 3 + 5 + 1 + 5 = 40
    expect(evaluateCalculated("YOUTUBE", "post", values, null)).toEqual({
      "Content Click Other": 6,
      "Video Reactions": 22,
      "Video Engagements": 40,
      "Video Engagements Per View": 0.1,
    });
  });
});

describe("Pinterest", () => {
  it("Net Follower Growth comes from owned profile metrics", () => {
    expect(
      evaluateCalculated(
        "PINTEREST",
        "profile",
        { followers_gained: 9, followers_lost: 14 },
        null,
      ),
    ).toEqual({ "Net Follower Growth": -5 });
    expect(evaluateCalculated("PINTEREST", "post", {}, null)).toEqual({});
  });
});

describe("Threads", () => {
  it("profile: Shares = Reposts + Quotes; Engagements = Likes + Replies + Shares", () => {
    expect(
      evaluateCalculated(
        "THREADS",
        "profile",
        { reposts_count: 3, quotes_count: 2, likes: 40, comments_count: 15 },
        null,
      ),
    ).toEqual({ Shares: 5, Engagements: 60 });
  });
  it("post: Engagements and ER per Impression", () => {
    expect(
      evaluateCalculated(
        "THREADS",
        "post",
        {
          "lifetime.reactions": 12,
          "lifetime.comments_count": 3,
          "lifetime.shares_count": 5,
          "lifetime.impressions": 400,
        },
        null,
      ),
    ).toEqual({ Engagements: 20, "Engagement Rate (per Impression)": 0.05 });
  });
});

describe("TikTok", () => {
  it("profile and post: Engagements; the doc lists no Impressions metric for TikTok", () => {
    expect(
      evaluateCalculated(
        "TIKTOK",
        "profile",
        { likes_total: 70, comments_count_total: 20, shares_count_total: 10 },
        null,
      ),
    ).toEqual({ Engagements: 100, "Engagement Rate (per Impression)": null });
    expect(
      evaluateCalculated(
        "TIKTOK",
        "post",
        {
          "lifetime.likes": 7,
          "lifetime.comments_count": 2,
          "lifetime.shares_count": 1,
        },
        null,
      ),
    ).toEqual({ Engagements: 10, "Engagement Rate (per Impression)": null });
  });
});

describe("Bluesky", () => {
  it("post: Shares = Reposts + Quotes; Engagements = Replies + Reactions + Shares", () => {
    expect(
      evaluateCalculated(
        "BLUESKY",
        "post",
        {
          "lifetime.reposts_count": 4,
          "lifetime.quotes_count": 1,
          "lifetime.comments_count": 6,
          "lifetime.reactions": 9,
        },
        null,
      ),
    ).toEqual({ Shares: 5, Engagements: 20 });
  });
});

describe("edge cases", () => {
  it("divide by zero and missing denominators are null and show —", () => {
    const out = evaluateCalculated(
      "TWITTER",
      "profile",
      { likes: 5, impressions: 0 },
      0,
    );
    expect(out["Engagement Rate (per Follower)"]).toBeNull();
    expect(out["Engagement Rate (per Impression)"]).toBeNull();
    expect(out["Click-Through Rate"]).toBeNull();
    expect(
      evaluateCalculated("TWITTER", "profile", { likes: 5 }, null)[
        "Engagement Rate (per Follower)"
      ],
    ).toBeNull();
    expect(formatMetricValue(null, "percent")).toBe("—");
    expect(formatMetricValue(Number.NaN)).toBe("—");
  });

  it("a sum with no data at all is null; partial data counts missing terms as 0", () => {
    expect(evaluateCalculated("TIKTOK", "post", {}, null).Engagements).toBe(
      null,
    );
    expect(
      evaluateCalculated("TIKTOK", "post", { "lifetime.likes": 3 }, null)
        .Engagements,
    ).toBe(3);
  });

  it("formats counts, percentages and per-view ratios", () => {
    expect(formatMetricValue(12345)).toBe("12,345");
    expect(formatMetricValue(0.0525, "percent")).toBe("5.25%");
    expect(formatMetricValue(0.1, "decimal")).toBe("0.100");
  });

  it("every calculated metric in the catalog is covered and keeps the doc's formula text", () => {
    for (const [network, catalog] of Object.entries(METRIC_CATALOG)) {
      const n = network as keyof typeof METRIC_CATALOG;
      const all = [
        ...calculatedMetrics(n, "profile"),
        ...calculatedMetrics(n, "post"),
      ];
      expect(all.length).toBe(
        catalog.calculatedProfileMetrics.length +
          catalog.calculatedPostMetrics.length,
      );
      for (const f of all) {
        expect(f.terms.length > 0 || f.op === "followers", f.name).toBe(true);
      }
    }
  });
});

describe("premium calculated metrics", () => {
  it("a formula using a premium metric is premium, and hidden without premium analytics", () => {
    const youtube = calculatedMetrics("YOUTUBE", "post");
    const premium = Object.fromEntries(youtube.map((f) => [f.name, f.premium]));
    // Annotation Clicks and Card Clicks are "Premium Analytics Required".
    expect(premium).toEqual({
      "Content Click Other": true,
      "Video Reactions": false,
      "Video Engagements": true,
      "Video Engagements Per View": true,
    });
    const values = {
      "lifetime.likes": 20,
      "lifetime.dislikes": 2,
      "lifetime.annotation_clicks": 1,
      "lifetime.card_clicks": 5,
    };
    expect(
      evaluateCalculated("YOUTUBE", "post", values, null, {
        includePremium: false,
      }),
    ).toEqual({
      "Content Click Other": null,
      "Video Reactions": 22,
      "Video Engagements": null,
      "Video Engagements Per View": null,
    });
  });
});
