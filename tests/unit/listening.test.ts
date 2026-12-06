// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  dimensionKey,
  fieldAvailableOn,
  LISTENING_DIMENSIONS,
  LISTENING_MESSAGE_FIELD_KEYS,
  LISTENING_MESSAGE_FIELDS,
  listeningNetworkFromDocName,
  TOPIC_METRICS,
} from "@/lib/listening/fields";
import {
  dataSourceFilters,
  eqFilter,
  ListeningFilterError,
  parseClause,
  parseFilter,
  parseFilters,
  parseMatchQuery,
} from "@/lib/listening/filters";
import {
  listeningPage,
  ListeningRequestError,
  parseListeningMessagesRequest,
  parseListeningMetricsRequest,
} from "@/lib/listening/request";
import {
  containsTerm,
  matchesTopicQuery,
  searchableText,
  splitTerms,
  themeIdsFor,
  topicSchema,
} from "@/lib/listening/topic";
import { demoListeningMessages } from "@/providers/listening/demo";
import type { ListeningCollectRequest } from "@/providers/listening/types";
import {
  listeningWhere,
  matchPattern,
} from "@/server/repositories/listening-sql";

import { REFERENCE_DOC_PATH } from "../helpers/reference-metrics";

const DOC = readFileSync(REFERENCE_DOC_PATH, "utf8");
const LINES = DOC.split(/\r?\n/);

const P1 = "0190a3b2-7c4d-7e8f-9a0b-1c2d3e4f5a6b";
const P2 = "0190a3b2-7c4d-7e8f-9a0b-1c2d3e4f5a6c";

// ---------------------------------------------------------------------------
// The doc's tables
// ---------------------------------------------------------------------------

/** Networks the doc's "Listening Message Fields" table lists for a field. */
function docListeningFieldNetworks(field: string): string[] {
  const start = LINES.indexOf("Listening Message Fields");
  const end = LINES.indexOf("Post Types", start);
  const at = LINES.findIndex(
    (line, i) => i > start && i < end && line.startsWith(`${field}\t`),
  );
  expect(at, field).toBeGreaterThan(start);
  const names: string[] = [];
  for (const line of LINES.slice(at + 1)) {
    const name = line.split("\t")[0]!.trim();
    if (!listeningNetworkFromDocName(name)) break;
    names.push(name);
    if (line.includes("\t")) break; // the last network line carries the notes
  }
  return names;
}

