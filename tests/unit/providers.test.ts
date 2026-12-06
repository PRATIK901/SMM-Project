// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { Network, PostType } from "@/generated/prisma/enums";
import { getMetricCatalog } from "@/lib/metrics/catalog";
import { demoListeningMessages } from "@/providers/demo/listening";
import {
  demoMessagesBetween,
  demoMessagesForDay,
} from "@/providers/demo/messages";
import {
  demoPostMetricKeys,
  demoProfileMetricKeys,
  demoProfileMetricsForDay,
} from "@/providers/demo/metrics";
import { createRandom, hashSeed } from "@/providers/demo/random";
import {
  NotImplementedProviderError,
  UnsupportedCapabilityError,
} from "@/providers/errors";
import {
  hasMessageField,
  MESSAGE_HISTORY_LIMIT_DAYS,
  NETWORKS,
  POST_TYPES,
  postTypesFor,
  PUBLISHING_NETWORKS,
  replyPostTypeFor,
} from "@/providers/networks";
import { twitterProvider } from "@/providers/networks/twitter";
import {
  capabilitiesFor,
  DEMO_PROVIDER_KEY,
  demoProvider,
  getProvider,
  getRealProvider,
  REAL_PROVIDERS,
} from "@/providers/registry";
import { CAPABILITIES, type ProfileContext } from "@/providers/types";
import { demographicKind } from "@/lib/metrics/demographics";
import { REFERENCE_DOC_PATH } from "../helpers/reference-metrics";

const DOC = readFileSync(REFERENCE_DOC_PATH, "utf8");

/** Network names as the doc's Post Types table writes them. */
const DOC_POST_TYPE_NETWORKS: Record<string, Network> = {
  X: "TWITTER",
  Facebook: "FACEBOOK",
  Instagram: "INSTAGRAM",
  TikTok: "TIKTOK",
  Pinterest: "PINTEREST",
  AppleAppStore: "APPLE_APPSTORE",
  Bluesky: "BLUESKY",
  GoogleMyBusiness: "GOOGLE_MY_BUSINESS",
  GooglePlayStore: "GOOGLE_PLAYSTORE",
  LinkedIn: "LINKEDIN",
  Threads: "THREADS",
  Whatsapp: "WHATSAPP",
  YouTube: "YOUTUBE",
};

function docPostTypes() {
  const lines = DOC.split(/\r?\n/);
  const start = lines.indexOf("Network\tpost_type value\tDescription");
  const rows: { network: string; type: string; description: string }[] = [];
  for (const line of lines.slice(start + 1)) {
    const parts = line.split("\t");
    if (parts.length !== 3 || !/^[A-Z_]+$/.test(parts[1])) break;
    rows.push({ network: parts[0], type: parts[1], description: parts[2] });
  }
  return rows;
}

function profile(network: Network, nativeId = "123456789"): ProfileContext {
  return {
    network,
    nativeId,
    name: "Northwind Coffee",
    nativeName: "northwindcoffee",
    credentials: null,
  };
}

const NINETY_DAYS = {
  since: new Date("2026-09-05T00:00:00Z"),
  until: new Date("2026-12-04T00:00:00Z"),
};

