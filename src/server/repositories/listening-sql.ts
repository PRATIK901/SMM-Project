import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { FilterField, ListeningDimension } from "@/lib/listening/fields";
import type {
  FilterClause,
  FilterGroup,
  MatchQuery,
} from "@/lib/listening/filters";

/**
 * Turns parsed Listening filters (src/lib/listening/filters.ts) into a
 * parameterised SQL condition on `listening_messages m`. Every value is a
 * bind parameter; field names map to a fixed list of column expressions,
 * so nothing from the request is pasted into the SQL text.
 *
 * The condition always starts with the workspace and topic, so a filter can
 * never reach another workspace's rows.
 */

const col = (name: string) => Prisma.raw(`m."${name}"`);

const MEDIA_TYPES = Prisma.raw(
  `ARRAY(SELECT e->>'media_type' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m."visualMedia") = 'array' THEN m."visualMedia" ELSE '[]'::jsonb END) e)`,
);

type Column =
  | { kind: "scalar"; sql: Prisma.Sql; cast: "text" | "float8" | "bool" }
  | { kind: "time"; sql: Prisma.Sql }
  | { kind: "list"; sql: Prisma.Sql }
  | { kind: "profile" }
  | { kind: "themes" }
  | { kind: "media" };

const text = (name: string): Column => ({
  kind: "scalar",
  sql: col(name),
  cast: "text",
});
const num = (name: string): Column => ({
  kind: "scalar",
  sql: col(name),
  cast: "float8",
});
const enumText = (name: string): Column => ({
  kind: "scalar",
  sql: Prisma.raw(`m."${name}"::text`),
  cast: "text",
});
const list = (name: string): Column => ({ kind: "list", sql: col(name) });

const COLUMNS: Record<FilterField, Column> = {
  created_time: { kind: "time", sql: col("createdTime") },
  network: enumText("network"),
  profile: { kind: "profile" },
  guid: text("guid"),
  content_category: enumText("contentCategory"),
  distribution_type: text("distributionType"),
  "from.guid": text("fromGuid"),
  "from.name": text("fromName"),
  "from.screen_name": text("fromScreenName"),
  "from.followers_count": num("fromFollowersCount"),
  profile_guid: text("profileGuid"),
  text: text("text"),
  title: text("title"),
  hashtags: list("hashtags"),
  visual_media: { kind: "media" },
  "visual_media.media_type": { kind: "list", sql: MEDIA_TYPES },
  sentiment: enumText("sentiment"),
  sentiment_raw: num("sentimentRaw"),
  language: text("language"),
  "location.city": text("locationCity"),
  "location.province": text("locationProvince"),
  "location.country": text("locationCountry"),
  "source.name": text("sourceName"),
  "source.url": text("sourceUrl"),
  parent_message_id: text("parentMessageId"),
  explicit_label: { kind: "scalar", sql: col("explicitLabel"), cast: "bool" },
  explicit_probability: num("explicitProbability"),
  mentions: list("mentions"),
  emoticons: list("emoticons"),
  keywords: list("keywords"),
  related_words: list("relatedWords"),
  "document.theme_ids": { kind: "themes" },
  engagements: num("engagements"),
  likes: num("likes"),
  replies: num("replies"),
  shares_count: num("sharesCount"),
  quote_count: num("quoteCount"),
  reshare_count: num("reshareCount"),
  repost_count: num("repostCount"),
  impressions: num("impressions"),
};

/** Escapes text for a PostgreSQL regular expression (ARE). */
function escapePgRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive pattern, like containsTerm() in JS. */
export function matchPattern(term: string) {
  const body = escapePgRegex(term.trim()).replace(/\s+/g, "\\s+");
  return `(^|[^[:alnum:]_])${body}($|[^[:alnum:]_])`;
}

function matchSql(expr: Prisma.Sql, query: MatchQuery) {
  const groups = query.map(
    (terms) =>
      Prisma.sql`(${Prisma.join(
        terms.map((t) => Prisma.sql`${expr} ~* ${matchPattern(t)}`),
        " AND ",
      )})`,
  );
  return Prisma.sql`(${Prisma.join(groups, " OR ")})`;
}

