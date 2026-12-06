import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type {
  ListeningKeywordMode,
  ListeningNetwork,
} from "@/generated/prisma/enums";
import type { ListeningDimension } from "@/lib/listening/fields";
import type { ListeningSourceMessage } from "@/providers/listening";

import { type Db, resolveDb } from "./db";
import {
  dimensionSql,
  type ListeningScope,
  listeningWhere,
  MESSAGE_SORT_COLUMNS,
} from "./listening-sql";

/**
 * Listening topics, theme groups and themes, and the messages collected for
 * them. Every function takes the workspace id and filters by it; updates
 * and deletes are scoped to it, so an id from another workspace matches
 * nothing. The one cross-workspace query (listTopicsForJobs) is marked
 * SYSTEM and used only by the background-jobs tick.
 */

export interface TopicThemeInput {
  id?: string;
  name: string;
  keywords: string[];
}

export interface TopicThemeGroupInput {
  id?: string;
  name: string;
  themes: TopicThemeInput[];
}

export interface TopicDefinition {
  name: string;
  topicType: string;
  description: string;
  groupId: string;
  keywords: string[];
  keywordMode: ListeningKeywordMode;
  excludeTerms: string[];
  networks: ListeningNetwork[];
  themeGroups: TopicThemeGroupInput[];
}

const topicSelect = {
  id: true,
  name: true,
  topicType: true,
  description: true,
  groupId: true,
  keywords: true,
  keywordMode: true,
  excludeTerms: true,
  networks: true,
  availabilityTime: true,
  lastCollectedAt: true,
  createdAt: true,
  updatedAt: true,
  group: { select: { id: true, name: true } },
  themeGroups: {
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      themes: {
        orderBy: { name: "asc" },
        select: { id: true, name: true, keywords: true },
      },
    },
  },
} satisfies Prisma.TopicSelect;

export type TopicDetail = Prisma.TopicGetPayload<{
  select: typeof topicSelect;
}>;

/** The plan's topic limit, locking the workspace row (serialises creates). */
export async function lockTopicLimit(
  workspaceId: string,
  db: Db,
): Promise<number | null> {
  const rows = await db.$queryRaw<{ maxTopics: number | null }[]>`
    SELECT p."maxTopics"
    FROM workspaces w
    JOIN plans p ON p.id = w."planId"
    WHERE w.id = ${workspaceId}::uuid
    FOR UPDATE OF w`;
  if (rows.length === 0) throw new Error("Workspace not found.");
  return rows[0]!.maxTopics;
}

export async function findTopicLimit(workspaceId: string, db?: Db) {
  const workspace = await resolveDb(db).workspace.findUnique({
    where: { id: workspaceId },
    select: { plan: { select: { maxTopics: true } } },
  });
  return workspace?.plan.maxTopics ?? null;
}

export async function countTopics(workspaceId: string, db?: Db) {
  return resolveDb(db).topic.count({ where: { workspaceId } });
}

export async function listTopics(workspaceId: string, db?: Db) {
  return resolveDb(db).topic.findMany({
    where: { workspaceId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      topicType: true,
      description: true,
      keywords: true,
      keywordMode: true,
      networks: true,
      lastCollectedAt: true,
      group: { select: { id: true, name: true } },
      _count: { select: { messages: true, themeGroups: true } },
    },
  });
}

export async function findTopic(
  workspaceId: string,
  topicId: string,
  db?: Db,
): Promise<TopicDetail | null> {
  return resolveDb(db).topic.findFirst({
    where: { workspaceId, id: topicId },
    select: topicSelect,
  });
}

