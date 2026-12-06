/**
 * Combining metric values over days, profiles or posts. Safe for client
 * and server.
 *
 * - Daily activity counts are added up.
 * - lifetime_snapshot.* values are a state at a point in time, so a period
 *   takes the last available value (the doc's definition of "Followers").
 * - Breakdowns ("*_by_*") take the last available value too.
 * - Rates, ratios and scores ("*_rate", "*_per_*", "net_sentiment_score")
 *   can't be added up and the doc gives no way to combine them, so a total
 *   isn't shown for them.
 */
import type {
  MetricBreakdown,
  MetricValue,
  MetricValues,
} from "@/providers/types";

import { getMetricCatalog, type MetricDefinition } from "./catalog";
import type { MetricScope } from "./formulas";

import type { Network } from "@/generated/prisma/enums";

export type Aggregation = "sum" | "last" | "breakdown" | "none";

export function aggregationOf(key: string): Aggregation {
  if (/_by_/.test(key)) return "breakdown";
  if (/_rate$|_per_|net_sentiment_score/.test(key)) return "none";
  if (key.startsWith("lifetime_snapshot.")) return "last";
  return "sum";
}

export function isBreakdown(
  value: MetricValue | undefined,
): value is MetricBreakdown {
  return typeof value === "object" && value !== null;
}

export function numeric(value: MetricValue | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Totals of rows given oldest first. Keys never seen are left out; a key
 * whose values can't be combined is null.
 */
export function aggregateRows(
  rows: readonly MetricValues[],
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      const agg = aggregationOf(key);
      const n = numeric(value);
      if (agg === "breakdown") continue;
      if (agg === "none") {
        out[key] = null;
      } else if (n !== null) {
        out[key] = agg === "last" ? n : (out[key] ?? 0) + n;
      } else if (!(key in out)) {
        out[key] = null;
      }
    }
  }
  return out;
}

/** Sums breakdowns bucket by bucket (e.g. several profiles' countries). */
export function sumBreakdowns(
  breakdowns: readonly MetricBreakdown[],
): MetricBreakdown {
  const out: MetricBreakdown = {};
  for (const b of breakdowns) {
    for (const [bucket, n] of Object.entries(b)) {
      if (typeof n === "number" && Number.isFinite(n))
        out[bucket] = (out[bucket] ?? 0) + n;
    }
  }
  return out;
}

/** The metric definitions of a network, without duplicate keys. */
export function metricDefinitions(
  network: Network,
  scope: MetricScope,
): MetricDefinition[] {
  const catalog = getMetricCatalog(network);
  if (!catalog) return [];
  const list =
    scope === "profile" ? catalog.profileMetrics : catalog.postMetrics;
  const seen = new Set<string>();
  return list.filter((m) =>
    seen.has(m.key) ? false : (seen.add(m.key), true),
  );
}

export function isPremium(
  metric: Pick<MetricDefinition, "availability">,
): boolean {
  return metric.availability.startsWith("Premium");
}

/** Percentage change from `previous` to `current`; null when it can't be computed. */
export function percentChange(
  current: number | null,
  previous: number | null,
): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}