const OPS = { gt: ">", gte: ">=", lt: "<", lte: "<=" } as const;

function scalarParam(value: number | Date, column: Column) {
  return column.kind === "time"
    ? Prisma.sql`${value}::timestamptz`
    : Prisma.sql`${value}::float8`;
}

function arrayParam(values: (string | number | boolean)[], cast: string) {
  return Prisma.sql`${values}::${Prisma.raw(cast)}[]`;
}

function clauseSql(clause: FilterClause): Prisma.Sql {
  const column = COLUMNS[clause.field];

  if (column.kind === "profile") {
    const id = col("customerProfileId");
    switch (clause.op) {
      case "eq":
        return Prisma.sql`${id} = ANY(${arrayParam(clause.values, "uuid")})`;
      case "neq":
        return Prisma.sql`(${id} IS NULL OR NOT (${id} = ANY(${arrayParam(clause.values, "uuid")})))`;
      case "exists":
        return clause.value
          ? Prisma.sql`${id} IS NOT NULL`
          : Prisma.sql`${id} IS NULL`;
      case "match":
        return matchSql(Prisma.sql`${id}::text`, clause.query);
      default:
        throw new Error(`profile.${clause.op} isn't supported.`);
    }
  }

  if (column.kind === "themes") {
    const exists = (ids?: (string | number | boolean)[]) =>
      Prisma.sql`EXISTS (SELECT 1 FROM listening_message_themes t WHERE t."listeningMessageId" = m.id AND t."workspaceId" = m."workspaceId"${
        ids
          ? Prisma.sql` AND t."themeId" = ANY(${arrayParam(ids, "uuid")})`
          : Prisma.empty
      })`;
    switch (clause.op) {
      case "eq":
        return exists(clause.values);
      case "neq":
        return Prisma.sql`NOT ${exists(clause.values)}`;
      case "exists":
        return clause.value ? exists() : Prisma.sql`NOT ${exists()}`;
      default:
        throw new Error(`document.theme_ids.${clause.op} isn't supported.`);
    }
  }

  if (column.kind === "media") {
    // visual_media.exists(true|false): has at least one media item.
    if (clause.op !== "exists") {
      throw new Error(`visual_media.${clause.op} isn't supported.`);
    }
    const has = Prisma.sql`(jsonb_typeof(m."visualMedia") = 'array' AND jsonb_array_length(m."visualMedia") > 0)`;
    return clause.value ? has : Prisma.sql`NOT ${has}`;
  }

  if (column.kind === "list") {
    const expr = column.sql;
    switch (clause.op) {
      case "eq":
        return Prisma.sql`COALESCE(${expr}, '{}') && ${arrayParam(clause.values, "text")}`;
      case "neq":
        return Prisma.sql`NOT (COALESCE(${expr}, '{}') && ${arrayParam(clause.values, "text")})`;
      case "exists":
        return clause.value
          ? Prisma.sql`cardinality(COALESCE(${expr}, '{}')) > 0`
          : Prisma.sql`cardinality(COALESCE(${expr}, '{}')) = 0`;
      default:
        throw new Error(`${clause.field}.${clause.op} isn't supported.`);
    }
  }

  const expr = column.sql;
  const cast = column.kind === "time" ? "timestamptz" : column.cast;
  switch (clause.op) {
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return Prisma.sql`${expr} ${Prisma.raw(OPS[clause.op])} ${scalarParam(clause.value, column)}`;
    case "in":
      return Prisma.sql`(${expr} >= ${scalarParam(clause.from, column)} AND ${expr} ${Prisma.raw(clause.includeEnd ? "<=" : "<")} ${scalarParam(clause.to, column)})`;
    case "eq":
      return Prisma.sql`${expr} = ANY(${arrayParam(clause.values, cast)})`;
    case "neq":
      return Prisma.sql`(${expr} IS NULL OR NOT (${expr} = ANY(${arrayParam(clause.values, cast)})))`;
    case "exists": {
      const has =
        column.kind === "scalar" && column.cast === "text"
          ? Prisma.sql`(${expr} IS NOT NULL AND ${expr} <> '')`
          : Prisma.sql`${expr} IS NOT NULL`;
      return clause.value ? has : Prisma.sql`NOT ${has}`;
    }
    case "match":
      return matchSql(expr, clause.query);
  }
}

