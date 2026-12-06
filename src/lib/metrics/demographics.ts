/**
 * Demographic breakdowns: the doc's "followers_by_*" profile metrics. The
 * doc names them per network (Facebook, Instagram, LinkedIn, TikTok) but
 * gives no value format; the app stores each as { bucket: count } (see
 * MetricBreakdown in src/providers/types.ts). Safe for client and server.
 */
import type { Network } from "@/generated/prisma/enums";

import { getMetricCatalog } from "./catalog";

export type DemographicKind =
  "age_gender" | "gender" | "city" | "country" | "job_function" | "seniority";

export const DEMOGRAPHIC_LABELS: Record<DemographicKind, string> = {
  age_gender: "Followers by age and gender",
  gender: "Followers by gender",
  city: "Followers by city",
  country: "Followers by country",
  job_function: "Followers by job function",
  seniority: "Followers by seniority",
};

/** The kind of breakdown a metric key holds, or null. */
export function demographicKind(key: string): DemographicKind | null {
  const match =
    /followers_by_(age_gender|gender|city|country|job_function|seniority)$/.exec(
      key,
    );
  return (match?.[1] as DemographicKind | undefined) ?? null;
}

/** The demographic metric keys the doc lists for a network's profiles. */
export function demographicKeys(network: Network): string[] {
  const keys =
    getMetricCatalog(network)?.profileMetrics.map((m) => m.key) ?? [];
  return [...new Set(keys)].filter((k) => demographicKind(k) !== null);
}

export const GENDER_LABELS: Record<string, string> = {
  F: "Women",
  M: "Men",
  U: "Unspecified",
};

/** "F.25-34" → "Women 25-34"; ISO country codes → names; others as-is. */
export function bucketLabel(kind: DemographicKind, bucket: string): string {
  if (kind === "gender") return GENDER_LABELS[bucket] ?? bucket;
  if (kind === "age_gender") {
    const [gender, age] = bucket.split(".");
    return `${GENDER_LABELS[gender ?? ""] ?? gender} ${age ?? ""}`.trim();
  }
  if (kind === "country" && /^[A-Z]{2}$/.test(bucket)) {
    try {
      return (
        new Intl.DisplayNames(["en"], { type: "region" }).of(bucket) ?? bucket
      );
    } catch {
      return bucket;
    }
  }
  return bucket;
}
