import "server-only";

import { fromZonedTime } from "date-fns-tz";

import type {
  ContentCategory,
  Network,
  PostType,
} from "@/generated/prisma/enums";
import {
  addDays,
  type ComparedValue,
  splitSort,
  dayCount,
  defaultPeriod,
  type DemographicBreakdown,
  type MetricRow,
  type NetworkReport,
  type Period,
  type PostColumn,
  type PostPerformanceReport,
  type PostRow,
  type ProfilePerformanceReport,
  type ReportProfile,
  type TagPerformanceReport,
  type TagPerformanceRow,
} from "@/lib/analytics/reports";
import { MAX_RESULTS, POST_PAGE_SIZE } from "@/lib/analytics/request";
import {
  aggregateRows,
  aggregationOf,
  isBreakdown,
  isPremium,
  metricDefinitions,
  numeric,
  percentChange,
  sumBreakdowns,
} from "@/lib/metrics/aggregate";
import {
  bucketLabel,
  DEMOGRAPHIC_LABELS,
  demographicKind,
} from "@/lib/metrics/demographics";
import {
  calculatedMetrics,
  evaluateCalculated,
  type MetricScope,
  type NumericValues,
  type ResolvedFormula,
} from "@/lib/metrics/formulas";
import { PROFILE_TIME_ZONES, profileDayLabel } from "@/lib/metrics/time-zones";
import { NETWORK_LABELS, NETWORKS, POST_TYPES } from "@/providers/networks";
import type { MetricBreakdown, MetricValues } from "@/providers/types";
import {
  type AnalyticsPost,
  findAnalyticsPosts,
  findAnalyticsProfiles,
  findAnalyticsTags,
  findLastFollowers,
  findProfileMetricDays,
  hasPremiumAnalytics,
  PUBLISHED_POST_TYPES,
  type ProfileMetricDay,
} from "@/server/repositories/analytics";

import { requireProfiles } from "./query";

/**
 * The Reports section's data. Every figure comes from stored daily profile
 * metrics and post lifetime metrics, filtered to the workspace, and from
 * the doc's formulas (src/lib/metrics/formulas.ts). Metrics the doc marks
 * "Premium Analytics Required" (and formulas that use them) are left out
 * unless the workspace's plan includes premium analytics.
 */

export interface ReportScopeInput {
  profiles: string[];
  from?: string;
  to?: string;
}

export interface ReportScope {
  profiles: ReportProfile[];
  period: Period;
  previousPeriod: Period;
  premium: boolean;
}

/** The chosen profiles (default: all, up to 100) and period. */
export async function reportScope(
  workspaceId: string,
  input: ReportScopeInput,
  now: Date,
): Promise<ReportScope> {
  const profiles =
    input.profiles.length > 0
      ? await requireProfiles(workspaceId, input.profiles)
      : (await findAnalyticsProfiles(workspaceId)).slice(0, 100);
  const fallback = defaultPeriod(now);
  const period = {
    start: input.from ?? fallback.from,
    end: input.to ?? fallback.to,
  };
  const days = dayCount(period.start, period.end);
  return {
    profiles,
    period,
    previousPeriod: {
      start: addDays(period.start, -days),
      end: addDays(period.start, -1),
    },
    premium: await hasPremiumAnalytics(workspaceId),
  };
}

/** Numbers only, without metrics this plan doesn't show. */
function visible(
  network: Network,
  scope: MetricScope,
  values: MetricValues,
  premium: boolean,
): NumericValues {
  const hidden = premium
    ? new Set<string>()
    : new Set(
        metricDefinitions(network, scope)
          .filter(isPremium)
          .map((m) => m.key),
      );
  const out: NumericValues = {};
  for (const [key, value] of Object.entries(values)) {
    const n = numeric(value);
    if (n !== null && !hidden.has(key)) out[key] = n;
  }
  return out;
}

/** Adds up values that exist; null when none does. */
function sum(values: (number | null | undefined)[]): number | null {
  let total: number | null = null;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) total = (total ?? 0) + v;
  }
  return total;
}

