// @vitest-environment node
import { describe, expect, it } from "vitest";

import { csvCell, formatChange, toCsv } from "@/lib/analytics/export";
import { reportParamsSchema } from "@/lib/analytics/reports";
import {
  AnalyticsRequestError,
  MAX_PROFILES_PER_REQUEST,
  pageSlice,
  parsePostAnalyticsRequest,
  parseProfileAnalyticsRequest,
  parseRange,
  parseReportingPeriod,
} from "@/lib/analytics/request";
import {
  aggregateRows,
  aggregationOf,
  percentChange,
} from "@/lib/metrics/aggregate";
import { bucketLabel, demographicKeys } from "@/lib/metrics/demographics";
import {
  lastCompleteDay,
  PROFILE_TIME_ZONES,
  profileDayLabel,
} from "@/lib/metrics/time-zones";

const ID = "0195f3c2-1111-7000-8000-000000000001";
const ids = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `0195f3c2-1111-7000-8000-${String(i).padStart(12, "0")}`,
  );

describe("profile analytics requests (the doc's style and limits)", () => {
  const request = (filters: string[], extra: object = {}) =>
    parseProfileAnalyticsRequest({
      filters,
      metrics: ["impressions"],
      ...extra,
    });

  it("reads the doc's filters and defaults to page 1 of 1000", () => {
    expect(
      request([
        `customer_profile_id.eq(${ID})`,
        "reporting_period.in(2026-11-01..2026-11-30)",
      ]),
    ).toEqual({
      profileIds: [ID],
      period: { start: "2026-11-01", end: "2026-11-30" },
      metrics: ["impressions"],
      page: 1,
      limit: 1000,
    });
  });

  it('".." includes the end date and "..." excludes it', () => {
    expect(parseReportingPeriod("2026-11-01..2026-11-30").end).toBe(
      "2026-11-30",
    );
    expect(parseReportingPeriod("2026-11-01...2026-12-01").end).toBe(
      "2026-11-30",
    );
  });

  it("requires profiles and a reporting period", () => {
    expect(() =>
      request(["reporting_period.in(2026-11-01..2026-11-30)"]),
    ).toThrow(/customer_profile_id/);
    expect(() => request([`customer_profile_id.eq(${ID})`])).toThrow(
      /reporting_period/,
    );
  });

  it("allows at most 100 profiles", () => {
    const period = "reporting_period.in(2026-11-01..2026-11-30)";
    expect(() =>
      request([
        `customer_profile_id.eq(${ids(MAX_PROFILES_PER_REQUEST).join(",")})`,
        period,
      ]),
    ).not.toThrow();
    expect(() =>
      request([`customer_profile_id.eq(${ids(101).join(",")})`, period]),
    ).toThrow(/At most 100 profiles/);
  });

  it("allows a reporting period of at most 1 year", () => {
    const profile = `customer_profile_id.eq(${ID})`;
    expect(() =>
      request([profile, "reporting_period.in(2025-12-01..2026-11-30)"]),
    ).not.toThrow();
    expect(() =>
      request([profile, "reporting_period.in(2025-12-01..2026-12-01)"]),
    ).toThrow(/at most 1 year/);
    expect(() =>
      request([profile, "reporting_period.in(2025-12-01...2026-12-01)"]),
    ).not.toThrow();
  });

  it("refuses unknown filters and bad values", () => {
    const period = "reporting_period.in(2026-11-01..2026-11-30)";
    expect(() => request([`customer_profile_id.eq(1234)`, period])).toThrow(
      /UUID/,
    );
    expect(() =>
      request([`customer_profile_id.eq(${ID})`, period, "network.eq(X)"]),
    ).toThrow(/Unknown profile filter/);
    expect(() => request(["nonsense", period])).toThrow(AnalyticsRequestError);
  });
});