/** Every topic with its theme groups and themes (the Customer Topics shape). */
export async function listTopicsWithThemes(workspaceId: string, db?: Db) {
  return resolveDb(db).topic.findMany({
    where: { workspaceId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: topicSelect,
  });
}

/** Whether the topic is in the workspace (one light query). */
export async function topicExists(
  workspaceId: string,
  topicId: string,
  db?: Db,
) {
  return (
    (await resolveDb(db).topic.count({ where: { workspaceId, id: topicId } })) >
    0
  );
}

/** The group belongs to the workspace. */
export async function groupExists(
  workspaceId: string,
  groupId: string,
  db?: Db,
) {
  return (
    (await resolveDb(db).group.count({
      where: { workspaceId, id: groupId },
    })) > 0
  );
}

export async function createTopic(
  workspaceId: string,
  input: TopicDefinition & { availabilityTime: Date | null },
  db?: Db,
) {
  return resolveDb(db).topic.create({
    data: {
      workspaceId,
      groupId: input.groupId,
      name: input.name,
      topicType: input.topicType,
      description: input.description || null,
      keywords: input.keywords,
      keywordMode: input.keywordMode,
      excludeTerms: input.excludeTerms,
      networks: input.networks,
      availabilityTime: input.availabilityTime,
      themeGroups: {
        // workspaceId comes from the parent through the composite relation.
        create: input.themeGroups.map((g) => ({
          name: g.name,
          themes: {
            create: g.themes.map((t) => ({
              name: t.name,
              keywords: t.keywords,
            })),
          },
        })),
      },
    },
    select: { id: true },
  });
}

/**
 * Updates a topic and its theme groups and themes: ones with a known id are
 * kept (so messages keep them), ones left out are deleted, new ones made.
 * Returns false if the topic isn't in the workspace.
 */
export async function updateTopic(
  workspaceId: string,
  topicId: string,
  input: TopicDefinition,
  db: Db,
): Promise<boolean> {
  const updated = await db.topic.updateMany({
    where: { workspaceId, id: topicId },
    data: {
      groupId: input.groupId,
      name: input.name,
      topicType: input.topicType,
      description: input.description || null,
      keywords: input.keywords,
      keywordMode: input.keywordMode,
      excludeTerms: input.excludeTerms,
      networks: input.networks,
    },
  });
  if (updated.count === 0) return false;

  const existing = await db.themeGroup.findMany({
    where: { workspaceId, topicId },
    select: { id: true, themes: { select: { id: true } } },
  });
  const groupIds = new Set(existing.map((g) => g.id));
  const themeIds = new Set(existing.flatMap((g) => g.themes.map((t) => t.id)));
  const keptGroups = new Set(
    input.themeGroups.map((g) => g.id).filter((id) => id && groupIds.has(id)),
  );
  const keptThemes = new Set(
    input.themeGroups
      .flatMap((g) => g.themes.map((t) => t.id))
      .filter((id) => id && themeIds.has(id)),
  );
  await db.themeGroup.deleteMany({
    where: { workspaceId, topicId, id: { notIn: [...keptGroups] as string[] } },
  });
  await db.theme.deleteMany({
    where: {
      workspaceId,
      themeGroup: { topicId },
      id: { notIn: [...keptThemes] as string[] },
    },
  });
  for (const group of input.themeGroups) {
    let groupId = group.id && keptGroups.has(group.id) ? group.id : null;
    if (groupId) {
      await db.themeGroup.updateMany({
        where: { workspaceId, topicId, id: groupId },
        data: { name: group.name },
      });
    } else {
      groupId = (
        await db.themeGroup.create({
          data: { workspaceId, topicId, name: group.name },
          select: { id: true },
        })
      ).id;
    }
    for (const theme of group.themes) {
      if (theme.id && keptThemes.has(theme.id)) {
        await db.theme.updateMany({
          where: { workspaceId, id: theme.id, themeGroup: { topicId } },
          data: {
            name: theme.name,
            keywords: theme.keywords,
            themeGroupId: groupId,
          },
        });
      } else {
        await db.theme.create({
          data: {
            workspaceId,
            themeGroupId: groupId,
            name: theme.name,
            keywords: theme.keywords,
          },
        });
      }
    }
  }
  return true;
}

export async function deleteTopic(
  workspaceId: string,
  topicId: string,
  db?: Db,
) {
  const deleted = await resolveDb(db).topic.deleteMany({
    where: { workspaceId, id: topicId },
  });
  return deleted.count > 0;
}

/** What the collector needs: the query, the themes, the window state. */
export async function findTopicForCollection(
  workspaceId: string,
  topicId: string,
  db?: Db,
) {
  return resolveDb(db).topic.findFirst({
    where: { workspaceId, id: topicId },
    select: {
      id: true,
      keywords: true,
      keywordMode: true,
      excludeTerms: true,
      networks: true,
      availabilityTime: true,
      lastCollectedAt: true,
      createdAt: true,
      themeGroups: {
        select: { themes: { select: { id: true, keywords: true } } },
      },
    },
  });
}

export async function setTopicCollected(
  workspaceId: string,
  topicId: string,
  data: { lastCollectedAt: Date | null; availabilityTime?: Date | null },
  db?: Db,
) {
  await resolveDb(db).topic.updateMany({
    where: { workspaceId, id: topicId },
    data,
  });
}

export async function deleteTopicMessages(
  workspaceId: string,
  topicId: string,
  db?: Db,
) {
  const deleted = await resolveDb(db).listeningMessage.deleteMany({
    where: { workspaceId, topicId },
  });
  return deleted.count;
}

/**
 * Stores collected messages (a guid already stored for the topic is
 * skipped) with their theme ids. Returns how many were new.
 */
export async function storeListeningMessages(
  workspaceId: string,
  topicId: string,
  messages: { message: ListeningSourceMessage; themeIds: string[] }[],
  db?: Db,
) {
  const client = resolveDb(db);
  let stored = 0;
  for (let i = 0; i < messages.length; i += 500) {
    const chunk = messages.slice(i, i + 500);
    const existing = new Set(
      (
        await client.listeningMessage.findMany({
          where: {
            workspaceId,
            topicId,
            guid: { in: chunk.map((c) => c.message.guid) },
          },
          select: { guid: true },
        })
      ).map((m) => m.guid),
    );
    const fresh = chunk
      .filter((c) => !existing.has(c.message.guid))
      .map((c) => ({ ...c, id: crypto.randomUUID() }));
    if (fresh.length === 0) continue;
    const result = await client.listeningMessage.createMany({
      data: fresh.map(({ id, message: m }) => ({
        id,
        workspaceId,
        topicId,
        customerProfileId: m.customerProfileId,
        guid: m.guid,
        network: m.network,
        distributionType: m.distributionType,
        isRepost: m.isRepost,
        contentCategory: m.contentCategory,
        createdTime: m.createdTime,
        text: m.text,
        title: m.title,
        permaLink: m.permaLink,
        profileGuid: m.profileGuid,
        fromGuid: m.fromGuid,
        fromName: m.fromName,
        fromScreenName: m.fromScreenName,
        fromProfilePicture: m.fromProfilePicture,
        fromProfileUrl: m.fromProfileUrl,
        fromFollowersCount: m.fromFollowersCount,
        hashtags: m.hashtags,
        visualMedia:
          m.visualMedia.length > 0
            ? m.visualMedia.map((v) => ({
                media_url: v.mediaUrl,
                media_type: v.mediaType,
              }))
            : Prisma.DbNull,
        sentiment: m.sentiment,
        sentimentRaw: m.sentimentRaw,
        language: m.language,
        locationCity: m.locationCity,
        locationProvince: m.locationProvince,
        locationCountry: m.locationCountry,
        sourceName: m.sourceName,
        sourceUrl: m.sourceUrl,
        parentMessageId: m.parentMessageId,
        explicitLabel: m.explicitLabel,
        explicitProbability: m.explicitProbability,
        mentions: m.mentions,
        emoticons: m.emoticons,
        keywords: m.keywords,
        relatedWords: m.relatedWords,
        engagements: m.engagements,
        likes: m.likes,
        replies: m.replies,
        sharesCount: m.sharesCount,
        quoteCount: m.quoteCount,
        reshareCount: m.reshareCount,
        repostCount: m.repostCount,
        impressions: m.impressions,
      })),
      skipDuplicates: true,
    });
    stored += result.count;
    const links = fresh.flatMap(({ id, themeIds }) =>
      themeIds.map((themeId) => ({
        workspaceId,
        listeningMessageId: id,
        themeId,
      })),
    );
    if (links.length > 0) {
      await client.listeningMessageTheme.createMany({
        data: links,
        skipDuplicates: true,
      });
    }
  }
  return stored;
}

/** A page of a topic's messages (id order) for re-theming. */
export async function listMessagesForTheming(
  workspaceId: string,
  topicId: string,
  options: { afterId?: string; take: number },
  db?: Db,
) {
  return resolveDb(db).listeningMessage.findMany({
    where: {
      workspaceId,
      topicId,
      ...(options.afterId ? { id: { gt: options.afterId } } : {}),
    },
    orderBy: { id: "asc" },
    take: options.take,
    select: {
      id: true,
      text: true,
      title: true,
      hashtags: true,
      keywords: true,
      relatedWords: true,
    },
  });
}

/** Replaces the theme links of these messages (all in the topic). */
export async function replaceMessageThemes(
  workspaceId: string,
  links: { messageId: string; themeIds: string[] }[],
  db?: Db,
) {
  const client = resolveDb(db);
  await client.listeningMessageTheme.deleteMany({
    where: {
      workspaceId,
      listeningMessageId: { in: links.map((l) => l.messageId) },
    },
  });
  const data = links.flatMap((l) =>
    l.themeIds.map((themeId) => ({
      workspaceId,
      listeningMessageId: l.messageId,
      themeId,
    })),
  );
  if (data.length > 0) {
    await client.listeningMessageTheme.createMany({
      data,
      skipDuplicates: true,
    });
  }
}

/** The workspace's connected profiles on the given listening networks. */
export async function listConnectedListeningProfiles(
  workspaceId: string,
  networks: readonly ListeningNetwork[],
  db?: Db,
) {
  const socialNetworks = networks.filter((n) => n !== "TUMBLR" && n !== "WWW");
  if (socialNetworks.length === 0) return [];
  const rows = await resolveDb(db).socialProfile.findMany({
    where: {
      workspaceId,
      connectionStatus: "CONNECTED",
      networkType: { in: socialNetworks },
    },
    orderBy: { name: "asc" },
    select: { id: true, networkType: true, name: true, nativeId: true },
  });
  return rows.map((r) => ({
    id: r.id,
    network: r.networkType as ListeningNetwork,
    name: r.name,
    nativeId: r.nativeId,
  }));
}

/** Every profile in the workspace (any status), for the data-source filter. */
export async function listWorkspaceProfileIds(workspaceId: string, db?: Db) {
  return (
    await resolveDb(db).socialProfile.findMany({
      where: { workspaceId },
      select: { id: true },
    })
  ).map((p) => p.id);
}

/**
 * SYSTEM (background jobs only): every topic, with its workspace, whose
 * collection is due. Each job then runs inside its own workspace.
 */
export async function listTopicsForJobs(options: { workspaceIds?: string[] }) {
  return resolveDb().topic.findMany({
    where: options.workspaceIds
      ? { workspaceId: { in: options.workspaceIds } }
      : {},
    select: { id: true, workspaceId: true },
  });
}

// ---------------------------------------------------------------------------
// Queries in the doc's request shape (the service parses the request).
// ---------------------------------------------------------------------------

export interface MessageSortSql {
  field: string;
  direction: "asc" | "desc";
}

/** Ids of one page of matching messages, and the total. */
export async function queryListeningMessageIds(
  scope: ListeningScope,
  options: { sort: MessageSortSql[]; offset: number; limit: number },
  db?: Db,
) {
  const client = resolveDb(db);
  const where = listeningWhere(scope);
  const order = Prisma.join(
    [
      ...options.sort.map((s) =>
        Prisma.raw(
          `${MESSAGE_SORT_COLUMNS[s.field] ?? `m."createdTime"`} ${s.direction === "asc" ? "ASC NULLS LAST" : "DESC NULLS LAST"}`,
        ),
      ),
      Prisma.raw(
        `m.id ${options.sort[0]?.direction === "asc" ? "ASC" : "DESC"}`,
      ),
    ],
    ", ",
  );
  const [countRows, idRows] = await Promise.all([
    client.$queryRaw<{ count: bigint }[]>(
      Prisma.sql`SELECT COUNT(*) AS count FROM listening_messages m WHERE ${where}`,
    ),
    client.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT m.id FROM listening_messages m WHERE ${where} ORDER BY ${order} LIMIT ${options.limit} OFFSET ${options.offset}`,
    ),
  ]);
  return {
    total: Number(countRows[0]?.count ?? 0),
    ids: idRows.map((r) => r.id),
  };
}

/** The messages with these ids (in the workspace), with their theme ids. */
export async function findListeningMessages(
  workspaceId: string,
  ids: string[],
  db?: Db,
) {
  if (ids.length === 0) return [];
  return resolveDb(db).listeningMessage.findMany({
    where: { workspaceId, id: { in: ids } },
    include: {
      themes: { select: { themeId: true } },
      profile: { select: { id: true, name: true } },
    },
  });
}

export type StoredListeningMessage = Awaited<
  ReturnType<typeof findListeningMessages>
>[number];

export interface MetricRowSql {
  dims: (string | null)[];
  messages_count: number;
  engagements: number | null;
  likes: number | null;
  replies: number | null;
  shares_count: number | null;
  quote_count: number | null;
  reshare_count: number | null;
  repost_count: number | null;
  impressions: number | null;
  followers: number | null;
  authors_count: number;
  positive_sentiments_count: number;
  neutral_sentiments_count: number;
  negative_sentiments_count: number;
}

/**
 * Topic Metrics grouped by the dimensions.
 * - Sums of the per-message counts (null when no message has a value).
 * - messages_count: matching messages.
 * - authors_count: distinct authors (from.guid; from.name per network where
 *   the doc lists no from.guid, e.g. TikTok).
 * - from.followers_count: each author's latest follower count, once per
 *   bucket (the product decision for a figure the doc doesn't define).
 */
export async function aggregateListeningMetrics(
  scope: ListeningScope,
  dimensions: ListeningDimension[],
  timeZone: string,
  db?: Db,
): Promise<MetricRowSql[]> {
  const dims = dimensions.map((d) => dimensionSql(d, timeZone));
  const joins = dims.flatMap((d) => (d.join ? [d.join] : []));
  const dimSelect =
    dims.length > 0
      ? Prisma.sql`ARRAY[${Prisma.join(
          dims.map((d) => Prisma.sql`(${d.value})::text`),
          ", ",
        )}]`
      : Prisma.sql`ARRAY[]::text[]`;
  const partition =
    dims.length > 0 ? Prisma.sql`b.dims, b.author` : Prisma.sql`b.author`;
  const rows = await resolveDb(db).$queryRaw<MetricRowSql[]>(Prisma.sql`
    WITH b AS (
      SELECT ${dimSelect} AS dims,
        COALESCE(m."fromGuid", CASE WHEN m."fromName" IS NOT NULL THEN m."network"::text || ':' || m."fromName" END) AS author,
        m."createdTime", m."fromFollowersCount", m."sentiment",
        m."engagements", m."likes", m."replies", m."sharesCount",
        m."quoteCount", m."reshareCount", m."repostCount", m."impressions"
      FROM listening_messages m
      ${joins.length > 0 ? Prisma.join(joins, " ") : Prisma.empty}
      WHERE ${listeningWhere(scope)}
    ), r AS (
      SELECT b.*, row_number() OVER (PARTITION BY ${partition} ORDER BY b."createdTime" DESC) AS author_rank
      FROM b
    )
    SELECT r.dims,
      COUNT(*)::float8 AS messages_count,
      SUM(r."engagements")::float8 AS engagements,
      SUM(r."likes")::float8 AS likes,
      SUM(r."replies")::float8 AS replies,
      SUM(r."sharesCount")::float8 AS shares_count,
      SUM(r."quoteCount")::float8 AS quote_count,
      SUM(r."reshareCount")::float8 AS reshare_count,
      SUM(r."repostCount")::float8 AS repost_count,
      SUM(r."impressions")::float8 AS impressions,
      SUM(CASE WHEN r.author IS NOT NULL AND r.author_rank = 1 THEN r."fromFollowersCount" END)::float8 AS followers,
      COUNT(DISTINCT r.author)::float8 AS authors_count,
      COUNT(*) FILTER (WHERE r."sentiment" = 'POSITIVE')::float8 AS positive_sentiments_count,
      COUNT(*) FILTER (WHERE r."sentiment" = 'NEUTRAL')::float8 AS neutral_sentiments_count,
      COUNT(*) FILTER (WHERE r."sentiment" = 'NEGATIVE')::float8 AS negative_sentiments_count
    FROM r
    GROUP BY r.dims`);
  return rows;
}

/** Most frequent `keywords` of matching messages (the Top keywords chart). */
export async function topListeningKeywords(
  scope: ListeningScope,
  take: number,
  db?: Db,
) {
  const rows = await resolveDb(db).$queryRaw<
    { keyword: string; count: number }[]
  >(Prisma.sql`
    SELECT lower(k) AS keyword, COUNT(*)::float8 AS count
    FROM listening_messages m, unnest(m."keywords") AS k
    WHERE ${listeningWhere(scope)}
    GROUP BY lower(k)
    ORDER BY count DESC, keyword ASC
    LIMIT ${take}`);
  return rows.map((r) => ({ keyword: r.keyword, count: Number(r.count) }));
}