function ratio(a: number | null, b: number | null): number | null {
  return a === null || b === null || b === 0 ? null : a / b;
}

function compared(
  key: string,
  label: string,
  value: number | null,
  previous: number | null,
  format: ComparedValue["format"] = "count",
  note?: string,
): ComparedValue {
  return {
    key,
    label,
    value,
    previous,
    change: format === "count" ? percentChange(value, previous) : null,
    format,
    ...(note ? { note } : {}),
  };
}

// ---------------------------------------------------------------------------
// Profile Performance
// ---------------------------------------------------------------------------

interface ProfileFigures {
  followers: number | null;
  impressions: number | null;
  engagements: number | null;
  netFollowerGrowth: number | null;
  postsSent: number | null;
}

function figures(
  network: Network,
  values: NumericValues,
  followers: number | null,
  premium: boolean,
): ProfileFigures {
  const calc = evaluateCalculated(network, "profile", values, followers, {
    includePremium: premium,
  });
  return {
    followers,
    impressions: values.impressions ?? null,
    engagements: calc.Engagements ?? null,
    netFollowerGrowth:
      values.net_follower_growth ?? calc["Net Follower Growth"] ?? null,
    postsSent: values.posts_sent_count ?? null,
  };
}

function rowsByProfile(days: ProfileMetricDay[]) {
  const out = new Map<string, ProfileMetricDay[]>();
  for (const day of days) {
    out.set(day.profileId, [...(out.get(day.profileId) ?? []), day]);
  }
  return out;
}

async function periodFigures(
  workspaceId: string,
  scope: ReportScope,
  period: Period,
) {
  const ids = scope.profiles.map((p) => p.id);
  const [days, followers] = await Promise.all([
    findProfileMetricDays(workspaceId, ids, period),
    findLastFollowers(workspaceId, ids, period),
  ]);
  const byProfile = rowsByProfile(days);
  const perProfile = scope.profiles.map((p) => {
    const rows = (byProfile.get(p.id) ?? []).map((d) =>
      visible(p.network, "profile", d.metrics, scope.premium),
    );
    const totals = aggregateRows(rows as MetricValues[]) as NumericValues;
    return {
      profile: p,
      figures: figures(
        p.network,
        totals,
        followers.get(p.id) ?? null,
        scope.premium,
      ),
    };
  });
  return { days, perProfile };
}

function totalFigures(list: ProfileFigures[]) {
  const both = list.filter(
    (f) => f.engagements !== null && f.impressions !== null,
  );
  return {
    followers: sum(list.map((f) => f.followers)),
    netFollowerGrowth: sum(list.map((f) => f.netFollowerGrowth)),
    impressions: sum(list.map((f) => f.impressions)),
    engagements: sum(list.map((f) => f.engagements)),
    // Only profiles whose network reports both (TikTok has no impressions).
    engagementRate: ratio(
      sum(both.map((f) => f.engagements)),
      sum(both.map((f) => f.impressions)),
    ),
    postsSent: sum(list.map((f) => f.postsSent)),
  };
}

