/**
 * Listening vocabulary from the reference doc, safe for client and server:
 * networks, the "Listening Message Fields" table (with the networks each
 * field is listed for), the "Topic Metrics" table, the dimensions of
 * "Dimensions - Listening Endpoints", and which fields filters can use.
 */
import type {
  ContentCategory,
  ListeningNetwork,
  Sentiment,
} from "@/generated/prisma/enums";

/**
 * Networks a listening topic can hold. The doc's filter examples list
 * INSTAGRAM, YOUTUBE, LINKEDIN, TUMBLR, WWW, TIKTOK, BLUESKY and FACEBOOK;
 * "X data is not available for Listening endpoints".
 */
export const LISTENING_NETWORKS = [
  "FACEBOOK",
  "INSTAGRAM",
  "LINKEDIN",
  "YOUTUBE",
  "TIKTOK",
  "BLUESKY",
  "TUMBLR",
  "WWW",
] as const satisfies readonly ListeningNetwork[];

export const LISTENING_NETWORK_LABELS: Record<ListeningNetwork, string> = {
  FACEBOOK: "Facebook",
  INSTAGRAM: "Instagram",
  LINKEDIN: "LinkedIn",
  YOUTUBE: "YouTube",
  TIKTOK: "TikTok",
  BLUESKY: "Bluesky",
  TUMBLR: "Tumblr",
  WWW: "Web",
};

/** Names the doc's field table uses for each network ("Web" is WWW). */
const DOC_NETWORK_NAMES: Record<string, ListeningNetwork> = {
  Facebook: "FACEBOOK",
  Instagram: "INSTAGRAM",
  LinkedIn: "LINKEDIN",
  YouTube: "YOUTUBE",
  TikTok: "TIKTOK",
  Bluesky: "BLUESKY",
  Tumblr: "TUMBLR",
  Web: "WWW",
};

export function listeningNetworkFromDocName(name: string) {
  return DOC_NETWORK_NAMES[name.trim()];
}

/** Doc: sentiment "positive, neutral, negative, unclassified". */
export const SENTIMENTS = [
  "POSITIVE",
  "NEUTRAL",
  "NEGATIVE",
  "UNCLASSIFIED",
] as const satisfies readonly Sentiment[];

/** Doc: content_category "album, video, photo, link, poll or text". */
export const LISTENING_CONTENT_CATEGORIES = [
  "ALBUM",
  "VIDEO",
  "PHOTO",
  "LINK",
  "POLL",
  "TEXT",
] as const satisfies readonly ContentCategory[];

/** Doc: topic_type examples. The doc gives no closed list. */
export const TOPIC_TYPE_EXAMPLES = ["BRAND_HEALTH", "INDUSTRY_INSIGHTS"];

const F = "Facebook";
const I = "Instagram";
const L = "LinkedIn";
const Y = "YouTube";
const T = "TikTok";
const B = "Bluesky";
const W = "Web";
const U = "Tumblr";

/**
 * The doc's "Listening Message Fields" table: each key with the networks
 * it is listed for (doc names). `tests/unit/listening.test.ts` checks this
 * against the doc.
 */
export const LISTENING_MESSAGE_FIELDS = {
  content_category: [F, I, L, Y, T, B],
  created_time: [F, I, L, Y, T, B],
  "from.guid": [F, I, L, Y, B],
  "from.name": [F, I, L, Y, T, B],
  "from.profile_picture": [F, I, L, Y, B],
  "from.screen_name": [I, B],
  "from.profile_url": [F, I, L, Y, W, U, B],
  "from.followers_count": [F, I, L, Y, W, U],
  guid: [F, I, L, Y, B],
  network: [F, I, L, Y, T, B],
  perma_link: [F, I, L, Y, T, B],
  profile_guid: [F, I, L, Y, B],
  text: [F, I, L, Y, T, B],
  title: [F, L, Y],
  hashtags: [F, I, B],
  visual_media: [F, I, L, Y, B],
  sentiment: [F, I, L, Y, W, U, T, B],
  sentiment_raw: [F, I, L, Y, W, U, T, B],
  language: [F, I, L, Y, W, U, T, B],
  "location.city": [F, I, L, Y, W, U],
  "location.province": [F, I, L, Y, W, U],
  "location.country": [F, I, L, Y, W, U],
  "source.name": [F, I, L, Y, W, U],
  "source.url": [F, I, L, Y, W, U],
  parent_message_id: [F, I, L, Y, W, U, B],
  explicit_label: [F, I, L, Y, W, U, B],
  explicit_probability: [F, I, L, Y, W, U, B],
  mentions: [F, I, L, Y, W, U, B],
  emoticons: [F, I, L, Y, W, U, B],
  keywords: [F, I, L, Y, W, U, B],
  related_words: [F, I, L, Y, W, U, B],
  "document.theme_ids": [F, I, L, Y, W, U, B],
} as const satisfies Record<string, readonly string[]>;

export type ListeningMessageField = keyof typeof LISTENING_MESSAGE_FIELDS;

export const LISTENING_MESSAGE_FIELD_KEYS = Object.keys(
  LISTENING_MESSAGE_FIELDS,
) as ListeningMessageField[];

/** Whether the doc lists `field` for `network`. */
export function fieldAvailableOn(
  field: ListeningMessageField,
  network: ListeningNetwork,
): boolean {
  return (LISTENING_MESSAGE_FIELDS[field] as readonly string[]).some(
    (name) => DOC_NETWORK_NAMES[name] === network,
  );
}

