import "server-only";

import type { Network } from "@/generated/prisma/enums";
import {
  AnalyticsRequestError,
  MAX_RESULTS,
  type Paging,
  type PostAnalyticsRequest,
  type PostField,
  type ProfileAnalyticsRequest,
  pageSlice,
} from "@/lib/analytics/request";
import { isPremium, metricDefinitions, numeric } from "@/lib/metrics/aggregate";
import type { MetricScope } from "@/lib/metrics/formulas";
import { NETWORK_LABELS } from "@/providers/networks";
import type { MetricValue, MetricValues } from "@/providers/types";
import {
  type AnalyticsPost,
  type AnalyticsProfile,
  findAnalyticsPosts,
  findAnalyticsProfiles,
  findProfileMetricDays,
  hasPremiumAnalytics,
} from "@/server/repositories/analytics";

/**
 * The analytics query service, in the doc's request and response style
 * (Owned Profile Analytics and Post Analytics endpoints). Requests are
 * parsed and limited by src/lib/analytics/request.ts.
 */

/** The workspace's profiles with these ids; an unknown id is an error. */
export async function requireProfiles(
  workspaceId: string,
  ids: string[],
): Promise<AnalyticsProfile[]> {
  const profiles = await findAnalyticsProfiles(workspaceId, ids);
  if (profiles.length !== ids.length) {
    throw new AnalyticsRequestError(
      "One or more profiles weren't found in this workspace.",
      "filters",
    );
  }
  return profiles;
}

/**
 * Checks each metric against the catalog of the profiles' networks and
 * the plan. Returns the metric keys each network lists.
 */
function metricsByNetwork(
  networks: Network[],
  metrics: string[],
  scope: MetricScope,
  premium: boolean,
): Map<Network, Set<string>> {
  const out = new Map<Network, Set<string>>();
  const known = new Set<string>();
  for (const network of new Set(networks)) {
    const defs = new Map(
      metricDefinitions(network, scope).map((m) => [m.key, m]),
    );
    const keys = new Set<string>();
    for (const metric of metrics) {
      const def = defs.get(metric);
      if (!def) continue;
      if (isPremium(def) && !premium) {
        throw new AnalyticsRequestError(
          `“${metric}” (${NETWORK_LABELS[network]}) needs a plan with premium analytics.`,
          "metrics",
        );
      }
      keys.add(metric);
      known.add(metric);
    }
    out.set(network, keys);
  }
  const unknown = metrics.filter((m) => !known.has(m));
  if (unknown.length > 0) {
    throw new AnalyticsRequestError(
      `No selected profile's network has the ${scope} metric “${unknown[0]}”.`,
      "metrics",
    );
  }
  return out;
}

function pick(values: MetricValues, keys: Set<string>): MetricValues {
  const out: MetricValues = {};
  for (const key of keys) {
    if (key in values) out[key] = values[key]!;
  }
  return out;
}

export interface ProfileAnalyticsRow {
  dimensions: {
    "reporting_period.by(day)": string;
    customer_profile_id: string;
  };
  metrics: MetricValues;
}

/** Owned Profile Analytics: one row per profile per day. */
export async function queryProfileAnalytics(
  workspaceId: string,
  request: ProfileAnalyticsRequest,
): Promise<{ data: ProfileAnalyticsRow[]; paging: Paging }> {
  const profiles = await requireProfiles(workspaceId, request.profileIds);
  const premium = await hasPremiumAnalytics(workspaceId);
  const allowed = metricsByNetwork(
    profiles.map((p) => p.network),
    request.metrics,
    "profile",
    premium,
  );
  const networkOf = new Map(profiles.map((p) => [p.id, p.network]));
  const days = await findProfileMetricDays(
    workspaceId,
    request.profileIds,
    request.period,
  );
  const { start, end, paging } = pageSlice(
    days.length,
    request.page,
    request.limit,
  );
  return {
    data: days.slice(start, end).map((d) => ({
      dimensions: {
        "reporting_period.by(day)": d.date,
        customer_profile_id: d.profileId,
      },
      metrics: pick(d.metrics, allowed.get(networkOf.get(d.profileId)!)!),
    })),
    paging,
  };
}