describe("post analytics requests", () => {
  const base = {
    filters: [
      `customer_profile_id.eq(${ID})`,
      "created_time.in(2026-11-01T00:00:00..2026-11-30T23:59:59)",
    ],
    metrics: ["lifetime.impressions"],
  };

  it("defaults: guid only, newest first, 50 per page, UTC", () => {
    const parsed = parsePostAnalyticsRequest(base);
    expect(parsed.fields).toEqual(["guid"]);
    expect(parsed.sort).toEqual([{ field: "created_time", direction: "desc" }]);
    expect(parsed.limit).toBe(50);
    expect(parsed.createdTime.from.toISOString()).toBe(
      "2026-11-01T00:00:00.000Z",
    );
    // ".." includes the end value.
    expect(parsed.createdTime.to.toISOString()).toBe(
      "2026-11-30T23:59:59.001Z",
    );
  });

  it("reads tag and guid filters, fields and a metric sort", () => {
    const tag = ids(2)[1]!;
    const parsed = parsePostAnalyticsRequest({
      ...base,
      filters: [
        ...base.filters,
        `internal.tags.id.eq(${tag})`,
        "guid.neq(fb:1)",
      ],
      fields: ["created_time", "text", "internal.tags.id"],
      sort: ["lifetime.impressions:desc"],
    });
    expect(parsed.tagIds).toEqual([tag]);
    expect(parsed.guids).toEqual({ eq: [], neq: ["fb:1"] });
    expect(parsed.sort[0]).toEqual({
      field: "lifetime.impressions",
      direction: "desc",
    });
  });

  it("reads filter dates in the request's time zone", () => {
    const parsed = parsePostAnalyticsRequest({
      ...base,
      filters: [base.filters[0], "created_time.in(2026-11-01...2026-11-02)"],
      timezone: "America/Chicago",
    });
    expect(parsed.createdTime.from.toISOString()).toBe(
      "2026-11-01T05:00:00.000Z",
    );
    expect(parsed.createdTime.to.toISOString()).toBe(
      "2026-11-02T06:00:00.000Z",
    );
  });

  it("refuses unknown fields, sorts and time zones", () => {
    expect(() =>
      parsePostAnalyticsRequest({ ...base, fields: ["secret"] }),
    ).toThrow(/Unknown field/);
    expect(() =>
      parsePostAnalyticsRequest({ ...base, sort: ["lifetime.likes:desc"] }),
    ).toThrow(/Can't sort/);
    expect(() =>
      parsePostAnalyticsRequest({ ...base, timezone: "Mars/Base" }),
    ).toThrow(/time zone/);
    expect(() =>
      parsePostAnalyticsRequest({ ...base, filters: [base.filters[0]] }),
    ).toThrow(/created_time/);
  });

  it("parses ranges and refuses inverted ones", () => {
    expect(parseRange("2026-11-01..2026-11-01").to.toISOString()).toBe(
      "2026-11-02T00:00:00.000Z",
    );
    expect(() => parseRange("2026-11-02..2026-11-01")).toThrow(/ends before/);
  });
});

describe("paging (the doc's rules)", () => {
  it("pages from 1, always returns paging, and a page past the end is an error", () => {
    expect(pageSlice(0, 1, 50).paging).toEqual({
      current_page: 1,
      total_pages: 1,
    });
    expect(pageSlice(120, 3, 50)).toEqual({
      start: 100,
      end: 120,
      paging: { current_page: 3, total_pages: 3 },
    });
    expect(() => pageSlice(120, 4, 50)).toThrow(/past the last page/);
  });

  it("caps results at 10,000", () => {
    expect(pageSlice(25_000, 1, 50).paging.total_pages).toBe(200);
  });
});

describe("aggregation", () => {
  it("adds counts, keeps the last snapshot, and leaves rates out", () => {
    expect(aggregationOf("impressions")).toBe("sum");
    expect(aggregationOf("lifetime_snapshot.followers_count")).toBe("last");
    expect(aggregationOf("lifetime_snapshot.followers_by_country")).toBe(
      "breakdown",
    );
    expect(aggregationOf("lifetime.card_click_rate")).toBe("none");
    expect(
      aggregateRows([
        {
          impressions: 10,
          "lifetime_snapshot.followers_count": 100,
          x_rate: 1,
        },
        { impressions: 5, "lifetime_snapshot.followers_count": 104 },
        { impressions: 7 },
      ]),
    ).toEqual({
      impressions: 22,
      "lifetime_snapshot.followers_count": 104,
      x_rate: null,
    });
  });

  it("percentage change", () => {
    expect(percentChange(150, 100)).toBe(0.5);
    expect(percentChange(50, 0)).toBeNull();
    expect(percentChange(null, 5)).toBeNull();
    expect(formatChange(0.5)).toBe("+50.0%");
    expect(formatChange(-0.125)).toBe("-12.5%");
    expect(formatChange(null)).toBe("—");
  });
});

describe("report filters", () => {
  it("defaults to all profiles and refuses more than a year", () => {
    expect(reportParamsSchema.parse({}).profiles).toEqual([]);
    expect(
      reportParamsSchema.safeParse({ from: "2025-12-01", to: "2026-11-30" })
        .success,
    ).toBe(true);
    expect(
      reportParamsSchema.safeParse({ from: "2025-12-01", to: "2026-12-01" })
        .success,
    ).toBe(false);
    expect(
      reportParamsSchema.safeParse({ from: "2026-12-02", to: "2026-12-01" })
        .success,
    ).toBe(false);
    expect(
      reportParamsSchema.safeParse({ profiles: ids(101).join(",") }).success,
    ).toBe(false);
  });
});

describe("profile time zones (the doc's table)", () => {
  it("lists exactly the doc's networks", () => {
    expect(
      Object.fromEntries(
        Object.entries(PROFILE_TIME_ZONES).map(([n, z]) => [n, z!.label]),
      ),
    ).toEqual({
      TWITTER: "UTC",
      FACEBOOK: "PST/PDT",
      INSTAGRAM: "PST/PDT",
      LINKEDIN: "UTC",
      YOUTUBE: "PST/PDT",
      PINTEREST: "UTC",
      TIKTOK: "UTC",
    });
    expect(profileDayLabel("FACEBOOK")).toMatch(/PST\/PDT/);
    expect(profileDayLabel("THREADS")).toMatch(/lists no time zone/);
  });

  it("the last complete day is yesterday in the network's own zone", () => {
    // 03:00 UTC on Dec 6 is still Dec 5 (19:00) in Pacific time.
    const now = new Date("2026-12-06T03:00:00Z");
    expect(lastCompleteDay("TWITTER", now)).toBe("2026-12-05");
    expect(lastCompleteDay("FACEBOOK", now)).toBe("2026-12-04");
    expect(lastCompleteDay("THREADS", now)).toBe("2026-12-05");
  });
});

describe("demographics", () => {
  it("uses the doc's keys per network", () => {
    expect(demographicKeys("LINKEDIN")).toEqual([
      "followers_by_job_function",
      "followers_by_seniority",
    ]);
    expect(demographicKeys("TIKTOK").sort()).toEqual([
      "lifetime_snapshot.followers_by_country",
      "lifetime_snapshot.followers_by_gender",
    ]);
    expect(demographicKeys("TWITTER")).toEqual([]);
  });

  it("labels buckets", () => {
    expect(bucketLabel("age_gender", "F.25-34")).toBe("Women 25-34");
    expect(bucketLabel("country", "IN")).toBe("India");
    expect(bucketLabel("gender", "U")).toBe("Unspecified");
  });
});

describe("CSV export", () => {
  it("quotes, escapes and defuses spreadsheet formulas", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-12.5%")).toBe("-12.5%");
    expect(csvCell("1,234")).toBe('"1,234"');
    expect(
      toCsv({
        title: "T",
        notes: ["n"],
        tables: [{ title: "A", columns: ["x", "y"], rows: [["1", "—"]] }],
      }),
    ).toBe("T\r\nn\r\n\r\nA\r\nx,y\r\n1,—\r\n");
  });
});