/** The doc's "Topic Metrics" table, in its order. */
export const TOPIC_METRICS = [
  { key: "engagements", label: "Total Engagement" },
  { key: "likes", label: "Total Likes" },
  { key: "replies", label: "Total Replies" },
  { key: "shares_count", label: "Total Shares" },
  { key: "quote_count", label: "Total Quotes" },
  { key: "reshare_count", label: "Total Reshares" },
  { key: "repost_count", label: "Total Reposts" },
  { key: "from.followers_count", label: "Author Follower Count" },
  { key: "authors_count", label: "Authors count" },
  { key: "positive_sentiments_count", label: "Count of Positive Messages" },
  { key: "neutral_sentiments_count", label: "Count of Neutral Messages" },
  { key: "negative_sentiments_count", label: "Count of Negative Messages" },
  { key: "impressions", label: "Total Potential Impressions" },
  { key: "messages_count", label: "Volume or Topic Messages" },
] as const;

export type TopicMetric = (typeof TOPIC_METRICS)[number]["key"];

export const TOPIC_METRIC_KEYS = TOPIC_METRICS.map(
  (m) => m.key,
) as TopicMetric[];

export const TOPIC_METRIC_LABELS = Object.fromEntries(
  TOPIC_METRICS.map((m) => [m.key, m.label]),
) as Record<TopicMetric, string>;

/**
 * Other names the doc uses for the same metrics: the "Scaling Metrics with
 * Reposts" example asks for `message_count`; the operator table's example
 * filters on `engagement_total`.
 */
export const TOPIC_METRIC_ALIASES: Record<string, TopicMetric> = {
  message_count: "messages_count",
  engagement_total: "engagements",
};

/** The doc's dimensions, in its order. */
export const LISTENING_DIMENSIONS = [
  "created_time.by(day)",
  "created_time.by(month)",
  "visual_media.media_type",
  "distribution_type",
  "network",
  "sentiment",
  "language",
  "explicit_label",
  "location.city",
  "location.province",
  "location.country",
] as const;

export type ListeningDimension = (typeof LISTENING_DIMENSIONS)[number];

export const LISTENING_DIMENSION_LABELS: Record<ListeningDimension, string> = {
  "created_time.by(day)": "Day",
  "created_time.by(month)": "Month",
  "visual_media.media_type": "Media type",
  distribution_type: "Distribution type",
  network: "Network",
  sentiment: "Sentiment",
  language: "Language",
  explicit_label: "Explicit label",
  "location.city": "City",
  "location.province": "Province",
  "location.country": "Country",
};

/** The key a dimension has in a response row's `dimensions` object. */
export function dimensionKey(dimension: ListeningDimension): string {
  return dimension.startsWith("created_time.") ? "created_time" : dimension;
}

/**
 * Kinds of value a filter field holds; they decide which operators apply.
 * - number / date: gt, gte, lt, lte, in, eq, neq, exists
 * - string: eq, neq, exists, match
 * - text: match, exists (long text, searched by words)
 * - list: eq (contains any), neq (contains none), exists (non-empty)
 * - enum / boolean: eq, neq, exists
 */
export type FilterFieldKind =
  "number" | "date" | "string" | "text" | "list" | "enum" | "boolean";

/**
 * Fields filters can use: the message fields, the per-message Topic Metrics
 * and `profile` (the doc's "Filtering by Data Source": profile.eq / neq with
 * connected profile ids — this app's profile UUIDs).
 */
export const FILTER_FIELDS = {
  created_time: "date",
  network: "enum",
  profile: "string",
  guid: "string",
  content_category: "enum",
  distribution_type: "string",
  "from.guid": "string",
  "from.name": "string",
  "from.screen_name": "string",
  "from.followers_count": "number",
  profile_guid: "string",
  text: "text",
  title: "text",
  hashtags: "list",
  visual_media: "list",
  "visual_media.media_type": "list",
  sentiment: "enum",
  sentiment_raw: "number",
  language: "string",
  "location.city": "string",
  "location.province": "string",
  "location.country": "string",
  "source.name": "string",
  "source.url": "string",
  parent_message_id: "string",
  explicit_label: "boolean",
  explicit_probability: "number",
  mentions: "list",
  emoticons: "list",
  keywords: "list",
  related_words: "list",
  "document.theme_ids": "list",
  engagements: "number",
  likes: "number",
  replies: "number",
  shares_count: "number",
  quote_count: "number",
  reshare_count: "number",
  repost_count: "number",
  impressions: "number",
} as const satisfies Record<string, FilterFieldKind>;

export type FilterField = keyof typeof FILTER_FIELDS;

/** Doc: "Requesting Public Data Only" / "Connected Profile Data Only". */
export const DATA_SOURCES = ["all", "public", "connected"] as const;
export type DataSource = (typeof DATA_SOURCES)[number];

export const DATA_SOURCE_LABELS: Record<DataSource, string> = {
  all: "Public and connected profiles",
  public: "Public data only",
  connected: "Connected profiles only",
};

/** Doc: "Listening Messages Request Limits": max 100, default 50. */
export const LISTENING_PAGE_SIZE = 50;
export const LISTENING_MAX_PAGE_SIZE = 100;

/** The doc's message `sentiment` values are lower case. */
export function sentimentValue(s: Sentiment): string {
  return s.toLowerCase();
}