/** Sets a dotted field ("from.name") in a nested object. */
function setPath(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
) {
  const parts = path.split(".");
  let node = target;
  for (const part of parts.slice(0, -1)) {
    node[part] ??= {};
    node = node[part] as Record<string, unknown>;
  }
  node[parts.at(-1)!] = value;
}

function fieldValue(post: AnalyticsPost, field: PostField): unknown {
  switch (field) {
    case "guid":
      return post.guid;
    case "customer_profile_id":
      return post.profileId;
    case "network":
      return post.network;
    case "post_type":
      return post.postType;
    case "content_category":
      return post.contentCategory;
    case "created_time":
      return post.createdTime.toISOString();
    case "text":
      return post.text;
    case "title":
      return post.title;
    case "perma_link":
      return post.permaLink;
    case "from.name":
      return post.fromName;
    case "from.screen_name":
      return post.fromScreenName;
    case "hashtags":
      return post.hashtags;
    case "internal.tags.id":
      return null; // set as internal.tags[] below
    case "internal.sent_by.id":
      return post.sentBy?.id ?? null;
    case "internal.sent_by.email":
      return post.sentBy?.email ?? null;
  }
}

function compareValues(
  a: MetricValue | string | undefined,
  b: MetricValue | string | undefined,
) {
  const x = typeof a === "string" ? a : numeric(a as MetricValue | undefined);
  const y = typeof b === "string" ? b : numeric(b as MetricValue | undefined);
  if (x === null || x === undefined)
    return y === null || y === undefined ? 0 : 1;
  if (y === null || y === undefined) return -1;
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Post Analytics: the profiles' published posts with lifetime metrics. */
export async function queryPostAnalytics(
  workspaceId: string,
  request: PostAnalyticsRequest,
): Promise<{ data: Record<string, unknown>[]; paging: Paging }> {
  const profiles = await requireProfiles(workspaceId, request.profileIds);
  const premium = await hasPremiumAnalytics(workspaceId);
  const allowed = metricsByNetwork(
    profiles.map((p) => p.network),
    request.metrics,
    "post",
    premium,
  );
  const posts = await findAnalyticsPosts(workspaceId, {
    profileIds: request.profileIds,
    createdFrom: request.createdTime.from,
    createdTo: request.createdTime.to,
    tagIds: request.tagIds,
    guidsEq: request.guids.eq,
    guidsNeq: request.guids.neq,
    take: MAX_RESULTS,
  });
  const rows = posts.map((post) => ({
    post,
    metrics: pick(post.metrics, allowed.get(post.network) ?? new Set()),
  }));
  rows.sort((a, b) => {
    for (const { field, direction } of request.sort) {
      const value = (row: (typeof rows)[number]) =>
        field === "created_time"
          ? row.post.createdTime.toISOString()
          : field === "guid"
            ? row.post.guid
            : row.metrics[field];
      const c = compareValues(value(a), value(b));
      // Missing values stay last in either direction.
      const missing = value(a) === undefined || value(b) === undefined;
      if (c !== 0) return direction === "desc" && !missing ? -c : c;
    }
    return 0;
  });
  const { start, end, paging } = pageSlice(
    rows.length,
    request.page,
    request.limit,
  );
  return {
    data: rows.slice(start, end).map(({ post, metrics }) => {
      const out: Record<string, unknown> = {};
      for (const field of request.fields) {
        if (field === "internal.tags.id") {
          setPath(
            out,
            "internal.tags",
            post.tags.map((t) => ({ id: t.id })),
          );
        } else {
          setPath(out, field, fieldValue(post, field));
        }
      }
      out.metrics = metrics;
      return out;
    }),
    paging,
  };
}
