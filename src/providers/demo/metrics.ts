/**
 * Demo metric values. Uses ONLY the metric keys the reference doc lists for
 * each network (src/lib/metrics/catalog.ts): plain counts, and the
 * follower demographics ("followers_by_*") in the app's breakdown format
 * ({ bucket: count }, see MetricBreakdown). The doc gives no value format
 * for other breakdowns ("posts_sent_by_*"), rates and scores ("*_rate",
 * "*_per_*", "net_sentiment_score") or durations and money (units
 * unspecified), so the demo leaves those out rather than guess.
 */
import type {
  ContentCategory,
  Network,
  PostType,
} from "@/generated/prisma/enums";
import { getMetricCatalog } from "@/lib/metrics/catalog";
import {
  type DemographicKind,
  demographicKeys,
  demographicKind,
} from "@/lib/metrics/demographics";

import type { MetricBreakdown, MetricValues } from "../types";
import { createRandom, hashSeed, type Random } from "./random";

const NOT_A_COUNT =
  /_by_|_rate$|_per_|net_sentiment_score|video_length|minutes_watched|view_time|earnings|cost/;

/** True if the demo can generate a value for this metric key. */
export function isCountMetric(key: string): boolean {
  return !NOT_A_COUNT.test(key);
}

export function demoProfileMetricKeys(network: Network): string[] {
  const keys =
    getMetricCatalog(network)?.profileMetrics.map((m) => m.key) ?? [];
  return [...new Set(keys)].filter(isCountMetric);
}

export function demoPostMetricKeys(network: Network): string[] {
  const keys = getMetricCatalog(network)?.postMetrics.map((m) => m.key) ?? [];
  return [...new Set(keys)].filter(isCountMetric);
}

/** A profile's audience size: stable for the profile. */
export function audienceSize(nativeId: string): number {
  return createRandom(hashSeed("audience", nativeId)).int(1_500, 85_000);
}

type Scale =
  | "reach"
  | "engagement"
  | "small"
  | "followers"
  | "following"
  | "posts"
  | "inbox";

function scaleOf(key: string): Scale {
  const k = key.replace(/^lifetime(_snapshot)?\./, "");
  if (k === "followers_count") return "followers";
  if (k === "following_count") return "following";
  if (/follower|following|subscribers_/.test(k)) return "small";
  if (/impressions|views|reach|video_views/.test(k)) return "reach";
  if (/posts_sent_count|pin_count|videos_added|videos_removed/.test(k))
    return "posts";
  if (/inbox_counts/.test(k)) return "inbox";
  if (
    /install|story_exits|story_taps|dislikes|question_answers|vote_count/.test(
      k,
    )
  )
    return "small";
  return "engagement";
}

function valueFor(
  scale: Scale,
  reach: number,
  audience: number,
  rng: Random,
): number {
  switch (scale) {
    case "followers":
      return audience;
    case "following":
      return Math.round(audience * 0.02) + rng.int(10, 120);
    case "reach":
      return Math.round(reach * rng.float(0.6, 1.15));
    case "engagement":
      return Math.round(reach * rng.float(0.004, 0.04));
    case "small":
      return rng.int(0, Math.max(3, Math.round(reach * 0.002)));
    case "posts":
      return rng.int(0, 3);
    case "inbox":
      return rng.int(0, 25);
  }
}

/**
 * Makes related values add up: "x" = "x_organic" + "x_paid" when all three
 * keys exist, "*_unique" ≤ its base, and net follower growth = gained − lost.
 */
function reconcile(values: Record<string, number>, rng: Random) {
  for (const key of Object.keys(values)) {
    const organic = `${key}_organic`;
    const paid = `${key}_paid`;
    if (organic in values && paid in values) {
      values[organic] = Math.round(values[key] * rng.float(0.75, 0.97));
      values[paid] = values[key] - values[organic];
    }
    const unique = `${key}_unique`;
    if (unique in values) {
      values[unique] = Math.min(values[unique], values[key]);
    }
  }
  if ("followers_gained" in values && "followers_lost" in values) {
    values.followers_lost = Math.min(
      values.followers_lost,
      values.followers_gained,
    );
    if ("net_follower_growth" in values) {
      values.net_follower_growth =
        values.followers_gained - values.followers_lost;
    }
  }
  return values;
}

