import "server-only";

import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

import {
  dimensionKey,
  type ListeningDimension,
  type ListeningMessageField,
  type TopicMetric,
} from "@/lib/listening/fields";
import {
  listeningPage,
  type ListeningMessagesRequest,
  type ListeningMetricsRequest,
} from "@/lib/listening/request";
import {
  aggregateListeningMetrics,
  findListeningMessages,
  type MetricRowSql,
  queryListeningMessageIds,
  type StoredListeningMessage,
  topicExists,
  topListeningKeywords,
} from "@/server/repositories/listening";
import type { ListeningScope } from "@/server/repositories/listening-sql";

/**
 * The Topic Messages and Topic Metrics queries, answering in the doc's
 * response shapes ({ data, paging } for messages; { data } rows of
 * { dimensions, metrics } for metrics). Used by the Listening pages and the
 * API, with requests parsed by src/lib/listening/request.ts.
 */

export class TopicNotFoundError extends Error {
  constructor() {
    super("Topic not found.");
    this.name = "TopicNotFoundError";
  }
}

async function requireTopic(workspaceId: string, topicId: string) {
  if (!(await topicExists(workspaceId, topicId))) {
    throw new TopicNotFoundError();
  }
}

function scopeOf(
  workspaceId: string,
  topicId: string,
  request: {
    filters: ListeningScope["filters"];
    scaleMetricsWithReposts: boolean;
  },
): ListeningScope {
  return {
    workspaceId,
    topicId,
    filters: request.filters,
    scaleMetricsWithReposts: request.scaleMetricsWithReposts,
  };
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** Per-message values of the Topic Metrics. */
export function messageMetric(
  m: StoredListeningMessage,
  metric: TopicMetric,
): number | null {
  switch (metric) {
    case "engagements":
      return m.engagements;
    case "likes":
      return m.likes;
    case "replies":
      return m.replies;
    case "shares_count":
      return m.sharesCount;
    case "quote_count":
      return m.quoteCount;
    case "reshare_count":
      return m.reshareCount;
    case "repost_count":
      return m.repostCount;
    case "impressions":
      return m.impressions;
    case "from.followers_count":
      return m.fromFollowersCount;
    case "authors_count":
      return m.fromGuid || m.fromName ? 1 : 0;
    case "positive_sentiments_count":
      return m.sentiment === "POSITIVE" ? 1 : 0;
    case "neutral_sentiments_count":
      return m.sentiment === "NEUTRAL" ? 1 : 0;
    case "negative_sentiments_count":
      return m.sentiment === "NEGATIVE" ? 1 : 0;
    case "messages_count":
      return 1;
  }
}

/** A stored message's value for one of the doc's message fields. */
export function messageField(
  m: StoredListeningMessage,
  field: ListeningMessageField,
): unknown {
  switch (field) {
    case "content_category":
      return m.contentCategory;
    case "created_time":
      return m.createdTime.toISOString();
    case "from.guid":
      return m.fromGuid;
    case "from.name":
      return m.fromName;
    case "from.profile_picture":
      return m.fromProfilePicture;
    case "from.screen_name":
      return m.fromScreenName;
    case "from.profile_url":
      return m.fromProfileUrl;
    case "from.followers_count":
      return m.fromFollowersCount;
    case "guid":
      return m.guid;
    case "network":
      return m.network;
    case "perma_link":
      return m.permaLink;
    case "profile_guid":
      return m.profileGuid;
    case "text":
      return m.text;
    case "title":
      return m.title;
    case "hashtags":
      return m.hashtags;
    case "visual_media":
      return Array.isArray(m.visualMedia) ? m.visualMedia : [];
    case "sentiment":
      return m.sentiment?.toLowerCase() ?? null;
    case "sentiment_raw":
      return m.sentimentRaw;
    case "language":
      return m.language;
    case "location.city":
      return m.locationCity;
    case "location.province":
      return m.locationProvince;
    case "location.country":
      return m.locationCountry;
    case "source.name":
      return m.sourceName;
    case "source.url":
      return m.sourceUrl;
    case "parent_message_id":
      return m.parentMessageId;
    case "explicit_label":
      return m.explicitLabel;
    case "explicit_probability":
      return m.explicitProbability;
    case "mentions":
      return m.mentions;
    case "emoticons":
      return m.emoticons;
    case "keywords":
      return m.keywords;
    case "related_words":
      return m.relatedWords;
    case "document.theme_ids":
      return m.themes.map((t) => t.themeId);
  }
}

/** As in the doc's response example, these sit in `listening_metadata`. */
const METADATA_FIELDS = new Set<ListeningMessageField>([
  "sentiment",
  "explicit_label",
  "language",
]);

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
  node[parts[parts.length - 1]!] = value;
}

