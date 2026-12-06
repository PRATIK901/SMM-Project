import "server-only";

import type {
  ContentCategory,
  Network,
  PostType,
} from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { FOLLOWERS_KEY } from "@/lib/metrics/formulas";
import { POST_TYPES } from "@/providers/networks";
import type { MetricValues } from "@/providers/types";

import { type Db, resolveDb } from "./db";

/**
 * Analytics reads: daily profile metrics, published posts with their
 * latest lifetime metrics, tags and the plan's premium flag. Every query
 * is scoped to one workspace.
 */

/** Whether the workspace's plan shows "Premium Analytics Required" metrics. */
export async function hasPremiumAnalytics(
  workspaceId: string,
  db?: Db,
): Promise<boolean> {
  const workspace = await resolveDb(db).workspace.findUnique({
    where: { id: workspaceId },
    select: { plan: { select: { premiumAnalytics: true } } },
  });
  return workspace?.plan.premiumAnalytics ?? false;
}

export interface AnalyticsProfile {
  id: string;
  name: string;
  network: Network;
}

/** The workspace's profiles (all of them, or those with these ids). */
export async function findAnalyticsProfiles(
  workspaceId: string,
  ids?: string[],
  db?: Db,
): Promise<AnalyticsProfile[]> {
  const rows = await resolveDb(db).socialProfile.findMany({
    where: { workspaceId, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ networkType: "asc" }, { name: "asc" }],
    select: { id: true, name: true, networkType: true },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, network: r.networkType }));
}

export interface ProfileMetricDay {
  profileId: string;
  /** "YYYY-MM-DD" as the network reports it. */
  date: string;
  metrics: MetricValues;
}

/** Daily rows for the profiles, start..end inclusive, by date then profile. */
export async function findProfileMetricDays(
  workspaceId: string,
  profileIds: string[],
  range: { start: string; end: string },
  db?: Db,
): Promise<ProfileMetricDay[]> {
  if (profileIds.length === 0) return [];
  const rows = await resolveDb(db).profileMetricDaily.findMany({
    where: {
      workspaceId,
      profileId: { in: profileIds },
      date: {
        gte: new Date(`${range.start}T00:00:00Z`),
        lte: new Date(`${range.end}T00:00:00Z`),
      },
    },
    orderBy: [{ date: "asc" }, { profileId: "asc" }],
    select: { profileId: true, date: true, metrics: true },
  });
  return rows.map((r) => ({
    profileId: r.profileId,
    date: r.date.toISOString().slice(0, 10),
    metrics: (r.metrics ?? {}) as MetricValues,
  }));
}

/**
 * The doc's "Followers": the last available
 * lifetime_snapshot.followers_count in start..end, per profile.
 */
export async function findLastFollowers(
  workspaceId: string,
  profileIds: string[],
  range: { start: string; end: string },
  db?: Db,
): Promise<Map<string, number>> {
  if (profileIds.length === 0) return new Map();
  const rows = await resolveDb(db).$queryRaw<
    { profileId: string; followers: number | null }[]
  >(Prisma.sql`
    SELECT DISTINCT ON ("profileId") "profileId",
      ("metrics" ->> ${FOLLOWERS_KEY})::double precision AS "followers"
    FROM "profile_metrics_daily"
    WHERE "workspaceId" = ${workspaceId}::uuid
      AND "profileId" = ANY(${profileIds}::uuid[])
      AND "date" BETWEEN ${range.start}::date AND ${range.end}::date
      AND jsonb_typeof("metrics" -> ${FOLLOWERS_KEY}) = 'number'
    ORDER BY "profileId", "date" DESC`);
  return new Map(
    rows
      .filter((r) => r.followers !== null)
      .map((r) => [r.profileId, Number(r.followers)]),
  );
}

/** The doc's post types that are the profile's own (published) posts. */
export const PUBLISHED_POST_TYPES = (
  Object.keys(POST_TYPES) as PostType[]
).filter((t) => ["POST", "AD"].includes(POST_TYPES[t].kind));

export interface PostQuery {
  profileIds: string[];
  createdFrom: Date;
  /** Exclusive. */
  createdTo: Date;
  /** Posts with at least one of these tags. */
  tagIds?: string[];
  guidsEq?: string[];
  guidsNeq?: string[];
  postTypes?: PostType[];
  contentCategories?: ContentCategory[];
  /** At most this many, newest first. */
  take: number;
}

export interface AnalyticsPost {
  id: string;
  guid: string;
  profileId: string;
  network: Network;
  postType: PostType;
  contentCategory: ContentCategory | null;
  createdTime: Date;
  text: string | null;
  title: string | null;
  permaLink: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  hashtags: string[];
  tags: { id: string; text: string }[];
  sentBy: { id: string; email: string; name: string | null } | null;
  /** The latest lifetime snapshot ({} when none yet). */
  metrics: MetricValues;
}

/** Published posts matching the query, with their latest lifetime metrics. */
export async function findAnalyticsPosts(
  workspaceId: string,
  query: PostQuery,
  db?: Db,
): Promise<AnalyticsPost[]> {
  if (query.profileIds.length === 0) return [];
  const postTypes = query.postTypes?.length
    ? query.postTypes.filter((t) => PUBLISHED_POST_TYPES.includes(t))
    : PUBLISHED_POST_TYPES;
  const rows = await resolveDb(db).message.findMany({
    where: {
      workspaceId,
      profileId: { in: query.profileIds },
      postType: { in: postTypes },
      createdTime: { gte: query.createdFrom, lt: query.createdTo },
      ...(query.contentCategories?.length
        ? { contentCategory: { in: query.contentCategories } }
        : {}),
      ...(query.tagIds?.length
        ? { tags: { some: { workspaceId, tagId: { in: query.tagIds } } } }
        : {}),
      ...(query.guidsEq?.length || query.guidsNeq?.length
        ? {
            guid: {
              ...(query.guidsEq?.length ? { in: query.guidsEq } : {}),
              ...(query.guidsNeq?.length ? { notIn: query.guidsNeq } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ createdTime: "desc" }, { id: "desc" }],
    take: query.take,
    select: {
      id: true,
      guid: true,
      profileId: true,
      network: true,
      postType: true,
      contentCategory: true,
      createdTime: true,
      text: true,
      title: true,
      permaLink: true,
      fromName: true,
      fromScreenName: true,
      hashtags: true,
      tags: {
        where: { workspaceId },
        select: { tag: { select: { id: true, text: true } } },
      },
      sentBy: { select: { id: true, email: true, name: true } },
      lifetimeMetrics: {
        where: { workspaceId },
        orderBy: { capturedAt: "desc" },
        take: 1,
        select: { metrics: true },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    guid: r.guid,
    profileId: r.profileId,
    network: r.network,
    postType: r.postType,
    contentCategory: r.contentCategory,
    createdTime: r.createdTime,
    text: r.text,
    title: r.title,
    permaLink: r.permaLink,
    fromName: r.fromName,
    fromScreenName: r.fromScreenName,
    hashtags: r.hashtags,
    tags: r.tags.map((t) => t.tag),
    sentBy: r.sentBy,
    metrics: (r.lifetimeMetrics[0]?.metrics ?? {}) as MetricValues,
  }));
}

/** The workspace's tags, for report filters. */
export async function findAnalyticsTags(workspaceId: string, db?: Db) {
  return resolveDb(db).tag.findMany({
    where: { workspaceId },
    orderBy: { text: "asc" },
    select: { id: true, text: true, type: true, active: true },
  });
}
