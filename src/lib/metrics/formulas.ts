/**
 * The doc's calculated metrics ("<Network>: Calculated Profile Metrics" and
 * "Calculated Post Metrics"), evaluated exactly as written in the catalog
 * (src/lib/metrics/catalog.ts, generated from the doc). Safe for client and
 * server.
 *
 * A formula's terms are metric labels. Each term is resolved, in order:
 * 1. another calculated metric of the same list ("Engagements");
 * 2. "Followers" / "Fans": the last available
 *    lifetime_snapshot.followers_count in the period (the doc's definition;
 *    for posts, the profile's);
 * 3. a metric of that network with exactly that label;
 * 4. the key the doc uses for that label on other networks (TERM_KEYS),
 *    when the network lists that key under another label ("Total Likes",
 *    "Video Likes", "Views" for impressions, "Unique Impressions" for reach).
 * A term none of these finds means the doc lists no such metric for the
 * network: the formula is unavailable there and shows "—".
 *
 * Two decisions the doc leaves open:
 * - A key that appears twice in one sum is added once (Instagram post
 *   Engagements names Comments and Story Replies, which the doc gives the
 *   same key, lifetime.comments_count).
 * - "Pinterest: Calculated Post Metrics" is, as the doc says, derived from
 *   owned profile metrics, so it is evaluated as a profile metric.
 *
 * A calculated metric that uses a "Premium Analytics Required" metric is
 * premium too (e.g. YouTube Video Engagements uses Annotation Clicks).
 */
import type { Network } from "@/generated/prisma/enums";

import {
  type CalculatedMetric,
  getMetricCatalog,
  type MetricDefinition,
} from "./catalog";

export type MetricScope = "profile" | "post";

export const FOLLOWERS_KEY = "lifetime_snapshot.followers_count";

/**
 * Keys the doc uses for a formula term on networks where the label matches
 * exactly (without the "lifetime." prefix posts add).
 */
export const TERM_KEYS: Record<string, string> = {
  Impressions: "impressions",
  Reach: "impressions_unique",
  Likes: "likes",
  Dislikes: "dislikes",
  Comments: "comments_count",
  Shares: "shares_count",
  Saves: "saves",
  "Post Link Clicks": "post_link_clicks",
  "Video Views": "video_views",
};

export type FormulaTerm =
  | { kind: "metric"; label: string; key: string }
  | { kind: "calculated"; label: string }
  | { kind: "followers"; label: string }
  | { kind: "missing"; label: string };

export interface ResolvedFormula {
  name: string;
  /** The formula as the doc writes it. */
  formula: string;
  isDefault: boolean;
  scope: MetricScope;
  op: "followers" | "sum" | "difference" | "ratio";
  terms: FormulaTerm[];
  /** Why it can't be computed on this network; null = it can. */
  unavailable: string | null;
  /** How to show the value. */
  format: "count" | "percent" | "decimal";
  /**
   * True when a term is a "Premium Analytics Required" metric (directly or
   * through another calculated metric): shown only on premium plans.
   */
  premium: boolean;
}

const NETWORK_NAMES: Partial<Record<Network, string>> = {
  TWITTER: "X",
  FACEBOOK: "Facebook",
  INSTAGRAM: "Instagram",
  LINKEDIN: "LinkedIn",
  YOUTUBE: "YouTube",
  PINTEREST: "Pinterest",
  THREADS: "Threads",
  TIKTOK: "TikTok",
  BLUESKY: "Bluesky",
};

function lists(network: Network, scope: MetricScope) {
  const catalog = getMetricCatalog(network);
  if (!catalog) return { metrics: [], calculated: [] };
  if (scope === "profile") {
    return {
      metrics: catalog.profileMetrics,
      calculated: [
        ...catalog.calculatedProfileMetrics,
        // The doc: Pinterest's "Calculated Post Metrics" are derived from
        // owned profile metrics.
        ...(network === "PINTEREST" ? catalog.calculatedPostMetrics : []),
      ],
    };
  }
  return {
    metrics: catalog.postMetrics,
    calculated: network === "PINTEREST" ? [] : catalog.calculatedPostMetrics,
  };
}

function resolveTerm(
  label: string,
  metrics: readonly MetricDefinition[],
  calculated: readonly CalculatedMetric[],
  scope: MetricScope,
): FormulaTerm {
  if (calculated.some((c) => c.name === label)) {
    return { kind: "calculated", label };
  }
  if (label === "Followers" || label === "Fans") {
    return { kind: "followers", label };
  }
  const exact = metrics.find((m) => m.label === label);
  if (exact) return { kind: "metric", label, key: exact.key };
  const base = TERM_KEYS[label];
  if (base) {
    const key = scope === "post" ? `lifetime.${base}` : base;
    if (metrics.some((m) => m.key === key)) {
      return { kind: "metric", label, key };
    }
  }
  return { kind: "missing", label };
}

