/**
 * The doc's "Profile Time Zone" table: "Profile daily activity uses the
 * time zone of the native network." Daily profile metrics are stored on
 * the date the network reports (no conversion) and labelled with this
 * zone in the UI. Safe for client and server.
 */
import { formatInTimeZone } from "date-fns-tz";

import type { Network } from "@/generated/prisma/enums";

export interface ProfileTimeZone {
  /** As the doc writes it ("UTC", "PST/PDT"). */
  label: string;
  /** The IANA zone for it ("PST/PDT" = Pacific Time). */
  iana: string;
}

const UTC: ProfileTimeZone = { label: "UTC", iana: "UTC" };
const PACIFIC: ProfileTimeZone = {
  label: "PST/PDT",
  iana: "America/Los_Angeles",
};

/** Exactly the networks the doc's table lists. */
export const PROFILE_TIME_ZONES: Partial<Record<Network, ProfileTimeZone>> = {
  TWITTER: UTC,
  FACEBOOK: PACIFIC,
  INSTAGRAM: PACIFIC,
  LINKEDIN: UTC,
  YOUTUBE: PACIFIC,
  PINTEREST: UTC,
  TIKTOK: UTC,
};

/** How a network's daily dates are described in the UI. */
export function profileDayLabel(network: Network): string {
  const zone = PROFILE_TIME_ZONES[network];
  return zone
    ? `Days in the network's time zone (${zone.label})`
    : "Days as the network reports them (the doc lists no time zone)";
}

/**
 * The last complete day ("YYYY-MM-DD") in the network's time zone; UTC for
 * networks the doc doesn't list.
 */
export function lastCompleteDay(network: Network, now: Date): string {
  const zone = PROFILE_TIME_ZONES[network]?.iana ?? "UTC";
  const today = formatInTimeZone(now, zone, "yyyy-MM-dd");
  return new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
}