function groupSql(group: FilterGroup) {
  return group.anyOf.length === 1
    ? clauseSql(group.anyOf[0]!)
    : Prisma.sql`(${Prisma.join(group.anyOf.map(clauseSql), " OR ")})`;
}

export interface ListeningScope {
  workspaceId: string;
  topicId: string;
  filters: FilterGroup[];
  /** The doc's scale_metrics_with_reposts: false leaves Bluesky reposts out. */
  scaleMetricsWithReposts: boolean;
}

/** WHERE condition for a topic's messages (always workspace- and topic-scoped). */
export function listeningWhere(scope: ListeningScope): Prisma.Sql {
  const parts = [
    Prisma.sql`m."workspaceId" = ${scope.workspaceId}::uuid`,
    Prisma.sql`m."topicId" = ${scope.topicId}::uuid`,
    ...(scope.scaleMetricsWithReposts
      ? []
      : [Prisma.sql`NOT (m."network" = 'BLUESKY' AND m."isRepost")`]),
    ...scope.filters.map(groupSql),
  ];
  return Prisma.join(parts, " AND ");
}

/** SQL for one dimension's bucket value (as text), and any join it needs. */
export function dimensionSql(
  dimension: ListeningDimension,
  timeZone: string,
): { value: Prisma.Sql; join?: Prisma.Sql } {
  switch (dimension) {
    case "created_time.by(day)":
      return {
        value: Prisma.sql`to_char(date_trunc('day', m."createdTime" AT TIME ZONE ${timeZone}), 'YYYY-MM-DD')`,
      };
    case "created_time.by(month)":
      return {
        value: Prisma.sql`to_char(date_trunc('month', m."createdTime" AT TIME ZONE ${timeZone}), 'YYYY-MM-DD')`,
      };
    case "visual_media.media_type":
      // A message with photos and a video counts once under each type.
      return {
        value: Prisma.raw(`mt.media_type`),
        join: Prisma.raw(
          `LEFT JOIN LATERAL (SELECT DISTINCT e->>'media_type' AS media_type FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m."visualMedia") = 'array' THEN m."visualMedia" ELSE '[]'::jsonb END) e) mt ON true`,
        ),
      };
    case "distribution_type":
      return { value: Prisma.raw(`m."distributionType"`) };
    case "network":
      return { value: Prisma.raw(`m."network"::text`) };
    case "sentiment":
      return { value: Prisma.raw(`lower(m."sentiment"::text)`) };
    case "language":
      return { value: Prisma.raw(`m."language"`) };
    case "explicit_label":
      return { value: Prisma.raw(`m."explicitLabel"::text`) };
    case "location.city":
      return { value: Prisma.raw(`m."locationCity"`) };
    case "location.province":
      return { value: Prisma.raw(`m."locationProvince"`) };
    case "location.country":
      return { value: Prisma.raw(`m."locationCountry"`) };
  }
}

/** Column for sorting messages by a per-message value. */
export const MESSAGE_SORT_COLUMNS: Record<string, string> = {
  created_time: `m."createdTime"`,
  engagements: `m."engagements"`,
  likes: `m."likes"`,
  replies: `m."replies"`,
  shares_count: `m."sharesCount"`,
  quote_count: `m."quoteCount"`,
  reshare_count: `m."reshareCount"`,
  repost_count: `m."repostCount"`,
  impressions: `m."impressions"`,
  "from.followers_count": `m."fromFollowersCount"`,
  // Per message: 1 or 0.
  messages_count: `1`,
  authors_count: `(CASE WHEN m."fromGuid" IS NOT NULL OR m."fromName" IS NOT NULL THEN 1 ELSE 0 END)`,
  positive_sentiments_count: `(m."sentiment" = 'POSITIVE')::int`,
  neutral_sentiments_count: `(m."sentiment" = 'NEUTRAL')::int`,
  negative_sentiments_count: `(m."sentiment" = 'NEGATIVE')::int`,
};
