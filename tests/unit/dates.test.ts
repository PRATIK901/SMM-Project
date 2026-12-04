import { describe, expect, it } from "vitest";

import { formatForUser, isValidTimeZone, userInputToUtc } from "@/lib/dates";

describe("dates", () => {
  it("validates IANA time zones", () => {
    expect(isValidTimeZone("America/Chicago")).toBe(true);
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
  });

  it("displays a UTC instant in the user's time zone", () => {
    const utc = new Date("2026-12-04T12:00:00Z");
    expect(formatForUser(utc, "Asia/Kolkata", "yyyy-MM-dd HH:mm")).toBe(
      "2026-12-04 17:30",
    );
    expect(formatForUser(utc, "America/Chicago", "yyyy-MM-dd HH:mm")).toBe(
      "2026-12-04 06:00",
    );
  });

  it("converts the user's wall-clock input to UTC for storage", () => {
    expect(
      userInputToUtc("2026-12-04T09:00:00", "Asia/Kolkata").toISOString(),
    ).toBe("2026-12-04T03:30:00.000Z");
  });

  it("handles daylight saving time", () => {
    // New York is UTC-4 in July (EDT) and UTC-5 in January (EST).
    expect(
      userInputToUtc("2026-07-01T09:00:00", "America/New_York").toISOString(),
    ).toBe("2026-07-01T13:00:00.000Z");
    expect(
      userInputToUtc("2026-01-15T09:00:00", "America/New_York").toISOString(),
    ).toBe("2026-01-15T14:00:00.000Z");
  });
});