describe("listening vocabulary matches the doc", () => {
  it("has every Listening Message Field, with the doc's networks", () => {
    const start = LINES.indexOf("Listening Message Fields");
    const end = LINES.indexOf("Post Types", start);
    const docKeys = LINES.slice(start + 2, end)
      .filter((l) => /^[a-z_.]+\t(STRING|DATE|NUMBER|ARRAY)/.test(l))
      .map((l) => l.split("\t")[0]);
    expect([...LISTENING_MESSAGE_FIELD_KEYS].sort()).toEqual(
      [...docKeys].sort(),
    );
    for (const key of LISTENING_MESSAGE_FIELD_KEYS) {
      expect([...LISTENING_MESSAGE_FIELDS[key]].sort(), key).toEqual(
        docListeningFieldNetworks(key).sort(),
      );
    }
  });

  it("has the Topic Metrics table in order", () => {
    const start = LINES.indexOf("Topic Metrics", LINES.indexOf("Post Types"));
    const rows = LINES.slice(start + 2, start + 2 + TOPIC_METRICS.length).map(
      (l) => l.split("\t"),
    );
    expect(rows.map(([label, key]) => ({ key, label }))).toEqual(
      TOPIC_METRICS.map((m) => ({ key: m.key, label: m.label })),
    );
  });

  it("has the doc's dimensions", () => {
    const start = LINES.indexOf(
      "created_time.by(day)",
      LINES.lastIndexOf("Dimensions - Listening Endpoints"),
    );
    const docDims = LINES.slice(start, start + 11);
    expect([...LISTENING_DIMENSIONS]).toEqual(docDims);
    expect(dimensionKey("created_time.by(day)")).toBe("created_time");
    expect(dimensionKey("location.city")).toBe("location.city");
  });

  it("knows which network has which field", () => {
    expect(fieldAvailableOn("from.screen_name", "INSTAGRAM")).toBe(true);
    expect(fieldAvailableOn("from.screen_name", "FACEBOOK")).toBe(false);
    expect(fieldAvailableOn("location.city", "WWW")).toBe(true);
    expect(fieldAvailableOn("text", "WWW")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Filter parser
// ---------------------------------------------------------------------------

describe("filter parser: comparison operators", () => {
  it.each([
    ["likes.gt(10)", "gt", 10],
    ["engagements.gte(5)", "gte", 5],
    ["replies.lt(5)", "lt", 5],
    ["impressions.lte(1000)", "lte", 1000],
    ["sentiment_raw.gt(-0.5)", "gt", -0.5],
  ] as const)("%s", (raw, op, value) => {
    expect(parseClause(raw)).toEqual({ field: raw.split(".")[0], op, value });
  });

  it("reads the doc's engagement_total example as engagements", () => {
    expect(parseClause("engagement_total.gte(5)")).toEqual({
      field: "engagements",
      op: "gte",
      value: 5,
    });
  });

  it("compares dates as instants", () => {
    const c = parseClause("created_time.gt(2024-01-01T10:00:00Z)");
    expect(c).toEqual({
      field: "created_time",
      op: "gt",
      value: new Date("2024-01-01T10:00:00Z"),
    });
  });

  it("rejects a non-number for a number field", () => {
    expect(() => parseClause("likes.gt(ten)")).toThrow("isn't a number");
  });

  it("dotted fields: from.followers_count", () => {
    expect(parseClause("from.followers_count.gte(1000)")).toMatchObject({
      field: "from.followers_count",
      op: "gte",
      value: 1000,
    });
  });
});

describe("filter parser: in() ranges", () => {
  it(".. includes the end, ... excludes it", () => {
    expect(parseClause("likes.in(10..20)")).toEqual({
      field: "likes",
      op: "in",
      from: 10,
      to: 20,
      includeEnd: true,
    });
    expect(parseClause("likes.in(10...20)")).toMatchObject({
      includeEnd: false,
    });
  });

  it("reads a date without time as midnight of that date (doc)", () => {
    const c = parseClause("created_time.in(2022-06-09..2022-06-10)");
    expect(c).toEqual({
      field: "created_time",
      op: "in",
      from: new Date("2022-06-09T00:00:00Z"),
      to: new Date("2022-06-10T00:00:00Z"),
      includeEnd: true,
    });
  });

  it("reads the doc's … (one character) as ...", () => {
    const c = parseClause("created_time.in(2023-05-01…2023-06-01T23:59:59)");
    expect(c).toMatchObject({
      from: new Date("2023-05-01T00:00:00Z"),
      to: new Date("2023-06-01T23:59:59Z"),
      includeEnd: false,
    });
  });

  it("reads dates without an offset in the request's time zone", () => {
    const c = parseClause("created_time.in(2022-11-28..2022-12-29T23:59:59)", {
      timeZone: "America/Chicago",
    });
    expect(c).toMatchObject({
      from: new Date("2022-11-28T06:00:00Z"),
      to: new Date("2022-12-30T05:59:59Z"),
    });
  });

  it("rejects ranges that end before they start, or have one side", () => {
    expect(() => parseClause("likes.in(20..10)")).toThrow("ends before");
    expect(() => parseClause("likes.in(5...5)")).toThrow("ends before");
    expect(parseClause("likes.in(5..5)")).toMatchObject({ from: 5, to: 5 });
    expect(() => parseClause("likes.in(..10)")).toThrow("start and an end");
    expect(() => parseClause("likes.in(10)")).toThrow("needs a range");
    expect(() => parseClause("created_time.in(yesterday..today)")).toThrow(
      "isn't a date",
    );
  });
});

describe("filter parser: eq, neq, exists", () => {
  it("eq takes comma-separated values (any of them)", () => {
    expect(parseClause("network.eq(INSTAGRAM, youtube,TIKTOK)")).toEqual({
      field: "network",
      op: "eq",
      values: ["INSTAGRAM", "YOUTUBE", "TIKTOK"],
    });
  });

  it("neq is the opposite", () => {
    expect(parseClause("network.neq(FACEBOOK)")).toEqual({
      field: "network",
      op: "neq",
      values: ["FACEBOOK"],
    });
  });

  it("explains that X isn't available for listening (the doc's example)", () => {
    expect(() => parseClause("network.eq(TWITTER,INSTAGRAM)")).toThrow(
      "X data isn't available for listening",
    );
  });

  it("accepts the doc's lower-case sentiments", () => {
    expect(
      parseClause("sentiment.eq(positive,negative,neutral,unclassified)"),
    ).toMatchObject({
      values: ["POSITIVE", "NEGATIVE", "NEUTRAL", "UNCLASSIFIED"],
    });
    expect(() => parseClause("sentiment.eq(happy)")).toThrow(
      "isn't a sentiment value",
    );
  });

  it("types booleans and numbers, keeps quoted commas", () => {
    expect(parseClause("explicit_label.eq(false)")).toMatchObject({
      values: [false],
    });
    expect(parseClause("likes.eq(1,2,2)")).toMatchObject({ values: [1, 2] });
    expect(parseClause('location.city.eq("Washington, D.C.",Paris)')).toEqual({
      field: "location.city",
      op: "eq",
      values: ["Washington, D.C.", "Paris"],
    });
    expect(parseClause("hashtags.eq(#coldbrew)")).toMatchObject({
      values: ["coldbrew"],
    });
  });

  it("profile ids must be UUIDs", () => {
    expect(parseClause(`profile.neq(${P1},${P2})`)).toMatchObject({
      values: [P1, P2],
    });
    expect(() => parseClause("profile.neq(12345,67890)")).toThrow("UUIDs");
  });

  it("exists takes true or false", () => {
    expect(parseClause("visual_media.exists(true)")).toEqual({
      field: "visual_media",
      op: "exists",
      value: true,
    });
    expect(() => parseClause("visual_media.exists(yes)")).toThrow(
      "true or false",
    );
    expect(() => parseClause("visual_media.eq(PHOTO)")).toThrow("takes exists");
  });
});

describe("filter parser: match()", () => {
  it("terms must all match", () => {
    expect(parseClause("text.match(blue red green)")).toEqual({
      field: "text",
      op: "match",
      query: [["blue", "red", "green"]],
    });
  });

  it("OR matches any term", () => {
    expect(parseMatchQuery("blue OR red")).toEqual([["blue"], ["red"]]);
    expect(parseMatchQuery("blue car OR red")).toEqual([
      ["blue", "car"],
      ["red"],
    ]);
  });

  it("quotes make a phrase, straight or curly (as the doc prints them)", () => {
    expect(parseClause("text.match(“the blue car”)")).toMatchObject({
      query: [["the blue car"]],
    });
    expect(parseMatchQuery('"cold brew" OR latte')).toEqual([
      ["cold brew"],
      ["latte"],
    ]);
    // lower-case "or" is a word, not the operator
    expect(parseMatchQuery("this or that")).toEqual([["this", "or", "that"]]);
  });

  it("rejects empty searches and a dangling OR", () => {
    expect(() => parseMatchQuery('""')).toThrow("no search terms");
    expect(() => parseMatchQuery("blue OR")).toThrow("both sides of OR");
  });
});

describe("filter parser: strings and errors", () => {
  it("one string with several filters means either (the doc's example)", () => {
    const g = parseFilter(
      "explicit_label.exists(false), explicit_label.eq(false)",
    );
    expect(g.anyOf).toEqual([
      { field: "explicit_label", op: "exists", value: false },
      { field: "explicit_label", op: "eq", values: [false] },
    ]);
  });

  it("parses the doc's multi-filter example", () => {
    const groups = parseFilters([
      "created_time.in(2022-11-28..2022-12-29T23:59:59)",
      "text.match(blue car)",
      "network.eq(INSTAGRAM,YOUTUBE,LINKEDIN,TUMBLR,WWW,TIKTOK,BLUESKY)",
    ]);
    expect(groups).toHaveLength(3);
    expect(groups[2]!.anyOf[0]).toMatchObject({ op: "eq" });
  });

  it.each([
    ["likes", "Can't read"],
    ["likes.gt(1", "missing a"],
    ["likes.between(1,2)", "isn't an operator"],
    ["nonsense.eq(1)", "can't be filtered on"],
    ["text.eq(hello)", "can't use eq()"],
    ["created_time.eq(2024-01-01)", "can't use eq()"],
    ["likes.gt()", "has no value"],
    ['text.match("open)', "unclosed quote"],
    ["", "empty"],
  ])("%s → error", (raw, message) => {
    expect(() => parseFilter(raw)).toThrow(ListeningFilterError);
    expect(() => parseFilter(raw)).toThrow(message);
  });
});

describe("writing filter strings", () => {
  it("quotes values that need it and round-trips", () => {
    const f = eqFilter("location.city", ["Washington, D.C.", "Paris"]);
    expect(f).toBe('location.city.eq("Washington, D.C.",Paris)');
    expect(parseClause(f)).toMatchObject({
      values: ["Washington, D.C.", "Paris"],
    });
  });

  it("builds the doc's data-source filters", () => {
    expect(dataSourceFilters("all", [P1])).toEqual([]);
    expect(dataSourceFilters("public", [P1, P2])).toEqual([
      `profile.neq(${P1},${P2})`,
    ]);
    expect(dataSourceFilters("connected", [P1])).toEqual([`profile.eq(${P1})`]);
    expect(dataSourceFilters("public", [])).toEqual([]);
    expect(dataSourceFilters("connected", [])).toEqual([
      "profile.exists(true)",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

describe("Topic Messages request", () => {
  it("defaults: page 1, limit 50, created_time:desc, no reposts", () => {
    const r = parseListeningMessagesRequest({ fields: ["text"] });
    expect(r).toMatchObject({
      page: 1,
      limit: 50,
      sort: [{ field: "created_time", direction: "desc" }],
      scaleMetricsWithReposts: false,
      timeZone: "UTC",
    });
  });

  it("needs a field; limit at most 100", () => {
    expect(() => parseListeningMessagesRequest({ fields: [] })).toThrow(
      "At least one field",
    );
    expect(() =>
      parseListeningMessagesRequest({ fields: ["text"], limit: 101 }),
    ).toThrow("at most 100");
    expect(
      parseListeningMessagesRequest({ fields: ["text"], limit: 100 }).limit,
    ).toBe(100);
  });

  it("parses the doc's example request", () => {
    const r = parseListeningMessagesRequest({
      filters: [
        "created_time.in(2022-11-28..2022-12-29T23:59:59)",
        "explicit_label.exists(false), explicit_label.eq(false)",
        "network.eq(INSTAGRAM,YOUTUBE,LINKEDIN,TUMBLR,WWW,TIKTOK)",
      ],
      fields: [
        "content_category",
        "created_time",
        "hashtags",
        "language",
        "location.city",
      ],
      metrics: [
        "engagements",
        "from.followers_count",
        "likes",
        "replies",
        "shares_count",
        "authors_count",
        "positive_sentiments_count",
        "neutral_sentiments_count",
        "negative_sentiments_count",
      ],
      sort: ["created_time:desc"],
      timezone: "America/Chicago",
      limit: 50,
      page: 1,
    });
    expect(r.filters).toHaveLength(3);
    expect(r.metrics).toHaveLength(9);
  });

  it("rejects unknown fields, metrics, sorts and time zones", () => {
    expect(() =>
      parseListeningMessagesRequest({ fields: ["from.email"] }),
    ).toThrow("Unknown field");
    expect(() =>
      parseListeningMessagesRequest({ fields: ["text"], metrics: ["views"] }),
    ).toThrow("Unknown metric");
    expect(() =>
      parseListeningMessagesRequest({ fields: ["text"], sort: ["text:asc"] }),
    ).toThrow("Can't sort");
    expect(() =>
      parseListeningMessagesRequest({
        fields: ["text"],
        timezone: "Mars/Base",
      }),
    ).toThrow("Unknown time zone");
    expect(() =>
      parseListeningMessagesRequest({
        fields: ["text"],
        filters: ["likes.gt(x)"],
      }),
    ).toThrow(ListeningRequestError);
  });

  it("sorts by a per-message metric", () => {
    expect(
      parseListeningMessagesRequest({
        fields: ["text"],
        sort: ["likes:desc", "created_time:asc"],
      }).sort,
    ).toEqual([
      { field: "likes", direction: "desc" },
      { field: "created_time", direction: "asc" },
    ]);
  });

  it("paging: 1-indexed; a page past the last is an error", () => {
    expect(listeningPage(0, 1, 50).paging).toEqual({
      current_page: 1,
      total_pages: 1,
    });
    expect(listeningPage(120, 3, 50)).toEqual({
      offset: 100,
      paging: { current_page: 3, total_pages: 3 },
    });
    expect(() => listeningPage(120, 4, 50)).toThrow("past the last page");
  });
});

describe("Topic Metrics request", () => {
  it("parses dimensions and the doc's message_count alias", () => {
    const r = parseListeningMetricsRequest({
      filters: ["network.eq(BLUESKY)"],
      metrics: ["message_count"],
      dimensions: ["created_time.by(day)", "sentiment"],
      timezone: "America/Los_Angeles",
      scale_metrics_with_reposts: true,
    });
    expect(r).toMatchObject({
      metrics: ["messages_count"],
      dimensions: ["created_time.by(day)", "sentiment"],
      scaleMetricsWithReposts: true,
    });
  });

  it("needs a metric; rejects unknown or clashing dimensions", () => {
    expect(() => parseListeningMetricsRequest({ metrics: [] })).toThrow(
      "At least one metric",
    );
    expect(() =>
      parseListeningMetricsRequest({
        metrics: ["likes"],
        dimensions: ["city"],
      }),
    ).toThrow("Unknown dimension");
    expect(() =>
      parseListeningMetricsRequest({
        metrics: ["likes"],
        dimensions: ["created_time.by(day)", "created_time.by(month)"],
      }),
    ).toThrow("not both");
  });

  it("sorts by a metric or a dimension key", () => {
    expect(
      parseListeningMetricsRequest({
        metrics: ["messages_count"],
        dimensions: ["location.country"],
        sort: ["messages_count:desc"],
      }).sort,
    ).toEqual([{ field: "messages_count", direction: "desc" }]);
    expect(() =>
      parseListeningMetricsRequest({
        metrics: ["likes"],
        sort: ["messages_count:desc"],
      }),
    ).toThrow("Can't sort");
  });
});

// ---------------------------------------------------------------------------
// Topic query and themes
// ---------------------------------------------------------------------------

describe("topic query", () => {
  const query = {
    keywords: ["cold brew", "oat milk"],
    keywordMode: "ANY" as const,
    excludeTerms: ["giveaway"],
    networks: ["INSTAGRAM" as const, "BLUESKY" as const],
  };

  it("matches whole words and phrases, ignoring case", () => {
    expect(containsTerm("Cold Brew season is here", "cold brew")).toBe(true);
    expect(containsTerm("coldbrew", "cold brew")).toBe(false);
    expect(containsTerm("the brewery", "brew")).toBe(false);
    expect(containsTerm("Lumen & Co rocks", "Lumen & Co")).toBe(true);
    expect(containsTerm("price (sale)", "(sale)")).toBe(true);
  });

  it("any / all keywords, exclusions and networks", () => {
    const msg = (text: string, network = "INSTAGRAM" as const) => ({
      network,
      text,
    });
    expect(matchesTopicQuery(query, msg("love cold brew"))).toBe(true);
    expect(matchesTopicQuery(query, msg("nothing here"))).toBe(false);
    expect(matchesTopicQuery(query, msg("cold brew giveaway!"))).toBe(false);
    expect(
      matchesTopicQuery(query, { network: "FACEBOOK", text: "cold brew" }),
    ).toBe(false);
    const all = { ...query, keywordMode: "ALL" as const };
    expect(matchesTopicQuery(all, msg("cold brew"))).toBe(false);
    expect(matchesTopicQuery(all, msg("cold brew with oat milk"))).toBe(true);
    expect(
      matchesTopicQuery(
        { ...query, networks: [] },
        msg("cold brew", "INSTAGRAM"),
      ),
    ).toBe(true);
  });

  it("matches keywords on Web messages (no text in the doc, only keywords)", () => {
    const text = searchableText({ text: null, keywords: ["oat milk"] });
    expect(matchesTopicQuery(query, { network: "INSTAGRAM", text })).toBe(true);
  });

  it("themes are keyword-based", () => {
    const themes = [
      { id: "a", keywords: ["price", "value"] },
      { id: "b", keywords: ["staff"] },
    ];
    expect(themeIdsFor(themes, "Great value and friendly staff")).toEqual([
      "a",
      "b",
    ]);
    expect(themeIdsFor(themes, "priceless")).toEqual([]);
  });

  it("builder schema and term splitting", () => {
    expect(splitTerms("cold brew, Cold Brew\n oat  milk,,")).toEqual([
      "cold brew",
      "oat milk",
    ]);
    const ok = topicSchema.safeParse({
      name: "Coffee",
      topicType: "BRAND_HEALTH",
      description: "",
      groupId: P1,
      keywords: ["coffee"],
      keywordMode: "ALL",
      excludeTerms: [],
      networks: ["INSTAGRAM"],
      themeGroups: [
        { name: "Drivers", themes: [{ name: "Price", keywords: ["price"] }] },
      ],
    });
    expect(ok.success).toBe(true);
    const bad = topicSchema.safeParse({
      name: "",
      topicType: "brand health",
      description: "",
      groupId: "x",
      keywords: [],
      keywordMode: "SOME",
      excludeTerms: [],
      networks: [],
      themeGroups: [],
    });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.path[0]).sort()).toEqual([
      "groupId",
      "keywordMode",
      "keywords",
      "name",
      "networks",
      "topicType",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Demo listening source
// ---------------------------------------------------------------------------

describe("DemoListeningSource", () => {
  const request: ListeningCollectRequest = {
    topicId: "topic-1",
    keywords: ["cold brew", "oat milk"],
    keywordMode: "ANY",
    excludeTerms: ["giveaway"],
    networks: [
      "FACEBOOK",
      "INSTAGRAM",
      "LINKEDIN",
      "YOUTUBE",
      "TIKTOK",
      "BLUESKY",
      "TUMBLR",
      "WWW",
    ],
    relatedTerms: ["price"],
    connectedProfiles: [
      { id: P1, network: "INSTAGRAM", name: "Brand", nativeId: "brand_ig" },
    ],
    since: new Date("2026-11-01T00:00:00Z"),
    until: new Date("2026-12-01T00:00:00Z"),
  };
  const messages = demoListeningMessages(request);

  it("is stable and within the window", () => {
    expect(demoListeningMessages(request)).toEqual(messages);
    expect(messages.length).toBeGreaterThan(150);
    for (const m of messages) {
      expect(+m.createdTime).toBeGreaterThanOrEqual(+request.since);
      expect(+m.createdTime).toBeLessThan(+request.until);
    }
    expect(new Set(messages.map((m) => m.guid)).size).toBe(messages.length);
  });

  it("fills only the fields the doc lists for each network", () => {
    for (const m of messages) {
      if (!fieldAvailableOn("text", m.network)) expect(m.text).toBeNull();
      if (!fieldAvailableOn("from.screen_name", m.network))
        expect(m.fromScreenName).toBeNull();
      if (!fieldAvailableOn("location.city", m.network))
        expect(m.locationCity).toBeNull();
      if (!fieldAvailableOn("hashtags", m.network))
        expect(m.hashtags).toEqual([]);
      if (!fieldAvailableOn("visual_media", m.network))
        expect(m.visualMedia).toEqual([]);
      if (!fieldAvailableOn("from.followers_count", m.network))
        expect(m.fromFollowersCount).toBeNull();
    }
  });

  it("keeps sentiment scores within -1…1, matching the label", () => {
    for (const m of messages) {
      if (m.sentimentRaw === null) {
        expect(m.sentiment).toBe("UNCLASSIFIED");
        continue;
      }
      expect(Math.abs(m.sentimentRaw)).toBeLessThanOrEqual(1);
      if (m.sentiment === "POSITIVE") expect(m.sentimentRaw).toBeGreaterThan(0);
      if (m.sentiment === "NEGATIVE") expect(m.sentimentRaw).toBeLessThan(0);
    }
  });

  it("reposts only on Bluesky; connected messages carry the profile", () => {
    const reposts = messages.filter((m) => m.isRepost);
    expect(reposts.length).toBeGreaterThan(0);
    expect(reposts.every((m) => m.network === "BLUESKY")).toBe(true);
    const own = messages.filter((m) => m.customerProfileId === P1);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((m) => m.network === "INSTAGRAM")).toBe(true);
    // Some public ones mention a word to exclude (the service drops them).
    expect(messages.some((m) => m.text?.includes("giveaway"))).toBe(true);
  });

  it("only the topic's networks", () => {
    const only = demoListeningMessages({
      ...request,
      networks: ["BLUESKY"],
      connectedProfiles: [],
    });
    expect(only.every((m) => m.network === "BLUESKY")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// SQL compiler
// ---------------------------------------------------------------------------

describe("filters → SQL", () => {
  const scope = (filters: string[], scale = false) => ({
    workspaceId: P1,
    topicId: P2,
    filters: parseFilters(filters),
    scaleMetricsWithReposts: scale,
  });

  it("always scopes to the workspace and topic, with bind parameters", () => {
    const sql = listeningWhere(scope(["text.match(x'; DROP TABLE topics;--)"]));
    expect(sql.sql).toContain(`m."workspaceId" = ?::uuid`);
    expect(sql.sql).toContain(`m."topicId" = ?::uuid`);
    expect(sql.values.slice(0, 2)).toEqual([P1, P2]);
    expect(sql.sql).not.toContain("DROP");
    expect(sql.values).toContain(P1);
    expect(sql.values).toContain(P2);
  });

  it("leaves Bluesky reposts out unless scaling with reposts", () => {
    expect(listeningWhere(scope([])).sql).toContain(
      `NOT (m."network" = 'BLUESKY' AND m."isRepost")`,
    );
    expect(listeningWhere(scope([], true)).sql).not.toContain("isRepost");
  });

  it("profile.neq keeps public (no profile) messages", () => {
    const sql = listeningWhere(scope([`profile.neq(${P1})`]));
    expect(sql.sql).toContain(`m."customerProfileId" IS NULL OR NOT`);
  });

  it("ORs the clauses of one string", () => {
    const sql = listeningWhere(
      scope(["explicit_label.exists(false), explicit_label.eq(false)"]),
    );
    expect(sql.sql).toMatch(/\(NOT m\."explicitLabel" IS NOT NULL OR /);
  });

  it("match patterns are whole-word and escaped", () => {
    expect(matchPattern("c++ (beta)")).toBe(
      "(^|[^[:alnum:]_])c\\+\\+\\s+\\(beta\\)($|[^[:alnum:]_])",
    );
  });
});