function formatOf(name: string, op: ResolvedFormula["op"]) {
  if (op !== "ratio") return "count" as const;
  return /Rate/.test(name) ? ("percent" as const) : ("decimal" as const);
}

const resolved = new Map<string, ResolvedFormula[]>();

/** One network's calculated metrics, resolved to metric keys. */
export function calculatedMetrics(
  network: Network,
  scope: MetricScope,
): ResolvedFormula[] {
  const cacheKey = `${network}:${scope}`;
  const cached = resolved.get(cacheKey);
  if (cached) return cached;
  const list = resolveFormulas(network, scope);
  resolved.set(cacheKey, list);
  return list;
}

function resolveFormulas(
  network: Network,
  scope: MetricScope,
): ResolvedFormula[] {
  const { metrics, calculated } = lists(network, scope);
  const premiumKeys = new Set(
    metrics
      .filter((m) => m.availability.startsWith("Premium"))
      .map((m) => m.key),
  );
  const premiumNames = new Set<string>();
  return calculated.map((c) => {
    const rhs = c.formula.slice(c.formula.indexOf("=") + 1).trim();
    let op: ResolvedFormula["op"];
    let labels: string[];
    if (/^the last available/.test(rhs)) {
      op = "followers";
      labels = [];
    } else if (rhs.includes("/")) {
      op = "ratio";
      labels = rhs.split("/").map((t) => t.trim());
    } else if (rhs.includes(" - ")) {
      op = "difference";
      labels = rhs.split(" - ").map((t) => t.trim());
    } else {
      op = "sum";
      labels = rhs.split("+").map((t) => t.trim());
    }
    const terms = labels.map((l) => resolveTerm(l, metrics, calculated, scope));
    const missing = terms.filter((t) => t.kind === "missing");
    const premium = terms.some(
      (t) =>
        (t.kind === "metric" && premiumKeys.has(t.key)) ||
        (t.kind === "calculated" && premiumNames.has(t.label)),
    );
    if (premium) premiumNames.add(c.name);
    const network_ = NETWORK_NAMES[network] ?? network;
    return {
      name: c.name,
      formula: c.formula,
      isDefault: c.isDefault,
      scope,
      op,
      terms,
      unavailable:
        missing.length > 0
          ? `The doc lists no ${missing.map((t) => `“${t.label}”`).join(" or ")} ${scope} metric for ${network_}.`
          : null,
      format: formatOf(c.name, op),
      premium,
    };
  });
}

/** Plain numeric values by metric key (breakdowns and missing left out). */
export type NumericValues = Record<string, number | null | undefined>;

/**
 * Evaluates every calculated metric of a network. `followers` is the last
 * available lifetime_snapshot.followers_count in the period (for posts,
 * the profile's). Returns null where the value can't be computed: a
 * missing metric, no data, or a division by zero. Without
 * `includePremium`, premium calculated metrics are null.
 */
export function evaluateCalculated(
  network: Network,
  scope: MetricScope,
  values: NumericValues,
  followers: number | null,
  { includePremium = true }: { includePremium?: boolean } = {},
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const f of calculatedMetrics(network, scope)) {
    out[f.name] =
      f.unavailable || (f.premium && !includePremium)
        ? null
        : evaluate(f, values, followers, out);
  }
  return out;
}

function termValue(
  term: FormulaTerm,
  values: NumericValues,
  followers: number | null,
  done: Record<string, number | null>,
): number | null {
  switch (term.kind) {
    case "metric": {
      const v = values[term.key];
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    }
    case "calculated":
      return done[term.label] ?? null;
    case "followers":
      return followers;
    case "missing":
      return null;
  }
}

function evaluate(
  f: ResolvedFormula,
  values: NumericValues,
  followers: number | null,
  done: Record<string, number | null>,
): number | null {
  if (f.op === "followers") return followers;
  if (f.op === "ratio") {
    const [a, b] = f.terms.map((t) => termValue(t, values, followers, done));
    if (a === null || a === undefined || b === null || b === undefined) {
      return null;
    }
    return b === 0 ? null : a / b;
  }
  // Sums and differences: each metric key once; no data at all → null;
  // otherwise a term with no value counts as 0.
  const seen = new Set<string>();
  const parts: (number | null)[] = [];
  for (const term of f.terms) {
    if (term.kind === "metric") {
      if (seen.has(term.key)) continue;
      seen.add(term.key);
    }
    parts.push(termValue(term, values, followers, done));
  }
  if (parts.every((p) => p === null)) return null;
  const [first = 0, ...rest] = parts.map((p) => p ?? 0);
  return f.op === "difference"
    ? rest.reduce((a, b) => a - b, first)
    : rest.reduce((a, b) => a + b, first);
}

/** "1,234", "3.45%", "0.052" or "—". */
export function formatMetricValue(
  value: number | null | undefined,
  format: ResolvedFormula["format"] = "count",
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (format === "percent") return `${(value * 100).toFixed(2)}%`;
  if (format === "decimal") return value.toFixed(3);
  return Math.round(value).toLocaleString("en");
}