export async function profilePerformanceReport(
  workspaceId: string,
  scope: ReportScope,
): Promise<ProfilePerformanceReport> {
  const [current, previous] = await Promise.all([
    periodFigures(workspaceId, scope, scope.period),
    periodFigures(workspaceId, scope, scope.previousPeriod),
  ]);
  const now = totalFigures(current.perProfile.map((p) => p.figures));
  const before = totalFigures(previous.perProfile.map((p) => p.figures));

  const networkOf = new Map(scope.profiles.map((p) => [p.id, p.network]));
  const byDate = new Map<string, ProfileFigures[]>();
  for (const day of current.days) {
    const network = networkOf.get(day.profileId)!;
    const values = visible(network, "profile", day.metrics, scope.premium);
    byDate.set(day.date, [
      ...(byDate.get(day.date) ?? []),
      figures(network, values, null, scope.premium),
    ]);
  }
  const trend: ProfilePerformanceReport["trend"] = [];
  for (
    let date = scope.period.start;
    date <= scope.period.end;
    date = addDays(date, 1)
  ) {
    const list = byDate.get(date) ?? [];
    trend.push({
      date,
      impressions: sum(list.map((f) => f.impressions)),
      engagements: sum(list.map((f) => f.engagements)),
      netFollowerGrowth: sum(list.map((f) => f.netFollowerGrowth)),
    });
  }

  return {
    period: scope.period,
    previousPeriod: scope.previousPeriod,
    profiles: scope.profiles,
    summary: [
      compared(
        "followers",
        "Followers",
        now.followers,
        before.followers,
        "count",
        "Last available count in the period, added up across profiles",
      ),
      compared(
        "net_follower_growth",
        "Net follower growth",
        now.netFollowerGrowth,
        before.netFollowerGrowth,
      ),
      compared(
        "impressions",
        "Impressions",
        now.impressions,
        before.impressions,
        "count",
        "Networks that report impressions",
      ),
      compared(
        "engagements",
        "Engagements",
        now.engagements,
        before.engagements,
        "count",
        "Each network's Engagements formula",
      ),
      compared(
        "engagement_rate",
        "Engagement rate (per impression)",
        now.engagementRate,
        before.engagementRate,
        "percent",
        "Engagements / Impressions, profiles that report both",
      ),
      compared("posts_sent", "Posts sent", now.postsSent, before.postsSent),
    ],
    trend,
    byProfile: current.perProfile.map(({ profile, figures: f }) => ({
      id: profile.id,
      name: profile.name,
      network: profile.network,
      followers: f.followers,
      impressions: f.impressions,
      engagements: f.engagements,
      engagementRate: ratio(f.engagements, f.impressions),
      netFollowerGrowth: f.netFollowerGrowth,
    })),
  };
}

// ---------------------------------------------------------------------------
// Per-network report
// ---------------------------------------------------------------------------

/** Per-profile totals, then added up across profiles. */
function combineProfiles(
  perProfile: Record<string, number | null>[],
): NumericValues {
  const out: NumericValues = {};
  for (const totals of perProfile) {
    for (const [key, value] of Object.entries(totals)) {
      out[key] = value === null ? (out[key] ?? null) : (out[key] ?? 0) + value;
    }
  }
  return out;
}

async function networkTotals(
  workspaceId: string,
  profiles: ReportProfile[],
  network: Network,
  period: Period,
  premium: boolean,
) {
  const ids = profiles.map((p) => p.id);
  const [days, followers] = await Promise.all([
    findProfileMetricDays(workspaceId, ids, period),
    findLastFollowers(workspaceId, ids, period),
  ]);
  const byProfile = rowsByProfile(days);
  const perProfile = profiles.map((p) =>
    aggregateRows(
      (byProfile.get(p.id) ?? []).map(
        (d) => visible(network, "profile", d.metrics, premium) as MetricValues,
      ),
    ),
  );
  const totals = combineProfiles(perProfile);
  const followerTotal = sum(ids.map((id) => followers.get(id)));
  return { days, byProfile, totals, followerTotal };
}

function metricRows(
  network: Network,
  scope: MetricScope,
  current: NumericValues,
  previous: NumericValues,
  premium: boolean,
): { rows: MetricRow[]; locked: string[] } {
  const rows: MetricRow[] = [];
  const locked: string[] = [];
  for (const def of metricDefinitions(network, scope)) {
    if (aggregationOf(def.key) === "breakdown") continue;
    if (isPremium(def) && !premium) {
      locked.push(def.label);
      continue;
    }
    const additive = aggregationOf(def.key) !== "none";
    const value = additive ? (current[def.key] ?? null) : null;
    const before = additive ? (previous[def.key] ?? null) : null;
    rows.push({
      ...compared(def.key, def.label, value, before),
      premium: isPremium(def),
      ...(additive
        ? {}
        : { note: "A rate or score: not added up over the period" }),
    });
  }
  return { rows, locked };
}