describe("network facts match the reference doc", () => {
  it("POST_TYPES is exactly the doc's Post Types table", () => {
    const rows = docPostTypes();
    expect(rows.length).toBe(Object.keys(POST_TYPES).length);
    for (const row of rows) {
      const info = POST_TYPES[row.type as PostType];
      expect(info, row.type).toBeDefined();
      expect(info.network).toBe(DOC_POST_TYPE_NETWORKS[row.network]);
      expect(info.description).toBe(row.description);
    }
  });

  it("every network has at least one post type", () => {
    for (const network of NETWORKS) {
      expect(postTypesFor(network).length, network).toBeGreaterThan(0);
    }
  });

  it("reply types stay on the same network", () => {
    for (const type of Object.keys(POST_TYPES) as PostType[]) {
      const reply = replyPostTypeFor(type);
      if (reply)
        expect(POST_TYPES[reply].network).toBe(POST_TYPES[type].network);
    }
    expect(replyPostTypeFor("GOOGLE_PLAYSTORE_REVIEW")).toBe(
      "GOOGLE_PLAYSTORE_REVIEW_REPLY",
    );
    expect(replyPostTypeFor("TWITTER_DIRECT_MESSAGE")).toBe(
      "TWITTER_DIRECT_MESSAGE",
    );
    expect(replyPostTypeFor("FACEBOOK_RATING")).toBeNull();
    expect(replyPostTypeFor("PINTEREST_PIN")).toBeNull();
  });

  it("publishing networks are the doc's list", () => {
    expect(DOC).toContain(
      "Supports the following profile types: Instagram Business and Creator, Facebook Pages, Threads, X, LinkedIn Pages and Personal, YouTube, TikTok, Pinterest, and Google My Business",
    );
    expect([...PUBLISHING_NETWORKS].sort()).toEqual([
      "FACEBOOK",
      "GOOGLE_MY_BUSINESS",
      "INSTAGRAM",
      "LINKEDIN",
      "PINTEREST",
      "THREADS",
      "TIKTOK",
      "TWITTER",
      "YOUTUBE",
    ]);
  });

  it("Google My Business history is limited to 30 days, as the doc says", () => {
    expect(DOC).toContain("will be limited to the last 30 days");
    expect(MESSAGE_HISTORY_LIMIT_DAYS.GOOGLE_MY_BUSINESS).toBe(30);
  });
});

describe("seeded random", () => {
  it("is stable for a seed and differs between seeds", () => {
    const a = createRandom(hashSeed("x", 1));
    const b = createRandom(hashSeed("x", 1));
    const c = createRandom(hashSeed("x", 2));
    const seqA = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(seqA);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
  });
});