/**
 * One day of profile metrics. Follower count grows slowly over time;
 * everything else is a daily count.
 */
export function demoProfileMetricsForDay(
  network: Network,
  nativeId: string,
  date: string,
  dayIndex: number,
): MetricValues {
  const rng = createRandom(hashSeed("profile-metrics", nativeId, date));
  const audience = audienceSize(nativeId) + dayIndex * rng.int(3, 25);
  const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
  const reach = Math.round(
    audience * rng.float(0.05, 0.3) * (weekend ? 0.7 : 1),
  );
  const values: Record<string, number> = {};
  for (const key of demoProfileMetricKeys(network)) {
    values[key] = valueFor(scaleOf(key), reach, audience, rng);
  }
  const followers = values["lifetime_snapshot.followers_count"] ?? audience;
  const breakdowns: MetricValues = {};
  for (const key of demographicKeys(network)) {
    breakdowns[key] = demoBreakdown(
      demographicKind(key)!,
      followers,
      createRandom(hashSeed("demographics", nativeId, key)),
    );
  }
  return { ...reconcile(values, rng), ...breakdowns };
}

const BUCKETS: Record<DemographicKind, string[]> = {
  age_gender: ["F", "M", "U"].flatMap((g) =>
    ["13-17", "18-24", "25-34", "35-44", "45-54", "55-64", "65+"].map(
      (age) => `${g}.${age}`,
    ),
  ),
  gender: ["F", "M", "U"],
  country: ["US", "IN", "GB", "BR", "DE", "CA", "AU", "MX", "FR", "ES"],
  city: [
    "New York, US",
    "Mumbai, IN",
    "London, GB",
    "São Paulo, BR",
    "Berlin, DE",
    "Toronto, CA",
    "Sydney, AU",
    "Mexico City, MX",
    "Paris, FR",
    "Madrid, ES",
  ],
  job_function: [
    "Marketing",
    "Sales",
    "Engineering",
    "Operations",
    "Business Development",
    "Education",
    "Media and Communication",
    "Information Technology",
  ],
  seniority: [
    "Entry",
    "Senior",
    "Manager",
    "Director",
    "VP",
    "CXO",
    "Owner",
    "Unpaid",
  ],
};

/**
 * A stable demographic breakdown that adds up to `total` (the profile's
 * audience shape doesn't change from day to day; only its size does).
 */
function demoBreakdown(
  kind: DemographicKind,
  total: number,
  rng: Random,
): MetricBreakdown {
  const buckets = BUCKETS[kind];
  const weights = buckets.map((_, i) => rng.float(0.2, 1) / (i + 1) ** 0.6);
  const sum = weights.reduce((a, b) => a + b, 0);
  const out: MetricBreakdown = {};
  let left = total;
  buckets.forEach((bucket, i) => {
    const value =
      i === buckets.length - 1 ? left : Math.round((total * weights[i]!) / sum);
    out[bucket] = Math.max(0, Math.min(value, left));
    left -= out[bucket]!;
  });
  return out;
}

/** Lifetime metrics for one published post. */
export function demoPostMetrics(
  network: Network,
  nativeId: string,
  post: {
    guid: string;
    postType: PostType;
    contentCategory?: ContentCategory | null;
  },
): MetricValues {
  const rng = createRandom(hashSeed("post-metrics", post.guid));
  const audience = audienceSize(nativeId);
  const reach = Math.round(audience * rng.float(0.02, 0.45));
  const isVideo =
    post.contentCategory === "VIDEO" || /VIDEO|TIKTOK/.test(post.postType);
  const isStory = post.postType === "INSTAGRAM_STORY";
  const values: Record<string, number> = {};
  for (const key of demoPostMetricKeys(network)) {
    if (/video|annotation|card_|reels|red_/.test(key) && !isVideo) continue;
    if (/story_/.test(key) && !isStory) continue;
    if (
      /vote_count|question_answers/.test(key) &&
      post.contentCategory !== "POLL"
    )
      continue;
    values[key] = valueFor(scaleOf(key), reach, audience, rng);
  }
  return reconcile(values, rng);
}