function calculatedRows(
  formulas: ResolvedFormula[],
  current: Record<string, number | null>,
  previous: Record<string, number | null>,
  premium: boolean,
): { rows: MetricRow[]; locked: string[] } {
  const rows: MetricRow[] = [];
  const locked: string[] = [];
  for (const f of formulas) {
    if (f.premium && !premium) {
      locked.push(f.name);
      continue;
    }
    rows.push({
      ...compared(
        `calc:${f.name}`,
        f.name,
        current[f.name] ?? null,
        previous[f.name] ?? null,
        f.format,
      ),
      premium: f.premium,
      formula: f.formula,
      unavailable: f.unavailable,
    });
  }
  return { rows, locked };
}

function latestBreakdowns(
  network: Network,
  byProfile: Map<string, ProfileMetricDay[]>,
): DemographicBreakdown[] {
  const keys = metricDefinitions(network, "profile")
    .map((m) => m.key)
    .filter((k) => demographicKind(k) !== null);
  return keys.map((key) => {
    const latest: MetricBreakdown[] = [];
    for (const rows of byProfile.values()) {
      for (let i = rows.length - 1; i >= 0; i--) {
        const value = rows[i]!.metrics[key];
        if (isBreakdown(value)) {
          latest.push(value);
          break;
        }
      }
    }
    const kind = demographicKind(key)!;
    const combined = sumBreakdowns(latest);
    const buckets = Object.entries(combined)
      .map(([bucket, value]) => ({
        bucket,
        label: bucketLabel(kind, bucket),
        value,
      }))
      .sort((a, b) => b.value - a.value);
    return {
      key,
      label: DEMOGRAPHIC_LABELS[kind],
      buckets,
      total: buckets.reduce((a, b) => a + b.value, 0),
    };
  });
}

/** A UTC range for dates in a time zone: start 00:00 to end + 1 00:00. */
function createdRange(period: Period, timeZone: string) {
  return {
    createdFrom: fromZonedTime(`${period.start}T00:00:00`, timeZone),
    createdTo: fromZonedTime(`${addDays(period.end, 1)}T00:00:00`, timeZone),
  };
}