describe("demo provider", () => {
  it("is the only registered provider; placeholders are not registered", () => {
    expect(Object.keys(REAL_PROVIDERS)).toEqual([]);
    for (const network of NETWORKS) expect(getRealProvider(network)).toBeNull();
    expect(getProvider(DEMO_PROVIDER_KEY, "TWITTER")).toBe(demoProvider);
    expect(() => getProvider("twitter", "TWITTER")).toThrow();
  });

  it("placeholders throw 'Not implemented: provide the official API docs'", async () => {
    expect(() => twitterProvider.capabilities("TWITTER")).toThrow(
      NotImplementedProviderError,
    );
    expect(() => twitterProvider.listProfiles(profile("TWITTER"))).toThrow(
      /^Not implemented: provide the official API docs/,
    );
  });

  it("capabilities follow the doc and the product rules", () => {
    for (const network of NETWORKS) {
      const caps = capabilitiesFor(DEMO_PROVIDER_KEY, network);
      expect(Object.keys(caps).sort()).toEqual([...CAPABILITIES].sort());
      expect(caps.publish).toBe(PUBLISHING_NETWORKS.includes(network));
      expect(caps.uploadMedia).toBe(PUBLISHING_NETWORKS.includes(network));
      expect(caps.likeMessage).toBe(false);
      expect(caps.refreshCredentials).toBe(false);
      expect(caps.fetchMessages).toBe(true);
      // Bluesky has post metrics in the doc but no profile metrics.
      expect(caps.fetchProfileMetrics).toBe(
        (getMetricCatalog(network)?.profileMetrics.length ?? 0) > 0,
      );
      expect(caps.fetchPostMetrics).toBe(
        (getMetricCatalog(network)?.postMetrics.length ?? 0) > 0,
      );
    }
    const noReply = NETWORKS.filter(
      (n) => !demoProvider.capabilities(n).sendReply,
    );
    expect(noReply.sort()).toEqual(["BLUESKY", "PINTEREST"]);
  });

  it("refuses unsupported calls instead of faking them", async () => {
    await expect(
      demoProvider.publish(profile("WHATSAPP"), {
        text: "hi",
        media: [],
        scheduledTime: new Date(),
      }),
    ).rejects.toThrow(UnsupportedCapabilityError);
    await expect(
      demoProvider.likeMessage(profile("TWITTER"), {
        guid: "x",
        postType: "TWEET",
      }),
    ).rejects.toThrow(UnsupportedCapabilityError);
    await expect(
      demoProvider.fetchProfileMetrics(profile("GOOGLE_PLAYSTORE"), {
        start: "2026-12-01",
        end: "2026-12-02",
      }),
    ).rejects.toThrow(UnsupportedCapabilityError);
  });

  it("connects a realistic, stable profile per seed", async () => {
    const a = await demoProvider.completeConnect({
      network: "GOOGLE_MY_BUSINESS",
      code: "seed",
      redirectUri: "",
    });
    const b = await demoProvider.completeConnect({
      network: "GOOGLE_MY_BUSINESS",
      code: "seed",
      redirectUri: "",
    });
    expect(a).toEqual(b);
    expect(a.credentials).toBeNull();
    expect(a.profiles[0].name).toMatch(/ – Downtown$/);
    expect(a.profiles[0].address).toBeTruthy();
    const x = await demoProvider.completeConnect({
      network: "TWITTER",
      code: "seed",
      redirectUri: "",
    });
    expect(x.profiles[0].address).toBeNull();
  });

  it("generates the same messages for the same profile and day", () => {
    const day = new Date("2026-11-20T00:00:00Z");
    expect(demoMessagesForDay(profile("INSTAGRAM"), day)).toEqual(
      demoMessagesForDay(profile("INSTAGRAM"), day),
    );
    expect(demoMessagesForDay(profile("INSTAGRAM", "1"), day)).not.toEqual(
      demoMessagesForDay(profile("INSTAGRAM", "2"), day),
    );
  });

  it.each(NETWORKS)(
    "%s messages use only its doc post types and fields",
    (network) => {
      const messages = demoMessagesBetween(
        profile(network),
        NINETY_DAYS.since,
        NINETY_DAYS.until,
      );
      expect(messages.length).toBeGreaterThan(0);
      const guids = new Set(messages.map((m) => m.guid));
      expect(guids.size).toBe(messages.length);
      for (const m of messages) {
        expect(POST_TYPES[m.postType].network).toBe(network);
        expect(
          m.createdTime >= NINETY_DAYS.since &&
            m.createdTime < NINETY_DAYS.until,
        ).toBe(true);
        if (!hasMessageField(network, "title")) expect(m.title).toBeNull();
        if (!hasMessageField(network, "text")) expect(m.text).toBeNull();
        if (!hasMessageField(network, "hashtags"))
          expect(m.hashtags).toEqual([]);
        if (!hasMessageField(network, "clickthrough_link"))
          expect(m.clickthroughLink).toBeNull();
        if (!hasMessageField(network, "review_ratings"))
          expect(m.reviewRatings).toBeNull();
        if (!hasMessageField(network, "is_boosted"))
          expect(m.isBoosted).toBeNull();
        if (!hasMessageField(network, "pinterest.board_name"))
          expect(m.pinterestBoardName).toBeNull();
        if (!hasMessageField(network, "from.name"))
          expect(m.fromName).toBeNull();
        if (!hasMessageField(network, "from.screen_name"))
          expect(m.fromScreenName).toBeNull();
        if (!hasMessageField(network, "content_category"))
          expect(m.contentCategory).toBeNull();
        if (m.parentGuid && guids.has(m.parentGuid)) {
          const parent = messages.find((p) => p.guid === m.parentGuid)!;
          expect(m.createdTime >= parent.createdTime).toBe(true);
        }
      }
    },
  );

  it("inbox data includes DMs, comments, mentions and reviews", () => {
    const kinds = new Set(
      NETWORKS.flatMap((n) =>
        demoMessagesBetween(
          profile(n),
          NINETY_DAYS.since,
          NINETY_DAYS.until,
        ).map((m) => POST_TYPES[m.postType].kind),
      ),
    );
    for (const kind of [
      "DM",
      "COMMENT",
      "MENTION",
      "REVIEW",
      "POST",
      "REPLY",
    ]) {
      expect(kinds.has(kind as never), kind).toBe(true);
    }
  });

  it.each(NETWORKS)(
    "%s metrics use only the doc's metric keys",
    async (network) => {
      const catalog = getMetricCatalog(network);
      const profileKeys = new Set(
        catalog?.profileMetrics.map((m) => m.key) ?? [],
      );
      const postKeys = new Set(catalog?.postMetrics.map((m) => m.key) ?? []);
      for (const key of demoProfileMetricKeys(network))
        expect(profileKeys.has(key), key).toBe(true);
      for (const key of demoPostMetricKeys(network))
        expect(postKeys.has(key), key).toBe(true);
      if (!catalog) expect(demoProfileMetricKeys(network)).toEqual([]);
      if (!demoProvider.capabilities(network).fetchProfileMetrics) return;
      const days = await demoProvider.fetchProfileMetrics(profile(network), {
        start: "2026-11-01",
        end: "2026-11-03",
      });
      expect(days.map((d) => d.date)).toEqual([
        "2026-11-01",
        "2026-11-02",
        "2026-11-03",
      ]);
      for (const day of days) {
        for (const [key, value] of Object.entries(day.metrics)) {
          expect(profileKeys.has(key), key).toBe(true);
          // Counts, or demographics as { bucket: count } (the app's format).
          const counts =
            typeof value === "number" ? [value] : Object.values(value);
          expect(
            demographicKind(key) !== null || typeof value === "number",
            key,
          ).toBe(true);
          for (const n of counts) {
            expect(Number.isInteger(n) && n >= 0, `${key}=${n}`).toBe(true);
          }
        }
      }
      expect(demoProfileMetricsForDay(network, "1", "2026-11-01", 300)).toEqual(
        demoProfileMetricsForDay(network, "1", "2026-11-01", 300),
      );
    },
  );

  it("post metrics come only for the profile's posts", async () => {
    const messages = demoMessagesBetween(
      profile("FACEBOOK"),
      NINETY_DAYS.since,
      NINETY_DAYS.until,
    );
    const results = await demoProvider.fetchPostMetrics(
      profile("FACEBOOK"),
      messages,
    );
    const postGuids = messages
      .filter((m) => ["POST", "AD"].includes(POST_TYPES[m.postType].kind))
      .map((m) => m.guid);
    expect(results.map((r) => r.guid)).toEqual(postGuids);
    const keys = new Set(
      getMetricCatalog("FACEBOOK")!.postMetrics.map((m) => m.key),
    );
    for (const r of results)
      for (const key of Object.keys(r.metrics))
        expect(keys.has(key)).toBe(true);
  });

  it("publishes a message of the network's post type", async () => {
    const message = await demoProvider.publish(profile("LINKEDIN"), {
      text: "Hello",
      media: [],
      scheduledTime: new Date("2026-12-04T10:00:00Z"),
    });
    expect(POST_TYPES[message.postType]).toMatchObject({
      network: "LINKEDIN",
      kind: "POST",
    });
    expect(message.text).toBe("Hello");
    expect(message.sentByProfile).toBe(true);
  });

  it("replies with the doc's reply type", async () => {
    const reply = await demoProvider.sendReply(profile("APPLE_APPSTORE"), {
      parentGuid: "g1",
      parentPostType: "APPLE_APPSTORE_REVIEW",
      text: "Thanks!",
    });
    expect(reply.postType).toBe("APPLE_APPSTORE_REVIEW_REPLY");
    expect(reply.parentGuid).toBe("g1");
  });
});

describe("demo listening", () => {
  it("is stable and keeps sentiment within -1…1, matching the label", () => {
    const args = [
      "t1",
      ["cold brew"],
      3,
      NINETY_DAYS.since,
      NINETY_DAYS.until,
    ] as const;
    const a = demoListeningMessages(...args);
    expect(demoListeningMessages(...args)).toEqual(a);
    expect(a.length).toBeGreaterThan(90);
    for (const m of a) {
      expect(m.sentimentRaw).toBeGreaterThanOrEqual(-1);
      expect(m.sentimentRaw).toBeLessThanOrEqual(1);
      if (m.sentiment === "POSITIVE") expect(m.sentimentRaw).toBeGreaterThan(0);
      if (m.sentiment === "NEGATIVE") expect(m.sentimentRaw).toBeLessThan(0);
      expect(m.themeIndex).toBeLessThan(3);
    }
  });
});