/** One message in the doc's response shape. */
export function docMessage(
  m: StoredListeningMessage,
  fields: readonly ListeningMessageField[],
  metrics: readonly TopicMetric[],
) {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (METADATA_FIELDS.has(field)) {
      setPath(out, `listening_metadata.${field}`, messageField(m, field));
    } else {
      setPath(out, field, messageField(m, field));
    }
  }
  if (metrics.length > 0) {
    out.metrics = Object.fromEntries(
      metrics.map((k) => [k, messageMetric(m, k)]),
    );
  }
  return out;
}

/** One page of a topic's messages, as stored rows (for the pages). */
export async function findTopicMessagesPage(
  workspaceId: string,
  topicId: string,
  request: ListeningMessagesRequest,
) {
  const offset = (request.page - 1) * request.limit;
  const [, { total, ids }] = await Promise.all([
    requireTopic(workspaceId, topicId),
    queryListeningMessageIds(scopeOf(workspaceId, topicId, request), {
      sort: request.sort,
      offset,
      limit: request.limit,
    }),
  ]);
  const { paging } = listeningPage(total, request.page, request.limit);
  const rows = await findListeningMessages(workspaceId, ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    messages: ids.map((id) => byId.get(id)).filter((m) => m !== undefined),
    paging,
    total,
  };
}

/** The Topic Messages endpoint's response. */
export async function queryTopicMessages(
  workspaceId: string,
  topicId: string,
  request: ListeningMessagesRequest,
) {
  const page = await findTopicMessagesPage(workspaceId, topicId, request);
  return {
    data: page.messages.map((m) =>
      docMessage(m, request.fields, request.metrics),
    ),
    paging: page.paging,
  };
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

export interface TopicMetricRow {
  dimensions: Record<string, string | boolean | null>;
  metrics: Partial<Record<TopicMetric, number | null>>;
}

function metricValue(row: MetricRowSql, metric: TopicMetric): number | null {
  const value =
    metric === "from.followers_count"
      ? row.followers
      : (row[metric as keyof MetricRowSql] as number | null);
  return value === null || value === undefined ? null : Number(value);
}

/** A day or month bucket as the start instant in the zone, with offset. */
function timeBucket(value: string, timeZone: string) {
  const start = fromZonedTime(`${value}T00:00:00`, timeZone);
  return formatInTimeZone(start, timeZone, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function dimensionValue(
  dimension: ListeningDimension,
  value: string | null,
  timeZone: string,
): string | boolean | null {
  if (value === null) return null;
  if (dimension.startsWith("created_time.")) return timeBucket(value, timeZone);
  if (dimension === "explicit_label") return value === "true";
  return value;
}

function compare(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

/** The Topic Metrics endpoint's response. */
export async function queryTopicMetrics(
  workspaceId: string,
  topicId: string,
  request: ListeningMetricsRequest,
): Promise<{ data: TopicMetricRow[] }> {
  await requireTopic(workspaceId, topicId);
  const rows = await aggregateListeningMetrics(
    scopeOf(workspaceId, topicId, request),
    request.dimensions,
    request.timeZone,
  );
  const data: TopicMetricRow[] = rows.map((row) => ({
    dimensions: Object.fromEntries(
      request.dimensions.map((d, i) => [
        dimensionKey(d),
        dimensionValue(d, row.dims[i] ?? null, request.timeZone),
      ]),
    ),
    metrics: Object.fromEntries(
      request.metrics.map((k) => [k, metricValue(row, k)]),
    ),
  }));
  // No dimensions and no messages: one row of empty totals.
  if (data.length === 0 && request.dimensions.length === 0) {
    data.push({
      dimensions: {},
      metrics: Object.fromEntries(
        request.metrics.map((k) => [
          k,
          ["messages_count", "authors_count"].includes(k) ||
          k.endsWith("_sentiments_count")
            ? 0
            : null,
        ]),
      ),
    });
  }
  const sort =
    request.sort.length > 0
      ? request.sort
      : request.dimensions.map((d) => ({
          field: dimensionKey(d),
          direction: "asc" as const,
        }));
  data.sort((a, b) => {
    for (const s of sort) {
      const key = s.field;
      const av =
        key in a.dimensions ? a.dimensions[key] : a.metrics[key as TopicMetric];
      const bv =
        key in b.dimensions ? b.dimensions[key] : b.metrics[key as TopicMetric];
      const c = compare(av, bv);
      if (c !== 0) {
        // Missing values stay last in both directions.
        if (av === null || av === undefined || bv === null || bv === undefined)
          return c;
        return s.direction === "asc" ? c : -c;
      }
    }
    return 0;
  });
  return { data: request.limit ? data.slice(0, request.limit) : data };
}

/** Most frequent keywords for the Top keywords chart (not a doc dimension). */
export async function topTopicKeywords(
  workspaceId: string,
  topicId: string,
  request: Pick<ListeningMetricsRequest, "filters" | "scaleMetricsWithReposts">,
  take = 15,
) {
  await requireTopic(workspaceId, topicId);
  return topListeningKeywords(scopeOf(workspaceId, topicId, request), take);
}
