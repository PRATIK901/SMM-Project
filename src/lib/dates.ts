import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/**
 * Date/time conventions for the whole app:
 * - Store every timestamp in UTC (Postgres `timestamptz`, JS `Date`).
 * - Convert to the user's IANA time zone only when displaying.
 * - Convert user input ("wall-clock" time in their zone) to UTC before saving.
 */

export const DEFAULT_TIME_ZONE = "UTC";

/** True if `timeZone` is a valid IANA zone name, e.g. "America/Chicago". */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The browser's time zone (client only). Falls back to UTC. */
export function getBrowserTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? zone : DEFAULT_TIME_ZONE;
}

/**
 * Formats a UTC instant for display in `timeZone`.
 * `pattern` uses date-fns tokens, e.g. "yyyy-MM-dd HH:mm" or "PPpp".
 */
export function formatForUser(
  utc: Date | string | number,
  timeZone: string,
  pattern = "PPpp",
): string {
  return formatInTimeZone(utc, timeZone, pattern);
}

/**
 * Converts a wall-clock date/time the user entered in `timeZone`
 * (e.g. "2026-12-04T09:00") into the UTC instant to store.
 */
export function userInputToUtc(
  localDateTime: string | Date,
  timeZone: string,
): Date {
  return fromZonedTime(localDateTime, timeZone);
}
