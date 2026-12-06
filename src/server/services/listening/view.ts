import "server-only";

import {
  LISTENING_DIMENSIONS,
  type ListeningDimension,
  TOPIC_METRIC_KEYS,
  type TopicMetric,
} from "@/lib/listening/fields";
import {
  ListeningRequestError,
  MESSAGE_SORT_FIELDS,
  parseListeningMessagesRequest,
  parseListeningMetricsRequest,
} from "@/lib/listening/request";
import {
  type ListeningViewParams,
  trendDimension,
  viewBuckets,
  viewFilterStrings,
} from "@/lib/listening/view";
import {
  countTopics,
  findTopicLimit,
  listTopics,
  listWorkspaceProfileIds,
} from "@/server/repositories/listening";

import {
  findTopicMessagesPage,
  queryTopicMetrics,
  type TopicMetricRow,
  topTopicKeywords,
} from "./query";

/**
 * What the Listening pages show. Each view builds requests in the doc's
 * shape from the URL's controls and runs them through the same parser and
 * queries as the API.
 */

export async function listeningHome(workspaceId: string) {
  const [topics, limit, count] = await Promise.all([
    listTopics(workspaceId),
    findTopicLimit(workspaceId),
    countTopics(workspaceId),
  ]);
  return { topics, limit, count, atLimit: limit !== null && count >= limit };
}

async function requestBase(
  workspaceId: string,
  view: ListeningViewParams,
  timeZone: string,
) {
  // Only the data-source filter needs the workspace's profile ids.
  const profileIds =
    view.source === "all" ? [] : await listWorkspaceProfileIds(workspaceId);
  return {
    filters: viewFilterStrings(view, profileIds),
    timezone: timeZone,
    scale_metrics_with_reposts: view.reposts,
  };
}

function metricOf(row: TopicMetricRow | undefined, key: TopicMetric) {
  return row?.metrics[key] ?? null;
}

export interface BreakdownBucket {
  bucket: string;
  label: string;
  value: number;
}

function buckets(rows: TopicMetricRow[], key: string): BreakdownBucket[] {
  return rows
    .filter((r) => r.dimensions[key] !== null)
    .map((r) => ({
      bucket: String(r.dimensions[key]),
      label: String(r.dimensions[key]),
      value: r.metrics.messages_count ?? 0,
    }));
}

/** The topic's metrics page: totals, trends, shares and a breakdown. */
export async function topicDashboard(
  workspaceId: string,
  topicId: string,
  view: ListeningViewParams,
  timeZone: string,
  breakdown: ListeningDimension,
) {
  const base = await requestBase(workspaceId, view, timeZone);
  const metrics = (keys: string[], extra: Record<string, unknown> = {}) =>
    parseListeningMetricsRequest({ ...base, metrics: keys, ...extra });

  // Parse everything first so a bad filter shows one error, not a crash.
  const trendBy = trendDimension(view);
  const requests = {
    totals: metrics(TOPIC_METRIC_KEYS),
    trend: metrics(["messages_count"], { dimensions: [trendBy, "sentiment"] }),
    network: metrics(["messages_count"], {
      dimensions: ["network"],
      sort: ["messages_count:desc"],
    }),
    country: metrics(["messages_count"], {
      dimensions: ["location.country"],
      sort: ["messages_count:desc"],
    }),
    city: metrics(["messages_count"], {
      dimensions: ["location.city"],
      sort: ["messages_count:desc"],
    }),
    breakdown: metrics(TOPIC_METRIC_KEYS, {
      dimensions: [breakdown],
      ...(breakdown.startsWith("created_time.")
        ? {}
        : { sort: ["messages_count:desc"] }),
    }),
  };

  const [totals, trend, network, country, city, table, keywords] =
    await Promise.all([
      queryTopicMetrics(workspaceId, topicId, requests.totals),
      queryTopicMetrics(workspaceId, topicId, requests.trend),
      queryTopicMetrics(workspaceId, topicId, requests.network),
      queryTopicMetrics(workspaceId, topicId, requests.country),
      queryTopicMetrics(workspaceId, topicId, requests.city),
      queryTopicMetrics(workspaceId, topicId, requests.breakdown),
      topTopicKeywords(workspaceId, topicId, requests.totals),
    ]);

  // Trend rows: one per bucket, with volume and each sentiment.
  const byBucket = new Map<string, Record<string, string | number>>();
  const keyOf = (iso: string) =>
    trendBy === "created_time.by(day)" ? iso.slice(0, 10) : iso.slice(0, 7);
  for (const b of viewBuckets(view, trendBy)) {
    byBucket.set(b, {
      date: b,
      messages_count: 0,
      positive: 0,
      neutral: 0,
      negative: 0,
      unclassified: 0,
    });
  }
  for (const row of trend.data) {
    const when = row.dimensions.created_time;
    if (typeof when !== "string") continue;
    const entry = byBucket.get(keyOf(when));
    if (!entry) continue;
    const count = row.metrics.messages_count ?? 0;
    entry.messages_count = Number(entry.messages_count) + count;
    const sentiment = String(row.dimensions.sentiment ?? "unclassified");
    entry[sentiment] = Number(entry[sentiment] ?? 0) + count;
  }

  const total = metricOf(totals.data[0], "messages_count") ?? 0;
  return {
    filters: base.filters,
    totals: totals.data[0]?.metrics ?? {},
    total,
    trendBy,
    trend: [...byBucket.values()],
    network: buckets(network.data, "network"),
    countries: buckets(country.data, "location.country").slice(0, 10),
    cities: buckets(city.data, "location.city").slice(0, 10),
    keywords: keywords.map((k) => ({
      bucket: k.keyword,
      label: k.keyword,
      value: k.count,
    })),
    breakdown: table.data,
  };
}

export const BREAKDOWN_DEFAULT: ListeningDimension = "network";

export function readBreakdown(value: string | undefined): ListeningDimension {
  return (LISTENING_DIMENSIONS as readonly string[]).includes(value ?? "")
    ? (value as ListeningDimension)
    : BREAKDOWN_DEFAULT;
}

/** Sort choices on the messages page. */
export const MESSAGE_SORTS = [
  { value: "created_time:desc", label: "Newest first" },
  { value: "created_time:asc", label: "Oldest first" },
  { value: "engagements:desc", label: "Most engagement" },
  { value: "likes:desc", label: "Most likes" },
  { value: "replies:desc", label: "Most replies" },
  { value: "impressions:desc", label: "Most potential impressions" },
  { value: "from.followers_count:desc", label: "Largest authors" },
] as const;

/** The topic's messages page. */
export async function topicMessages(
  workspaceId: string,
  topicId: string,
  view: ListeningViewParams,
  timeZone: string,
  options: { sort?: string; page?: string; limit?: string },
) {
  const base = await requestBase(workspaceId, view, timeZone);
  const sort =
    options.sort &&
    MESSAGE_SORT_FIELDS.includes(options.sort.split(":")[0] ?? "")
      ? options.sort
      : "created_time:desc";
  const request = parseListeningMessagesRequest({
    ...base,
    fields: ["guid"],
    sort: [sort],
    page: options.page ? Number(options.page) : 1,
    limit: options.limit ? Number(options.limit) : undefined,
  });
  const page = await findTopicMessagesPage(workspaceId, topicId, request);
  return { ...page, filters: base.filters, sort, limit: request.limit };
}

export { ListeningRequestError };
