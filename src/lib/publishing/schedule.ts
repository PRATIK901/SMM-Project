/**
 * Scheduling rules from the reference doc's Publishing Post Endpoints.
 * Safe for client and server.
 *
 * - delivery.scheduled_times: "Scheduled times must be in the future and any
 *   seconds will be rounded down to the nearest minute."
 * - Draft Post Fan-out: one item per profile per scheduled time.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

const MINUTE = 60_000;

/** Drops seconds and milliseconds: 10:15:59.999 → 10:15:00. */
export function roundDownToMinute(date: Date): Date {
  return new Date(Math.floor(date.getTime() / MINUTE) * MINUTE);
}

export type ScheduleResult =
  { ok: true; times: Date[] } | { ok: false; error: string };

/**
 * Rounds each time down to the minute, removes duplicates and sorts them.
 * Every rounded time must be later than `now`.
 */
export function normalizeScheduledTimes(
  times: readonly Date[],
  now: Date,
): ScheduleResult {
  const unique = new Map<number, Date>();
  for (const time of times) {
    if (Number.isNaN(time.getTime())) {
      return { ok: false, error: "One of the send times isn't a valid date." };
    }
    const rounded = roundDownToMinute(time);
    unique.set(rounded.getTime(), rounded);
  }
  const sorted = [...unique.values()].sort((a, b) => a.getTime() - b.getTime());
  if (sorted.some((t) => t.getTime() <= now.getTime())) {
    return { ok: false, error: "Send times must be in the future." };
  }
  return { ok: true, times: sorted };
}

/** The doc's fan-out: one delivery per profile per scheduled time. */
export function fanOut<P>(
  profiles: readonly P[],
  times: readonly Date[],
): { profile: P; scheduledTime: Date }[] {
  return profiles.flatMap((profile) =>
    times.map((scheduledTime) => ({ profile, scheduledTime })),
  );
}

/** "2026-12" — the calendar month of `date` in `timeZone`. */
export function monthKey(date: Date, timeZone: string): string {
  return formatInTimeZone(date, timeZone, "yyyy-MM");
}

/** UTC bounds [start, end) of the calendar month "yyyy-MM" in `timeZone`. */
export function monthBounds(
  key: string,
  timeZone: string,
): { start: Date; end: Date } {
  const [year, month] = key.split("-").map(Number) as [number, number];
  const next =
    month === 12
      ? `${year + 1}-01`
      : `${year}-${String(month + 1).padStart(2, "0")}`;
  return {
    start: fromZonedTime(`${key}-01T00:00:00`, timeZone),
    end: fromZonedTime(`${next}-01T00:00:00`, timeZone),
  };
}

/** How many of `times` fall in each calendar month (workspace time zone). */
export function countByMonth(
  times: readonly Date[],
  timeZone: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const time of times) {
    const key = monthKey(time, timeZone);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Characters as people count them (grapheme clusters, so 👍🏽 is one). */
export function countCharacters(text: string): number {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segments = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    }).segment(text);
    return Array.from(segments).length;
  }
  return [...text].length;
}
