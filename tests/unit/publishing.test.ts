// @vitest-environment node
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  calendarStatus,
  MAX_CUSTOM_LABELS,
  postInputSchema,
} from "@/lib/publishing/schemas";
import {
  countByMonth,
  countCharacters,
  fanOut,
  monthBounds,
  monthKey,
  normalizeScheduledTimes,
  roundDownToMinute,
} from "@/lib/publishing/schedule";
import {
  demoProvider,
  mediaProblemForProfile,
  REAL_PROVIDERS,
} from "@/providers/registry";
import type { SocialProvider } from "@/providers/types";

const doc = readFileSync("docs/reference/sprout-api-documentation.txt", "utf8");

describe("the doc's publishing rules", () => {
  it("are quoted from the reference doc", () => {
    expect(doc).toContain(
      "Scheduled times must be in the future and any seconds will be rounded down to the nearest minute.",
    );
    expect(doc).toContain(
      "Multiple profiles on a post must exist within the same group.",
    );
    expect(doc).toContain(
      "Maximum 25 labels, each with a maximum of 255 characters.",
    );
    expect(doc).toContain(
      "if a post has two profiles (one Facebook, one Instagram) and two scheduled send times, the response will contain four objects",
    );
  });
});

describe("rounding", () => {
  it("drops seconds and milliseconds", () => {
    expect(roundDownToMinute(new Date("2026-12-10T15:00:59.999Z"))).toEqual(
      new Date("2026-12-10T15:00:00.000Z"),
    );
    expect(roundDownToMinute(new Date("2026-12-10T15:07:00.000Z"))).toEqual(
      new Date("2026-12-10T15:07:00.000Z"),
    );
  });

  it("rounds, removes duplicates and sorts send times", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const result = normalizeScheduledTimes(
      [
        new Date("2026-12-11T09:30:45Z"),
        new Date("2026-12-11T08:00:10Z"),
        new Date("2026-12-11T09:30:05Z"), // same minute as the first
      ],
      now,
    );
    expect(result).toEqual({
      ok: true,
      times: [
        new Date("2026-12-11T08:00:00Z"),
        new Date("2026-12-11T09:30:00Z"),
      ],
    });
  });

  it("refuses times that aren't in the future after rounding", () => {
    const now = new Date("2026-12-10T12:00:30Z");
    for (const time of [
      "2026-12-10T11:59:00Z", // past
      "2026-12-10T12:00:00Z", // now's minute
      "2026-12-10T12:00:50Z", // later this minute, but rounds down to 12:00
    ]) {
      expect(normalizeScheduledTimes([new Date(time)], now)).toEqual({
        ok: false,
        error: "Send times must be in the future.",
      });
    }
    expect(
      normalizeScheduledTimes([new Date("2026-12-10T12:01:00Z")], now).ok,
    ).toBe(true);
    expect(normalizeScheduledTimes([new Date("nope")], now).ok).toBe(false);
  });
});

describe("fan-out", () => {
  it("makes one delivery per profile per time (the doc's 2 × 2 = 4)", () => {
    const times = [
      new Date("2024-06-30T18:20:00Z"),
      new Date("2024-07-01T18:20:00Z"),
    ];
    const out = fanOut(["facebook", "instagram"], times);
    expect(out).toHaveLength(4);
    expect(out).toEqual([
      { profile: "facebook", scheduledTime: times[0] },
      { profile: "facebook", scheduledTime: times[1] },
      { profile: "instagram", scheduledTime: times[0] },
      { profile: "instagram", scheduledTime: times[1] },
    ]);
    expect(fanOut(["a"], [])).toEqual([]);
  });
});

describe("monthly counting in the workspace time zone", () => {
  it("puts a time in the month it is locally", () => {
    // 31 Dec 20:00 UTC is already 1 Jan in Kolkata (UTC+5:30).
    const t = new Date("2026-12-31T20:00:00Z");
    expect(monthKey(t, "UTC")).toBe("2026-12");
    expect(monthKey(t, "Asia/Kolkata")).toBe("2027-01");
    expect(countByMonth([t, t], "Asia/Kolkata")).toEqual(
      new Map([["2027-01", 2]]),
    );
  });

  it("gives UTC bounds of a local month, across DST", () => {
    expect(monthBounds("2026-03", "America/Chicago")).toEqual({
      start: new Date("2026-03-01T06:00:00Z"), // CST
      end: new Date("2026-04-01T05:00:00Z"), // CDT
    });
    expect(monthBounds("2026-12", "UTC")).toEqual({
      start: new Date("2026-12-01T00:00:00Z"),
      end: new Date("2027-01-01T00:00:00Z"),
    });
  });
});