export async function networkReport(
  workspaceId: string,
  scope: ReportScope,
  network: Network,
): Promise<NetworkReport> {
  const profiles = scope.profiles.filter((p) => p.network === network);
  const [current, previous] = await Promise.all([
    networkTotals(workspaceId, profiles, network, scope.period, scope.premium),
    networkTotals(
      workspaceId,
      profiles,
      network,
      scope.previousPeriod,
      scope.premium,
    ),
  ]);
  const options = { includePremium: scope.premium };
  const metrics = metricRows(
    network,
    "profile",
    current.totals,
    previous.totals,
    scope.premium,
  );
  const calculated = calculatedRows(
    calculatedMetrics(network, "profile"),
    evaluateCalculated(
      network,
      "profile",
      current.totals,
      current.followerTotal,
      options,
    ),
    evaluateCalculated(
      network,
      "profile",
      previous.totals,
      previous.followerTotal,
      options,
    ),
    scope.premium,
  );

  // Daily totals across the network's profiles.
  const series = [
    ...metrics.rows
      .filter((m) => ["sum", "last"].includes(aggregationOf(m.key)))
      .map((m) => ({ key: m.key, label: m.label })),
    ...calculatedMetrics(network, "profile")
      .filter(
        (f) =>
          f.format === "count" &&
          f.op !== "followers" &&
          !f.unavailable &&
          (scope.premium || !f.premium),
      )
      .map((f) => ({ key: `calc:${f.name}`, label: f.name })),
  ];
  const byDate = new Map<string, MetricValues[]>();
  for (const day of current.days) {
    byDate.set(day.date, [...(byDate.get(day.date) ?? []), day.metrics]);
  }
  const trend: NetworkReport["trend"] = [];
  for (
    let date = scope.period.start;
    date <= scope.period.end;
    date = addDays(date, 1)
  ) {
    const rows = byDate.get(date) ?? [];
    const totals = combineProfiles(
      rows.map((r) =>
        aggregateRows([
          visible(network, "profile", r, scope.premium) as MetricValues,
        ]),
      ),
    );
    const calc = evaluateCalculated(network, "profile", totals, null, options);
    const values: Record<string, number | null> = {};
    for (const s of series) {
      values[s.key] = s.key.startsWith("calc:")
        ? (calc[s.key.slice(5)] ?? null)
        : (totals[s.key] ?? null);
    }
    trend.push({ date, values });
  }

  // The network's posts in the period, by its own time zone.
  const timeZone = PROFILE_TIME_ZONES[network]?.iana ?? "UTC";
  const posts = await findAnalyticsPosts(workspaceId, {
    profileIds: profiles.map((p) => p.id),
    ...createdRange(scope.period, timeZone),
    take: MAX_RESULTS,
  });
  const postTotals = aggregateRows(
    posts.map(
      (p) => visible(network, "post", p.metrics, scope.premium) as MetricValues,
    ),
  ) as NumericValues;
  const postMetrics = metricRows(
    network,
    "post",
    postTotals,
    {},
    scope.premium,
  );
  const postCalculated = calculatedRows(
    calculatedMetrics(network, "post"),
    evaluateCalculated(
      network,
      "post",
      postTotals,
      current.followerTotal,
      options,
    ),
    {},
    scope.premium,
  );

  return {
    network,
    period: scope.period,
    previousPeriod: scope.previousPeriod,
    profiles,
    timeZoneLabel: profileDayLabel(network),
    premium: scope.premium,
    profileMetrics: metrics.rows,
    calculatedProfileMetrics: calculated.rows,
    lockedMetrics: [
      ...metrics.locked,
      ...calculated.locked,
      ...postMetrics.locked,
      ...postCalculated.locked,
    ],
    trend,
    trendSeries: series,
    demographics: latestBreakdowns(network, current.byProfile),
    posts: {
      count: posts.length,
      metrics: postMetrics.rows.map((r) => ({
        ...r,
        previous: null,
        change: null,
      })),
      calculated: postCalculated.rows.map((r) => ({
        ...r,
        previous: null,
        change: null,
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Posts and tags
// ---------------------------------------------------------------------------

export interface PostReportInput {
  tags: string[];
  postTypes: string[];
  categories: string[];
  columns: string[];
  sort?: string;
  page?: number;
}

const DEFAULT_COLUMNS = [
  "lifetime.impressions",
  "calc:Engagements",
  "calc:Engagement Rate (per Impression)",
  "lifetime.video_views",
];

/** Metric and calculated-metric columns for the profiles' networks. */
export function postColumns(
  networks: Network[],
  premium: boolean,
): { columns: PostColumn[]; locked: number } {
  const columns = new Map<string, PostColumn>();
  const lockedKeys = new Set<string>();
  const ordered = NETWORKS.filter((n) => networks.includes(n));
  for (const network of ordered) {
    for (const def of metricDefinitions(network, "post")) {
      if (aggregationOf(def.key) === "breakdown") continue;
      if (isPremium(def) && !premium) {
        lockedKeys.add(def.key);
        continue;
      }
      const column = columns.get(def.key);
      if (column) column.networks.push(network);
      else
        columns.set(def.key, {
          key: def.key,
          label: def.label,
          format: "count",
          premium: isPremium(def),
          networks: [network],
        });
    }
  }
  for (const network of ordered) {
    for (const f of calculatedMetrics(network, "post")) {
      if (f.unavailable) continue;
      const key = `calc:${f.name}`;
      if (f.premium && !premium) {
        lockedKeys.add(key);
        continue;
      }
      const column = columns.get(key);
      if (column) column.networks.push(network);
      else
        columns.set(key, {
          key,
          label: f.name,
          format: f.format,
          premium: f.premium,
          networks: [network],
        });
    }
  }
  return { columns: [...columns.values()], locked: lockedKeys.size };
}

function postValues(
  post: AnalyticsPost,
  keys: string[],
  followers: number | null,
  premium: boolean,
): Record<string, number | null> {
  const values = visible(post.network, "post", post.metrics, premium);
  const calc = keys.some((k) => k.startsWith("calc:"))
    ? evaluateCalculated(post.network, "post", values, followers, {
        includePremium: premium,
      })
    : {};
  const out: Record<string, number | null> = {};
  for (const key of keys) {
    out[key] = key.startsWith("calc:")
      ? (calc[key.slice(5)] ?? null)
      : (values[key] ?? null);
  }
  return out;
}

function postTypeLabel(type: PostType) {
  const info = POST_TYPES[type];
  return `${NETWORK_LABELS[info.network]} ${info.description}`;
}

async function scopedPosts(
  workspaceId: string,
  scope: ReportScope,
  timeZone: string,
  filters: {
    tags?: string[];
    postTypes?: PostType[];
    contentCategories?: ContentCategory[];
  },
) {
  const posts = await findAnalyticsPosts(workspaceId, {
    profileIds: scope.profiles.map((p) => p.id),
    ...createdRange(scope.period, timeZone),
    tagIds: filters.tags,
    postTypes: filters.postTypes,
    contentCategories: filters.contentCategories,
    take: MAX_RESULTS + 1,
  });
  return {
    posts: posts.slice(0, MAX_RESULTS),
    truncated: posts.length > MAX_RESULTS,
  };
}

/**
 * Post Performance. Dates are the user's (`timeZone`); "Followers" in a
 * formula is the profile's last available count in the period.
 */
export async function postPerformanceReport(
  workspaceId: string,
  scope: ReportScope,
  input: PostReportInput,
  timeZone: string,
): Promise<PostPerformanceReport> {
  const networks = [...new Set(scope.profiles.map((p) => p.network))];
  const { columns, locked } = postColumns(networks, scope.premium);
  const known = new Set(columns.map((c) => c.key));
  const chosen = input.columns.filter((c) => known.has(c));
  const selected =
    chosen.length > 0
      ? chosen
      : DEFAULT_COLUMNS.filter((c) => known.has(c)).length > 0
        ? DEFAULT_COLUMNS.filter((c) => known.has(c))
        : columns.slice(0, 4).map((c) => c.key);

  const [sortKey, sortDir] = splitSort(input.sort ?? "created_time:desc");
  const sortBy =
    sortKey === "created_time" || known.has(sortKey) ? sortKey : "created_time";
  const direction = sortDir === "asc" ? 1 : -1;

  const allowedTypes = PUBLISHED_POST_TYPES.filter((t) =>
    networks.includes(POST_TYPES[t].network),
  );
  const [{ posts, truncated }, followers, tags] = await Promise.all([
    scopedPosts(workspaceId, scope, timeZone, {
      tags: input.tags,
      postTypes: input.postTypes.filter((t): t is PostType =>
        (allowedTypes as string[]).includes(t),
      ),
      contentCategories: input.categories as ContentCategory[],
    }),
    findLastFollowers(
      workspaceId,
      scope.profiles.map((p) => p.id),
      scope.period,
    ),
    findAnalyticsTags(workspaceId),
  ]);
  if (
    input.postTypes.length > 0 &&
    !input.postTypes.some((t) => (allowedTypes as string[]).includes(t))
  ) {
    posts.length = 0;
  }

  const names = new Map(scope.profiles.map((p) => [p.id, p.name]));
  const keys = [
    ...new Set([...selected, ...(sortBy === "created_time" ? [] : [sortBy])]),
  ];
  const rows: PostRow[] = posts.map((post) => ({
    id: post.id,
    guid: post.guid,
    profileName: names.get(post.profileId) ?? "",
    network: post.network,
    postType: post.postType,
    postTypeLabel: postTypeLabel(post.postType),
    contentCategory: post.contentCategory,
    createdTime: post.createdTime.toISOString(),
    text: (post.text ?? post.title ?? "").slice(0, 280),
    permaLink: post.permaLink,
    tags: post.tags,
    values: postValues(
      post,
      keys,
      followers.get(post.profileId) ?? null,
      scope.premium,
    ),
  }));
  rows.sort((a, b) => {
    if (sortBy === "created_time") {
      return a.createdTime < b.createdTime
        ? -direction
        : a.createdTime > b.createdTime
          ? direction
          : 0;
    }
    const x = a.values[sortBy] ?? null;
    const y = b.values[sortBy] ?? null;
    if (x === null) return y === null ? 0 : 1; // no value: last
    if (y === null) return -1;
    return (x - y) * direction;
  });

  const totalPages = Math.max(1, Math.ceil(rows.length / POST_PAGE_SIZE));
  const page = Math.min(input.page ?? 1, totalPages);
  return {
    period: scope.period,
    profiles: scope.profiles,
    columns,
    selected,
    sort: `${sortBy}:${direction === 1 ? "asc" : "desc"}`,
    rows: rows.slice((page - 1) * POST_PAGE_SIZE, page * POST_PAGE_SIZE),
    total: rows.length,
    truncated,
    page,
    totalPages,
    premium: scope.premium,
    lockedMetrics: locked,
    postTypes: allowedTypes.map((t) => ({ value: t, label: postTypeLabel(t) })),
    tags: tags.map((t) => ({ id: t.id, text: t.text })),
  };
}

/**
 * Tag Performance: published posts grouped by tag (a post with two tags
 * counts in both), plus posts without tags.
 */
export async function tagPerformanceReport(
  workspaceId: string,
  scope: ReportScope,
  timeZone: string,
): Promise<TagPerformanceReport> {
  const [{ posts, truncated }, followers, tags] = await Promise.all([
    scopedPosts(workspaceId, scope, timeZone, {}),
    findLastFollowers(
      workspaceId,
      scope.profiles.map((p) => p.id),
      scope.period,
    ),
    findAnalyticsTags(workspaceId),
  ]);
  const KEYS = [
    "lifetime.impressions",
    "calc:Engagements",
    "lifetime.video_views",
  ];
  const groups = new Map<
    string | null,
    { posts: number; values: Record<string, number | null>[] }
  >();
  for (const post of posts) {
    const values = postValues(
      post,
      KEYS,
      followers.get(post.profileId) ?? null,
      scope.premium,
    );
    const ids = post.tags.length > 0 ? post.tags.map((t) => t.id) : [null];
    for (const id of ids) {
      const group = groups.get(id) ?? { posts: 0, values: [] };
      group.posts += 1;
      group.values.push(values);
      groups.set(id, group);
    }
  }
  const text = new Map(tags.map((t) => [t.id, t.text]));
  const rows: TagPerformanceRow[] = [...groups.entries()].map(([id, group]) => {
    const both = group.values.filter(
      (v) =>
        v["calc:Engagements"] !== null && v["lifetime.impressions"] !== null,
    );
    return {
      id,
      text: id === null ? "No tag" : (text.get(id) ?? "Removed tag"),
      posts: group.posts,
      impressions: sum(group.values.map((v) => v["lifetime.impressions"])),
      engagements: sum(group.values.map((v) => v["calc:Engagements"])),
      engagementRate: ratio(
        sum(both.map((v) => v["calc:Engagements"])),
        sum(both.map((v) => v["lifetime.impressions"])),
      ),
      videoViews: sum(group.values.map((v) => v["lifetime.video_views"])),
    };
  });
  rows.sort(
    (a, b) =>
      (a.id === null ? 1 : 0) - (b.id === null ? 1 : 0) ||
      b.posts - a.posts ||
      a.text.localeCompare(b.text),
  );
  return { period: scope.period, profiles: scope.profiles, rows, truncated };
}