describe("character counter", () => {
  it("counts what people see as characters", () => {
    expect(countCharacters("")).toBe(0);
    expect(countCharacters("Hello")).toBe(5);
    expect(countCharacters("👍🏽")).toBe(1);
    expect(countCharacters("é")).toBe(1);
  });
});

describe("composer input", () => {
  const base = {
    groupId: "0193b6c4-0000-7000-8000-000000000001",
    profileIds: ["0193b6c4-0000-7000-8000-000000000002"],
    text: "Hello",
    networkTexts: [],
    media: [],
    tagIds: [],
    scheduledTimes: [],
  };

  it("Schedule needs a send time; Draft doesn't", () => {
    expect(
      postInputSchema.safeParse({ ...base, intent: "draft" }).success,
    ).toBe(true);
    const schedule = postInputSchema.safeParse({ ...base, intent: "schedule" });
    expect(schedule.success).toBe(false);
    expect(schedule.error?.issues[0]?.path).toEqual(["scheduledTimes"]);
  });

  it("needs at least one profile, and text or media to send", () => {
    expect(
      postInputSchema.safeParse({ ...base, profileIds: [], intent: "draft" })
        .success,
    ).toBe(false);
    expect(
      postInputSchema.safeParse({ ...base, text: " ", intent: "publish_now" })
        .success,
    ).toBe(false);
  });

  it("enforces the doc's Facebook tracking limits", () => {
    const withTracking = (universalVideoId: string, customLabels: string[]) =>
      postInputSchema.safeParse({
        ...base,
        intent: "draft",
        media: [
          {
            mediaId: "0193b6c4-0000-7000-8000-000000000003",
            facebook: { universalVideoId, customLabels },
          },
        ],
      }).success;
    expect(withTracking("x".repeat(255), ["A"])).toBe(true);
    expect(withTracking("x".repeat(256), [])).toBe(false);
    expect(withTracking("", Array(MAX_CUSTOM_LABELS).fill("L"))).toBe(true);
    expect(withTracking("", Array(MAX_CUSTOM_LABELS + 1).fill("L"))).toBe(
      false,
    );
    expect(withTracking("", ["x".repeat(256)])).toBe(false);
  });

  it("rejects send times that aren't ISO instants", () => {
    expect(
      postInputSchema.safeParse({
        ...base,
        intent: "schedule",
        scheduledTimes: ["tomorrow at 9"],
      }).success,
    ).toBe(false);
  });
});

describe("calendar status", () => {
  it("drafts first, then the delivery's state", () => {
    expect(calendarStatus(true, "PENDING")).toBe("DRAFT");
    expect(calendarStatus(false, "PENDING")).toBe("SCHEDULED");
    expect(calendarStatus(false, "PUBLISHING")).toBe("SCHEDULED");
    expect(calendarStatus(false, "PUBLISHED")).toBe("PUBLISHED");
    expect(calendarStatus(false, "FAILED")).toBe("FAILED");
  });
});

describe("which profiles can take the media", () => {
  const video = [
    {
      mediaType: "VIDEO" as const,
      contentType: "video/mp4",
      sizeBytes: 10,
      filename: "a.mp4",
    },
  ];
  afterEach(() => {
    delete REAL_PROVIDERS.LINKEDIN;
  });

  it("the Demo provider accepts any media on publishing networks", () => {
    expect(mediaProblemForProfile("demo", "INSTAGRAM", video)).toBeNull();
    expect(mediaProblemForProfile("demo", "LINKEDIN", [])).toBeNull();
  });

  it("follows the provider's uploadMedia capability and validateMedia hook", () => {
    expect(mediaProblemForProfile("demo", "WHATSAPP", video)).toBe(
      "can't post media",
    );
    const validateMedia = vi.fn(() => [
      { mediaIndex: 0, message: "Videos aren't supported." },
    ]);
    REAL_PROVIDERS.LINKEDIN = {
      ...demoProvider,
      key: "fake",
      validateMedia,
    } satisfies SocialProvider;
    expect(mediaProblemForProfile("fake", "LINKEDIN", video)).toBe(
      "Videos aren't supported.",
    );
    expect(validateMedia).toHaveBeenCalledWith("LINKEDIN", video);
  });
});
