import "server-only";

import { randomUUID } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import type { Network } from "@/generated/prisma/enums";
import type { CalendarStatus } from "@/lib/publishing/schemas";

import { type Db, resolveDb } from "./db";

// ---------------------------------------------------------------------------
// Plan limit
// ---------------------------------------------------------------------------

/**
 * Locks the workspace row (so two saves can't both pass the limit) and
 * returns the plan's monthly scheduled-post limit (null = unlimited).
 */
export async function lockScheduledPostLimit(
  workspaceId: string,
  db: Db,
): Promise<number | null> {
  const rows = await db.$queryRaw<{ limit: number | null }[]>`
    SELECT p."maxScheduledPostsPerMonth" AS "limit"
    FROM workspaces w
    JOIN plans p ON p.id = w."planId"
    WHERE w.id = ${workspaceId}::uuid
    FOR UPDATE OF w`;
  if (rows.length === 0) throw new Error("Workspace not found.");
  return rows[0]!.limit;
}

/**
 * Deliveries of non-draft posts sent (or to be sent) in [start, end). What
 * the monthly limit counts: every scheduled, published or failed delivery.
 */
export async function countDeliveriesInRange(
  workspaceId: string,
  range: { start: Date; end: Date },
  options: { excludePostId?: string; excludeDeliveryId?: string } = {},
  db?: Db,
) {
  return resolveDb(db).postDelivery.count({
    where: {
      workspaceId,
      scheduledTime: { gte: range.start, lt: range.end },
      publishingPost: { isDraft: false },
      ...(options.excludePostId
        ? { publishingPostId: { not: options.excludePostId } }
        : {}),
      ...(options.excludeDeliveryId
        ? { id: { not: options.excludeDeliveryId } }
        : {}),
    },
  });
}

// ---------------------------------------------------------------------------
// Composer lookups
// ---------------------------------------------------------------------------

/** Profiles that can be chosen in the composer (not disconnected). */
export async function listComposerProfiles(workspaceId: string, db?: Db) {
  return resolveDb(db).socialProfile.findMany({
    where: { workspaceId, connectionStatus: { not: "DISCONNECTED" } },
    orderBy: [{ networkType: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      nativeName: true,
      networkType: true,
      providerKey: true,
      connectionStatus: true,
      groups: { select: { groupId: true } },
    },
  });
}

/** Of `profileIds`, the profiles that are in `groupId` (any status). */
export async function findProfilesInGroup(
  workspaceId: string,
  groupId: string,
  profileIds: string[],
  db?: Db,
) {
  return resolveDb(db).socialProfile.findMany({
    where: {
      workspaceId,
      id: { in: profileIds },
      groups: { some: { workspaceId, groupId } },
    },
    select: {
      id: true,
      name: true,
      networkType: true,
      providerKey: true,
      connectionStatus: true,
    },
  });
}

export async function findMediaAssets(
  workspaceId: string,
  mediaIds: string[],
  db?: Db,
) {
  if (mediaIds.length === 0) return [];
  return resolveDb(db).mediaAsset.findMany({
    where: { workspaceId, id: { in: mediaIds } },
    select: {
      id: true,
      storagePath: true,
      contentType: true,
      sizeBytes: true,
      originalFilename: true,
      mediaType: true,
    },
  });
}

/** Active tags available in the group (any-group tags or linked ones). */
export async function listTagsForGroup(
  workspaceId: string,
  groupId: string,
  db?: Db,
) {
  return resolveDb(db).tag.findMany({
    where: {
      workspaceId,
      active: true,
      OR: [{ anyGroup: true }, { groups: { some: { workspaceId, groupId } } }],
    },
    orderBy: { text: "asc" },
    select: { id: true, text: true, type: true },
  });
}

/** Every active tag with the groups it's limited to, for the composer. */
export async function listActiveTagsWithGroups(workspaceId: string, db?: Db) {
  return resolveDb(db).tag.findMany({
    where: { workspaceId, active: true },
    orderBy: { text: "asc" },
    select: {
      id: true,
      text: true,
      type: true,
      anyGroup: true,
      groups: { select: { groupId: true } },
    },
  });
}

// ---------------------------------------------------------------------------
// Writing posts
// ---------------------------------------------------------------------------

export interface PostRows {
  groupId: string;
  text: string | null;
  isDraft: boolean;
  userId: string;
  profileIds: string[];
  media: {
    mediaAssetId: string;
    facebookUniversalVideoId: string | null;
    facebookCustomLabels: string[];
  }[];
  tagIds: string[];
  networkTexts: { network: Network; text: string }[];
  deliveries: { profileId: string; scheduledTime: Date }[];
}

async function insertChildren(
  workspaceId: string,
  postId: string,
  rows: PostRows,
  db: Db,
) {
  const ws = { workspaceId, publishingPostId: postId };
  await Promise.all([
    db.publishingPostProfile.createMany({
      data: rows.profileIds.map((profileId) => ({ ...ws, profileId })),
    }),
    rows.media.length > 0
      ? db.publishingPostMedia.createMany({
          data: rows.media.map((m, position) => ({ ...ws, ...m, position })),
        })
      : null,
    rows.tagIds.length > 0
      ? db.publishingPostTag.createMany({
          data: rows.tagIds.map((tagId) => ({ ...ws, tagId })),
        })
      : null,
    rows.networkTexts.length > 0
      ? db.publishingPostNetworkText.createMany({
          data: rows.networkTexts.map((t) => ({ ...ws, ...t })),
        })
      : null,
  ]);
  const ids = rows.deliveries.map(() => randomUUID());
  if (rows.deliveries.length > 0) {
    await db.postDelivery.createMany({
      data: rows.deliveries.map((d, i) => ({
        ...ws,
        id: ids[i]!,
        profileId: d.profileId,
        scheduledTime: d.scheduledTime,
      })),
    });
  }
  return ids;
}

/** One PublishingPost with its profiles, media, tags, texts and deliveries. */
export async function createPostRows(
  workspaceId: string,
  rows: PostRows,
  db: Db,
): Promise<{ postId: string; deliveryIds: string[] }> {
  const post = await db.publishingPost.create({
    data: {
      workspaceId,
      groupId: rows.groupId,
      text: rows.text,
      isDraft: rows.isDraft,
      createdById: rows.userId,
      updatedById: rows.userId,
    },
    select: { id: true },
  });
  const deliveryIds = await insertChildren(workspaceId, post.id, rows, db);
  return { postId: post.id, deliveryIds };
}

/**
 * Replaces an unsent post's content and deliveries. Callers check first that
 * none of its deliveries is PUBLISHED or PUBLISHING.
 */
export async function replacePostRows(
  workspaceId: string,
  postId: string,
  rows: PostRows,
  db: Db,
): Promise<{ deliveryIds: string[] } | null> {
  const { count } = await db.publishingPost.updateMany({
    where: { workspaceId, id: postId },
    data: {
      groupId: rows.groupId,
      text: rows.text,
      isDraft: rows.isDraft,
      updatedById: rows.userId,
    },
  });
  if (count === 0) return null;
  const where = { workspaceId, publishingPostId: postId };
  await Promise.all([
    db.publishingPostProfile.deleteMany({ where }),
    db.publishingPostMedia.deleteMany({ where }),
    db.publishingPostTag.deleteMany({ where }),
    db.publishingPostNetworkText.deleteMany({ where }),
    db.postDelivery.deleteMany({ where }),
  ]);
  const deliveryIds = await insertChildren(workspaceId, postId, rows, db);
  return { deliveryIds };
}

export async function findPostForEdit(
  workspaceId: string,
  postId: string,
  db?: Db,
) {
  return resolveDb(db).publishingPost.findFirst({
    where: { workspaceId, id: postId },
    select: {
      id: true,
      groupId: true,
      text: true,
      isDraft: true,
      profiles: { select: { profileId: true } },
      media: {
        orderBy: { position: "asc" },
        select: {
          mediaAssetId: true,
          facebookUniversalVideoId: true,
          facebookCustomLabels: true,
        },
      },
      tags: { select: { tagId: true } },
      networkTexts: { select: { network: true, text: true } },
      deliveries: {
        orderBy: { scheduledTime: "asc" },
        select: { id: true, scheduledTime: true, deliveryStatus: true },
      },
    },
  });
}

/** Number of deliveries already sent or being sent. */
export async function countSentDeliveries(
  workspaceId: string,
  postId: string,
  db?: Db,
) {
  return resolveDb(db).postDelivery.count({
    where: {
      workspaceId,
      publishingPostId: postId,
      deliveryStatus: { in: ["PUBLISHED", "PUBLISHING"] },
    },
  });
}

export async function deletePostRow(
  workspaceId: string,
  postId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).publishingPost.deleteMany({
    where: { workspaceId, id: postId },
  });
  return count;
}

// ---------------------------------------------------------------------------
// Deliveries (calendar)
// ---------------------------------------------------------------------------

export async function findDelivery(
  workspaceId: string,
  deliveryId: string,
  db?: Db,
) {
  return resolveDb(db).postDelivery.findFirst({
    where: { workspaceId, id: deliveryId },
    select: {
      id: true,
      publishingPostId: true,
      profileId: true,
      scheduledTime: true,
      deliveryStatus: true,
      publishingPost: { select: { isDraft: true } },
    },
  });
}

/** New time for a PENDING or FAILED delivery; a FAILED one is retried. */
export async function rescheduleDeliveryRow(
  workspaceId: string,
  deliveryId: string,
  scheduledTime: Date,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).postDelivery.updateMany({
    where: {
      workspaceId,
      id: deliveryId,
      deliveryStatus: { in: ["PENDING", "FAILED"] },
    },
    data: { scheduledTime, deliveryStatus: "PENDING", errorMessage: null },
  });
  return count;
}

export async function deleteDeliveryRow(
  workspaceId: string,
  deliveryId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).postDelivery.deleteMany({
    where: {
      workspaceId,
      id: deliveryId,
      deliveryStatus: { in: ["PENDING", "FAILED"] },
    },
  });
  return count;
}

export async function countPostDeliveries(
  workspaceId: string,
  postId: string,
  db?: Db,
) {
  return resolveDb(db).postDelivery.count({
    where: { workspaceId, publishingPostId: postId },
  });
}

export interface CalendarFilter {
  profileId?: string;
  groupId?: string;
  tagId?: string;
  statuses?: CalendarStatus[];
}

function postFilter(
  workspaceId: string,
  filter: CalendarFilter,
): Prisma.PublishingPostWhereInput {
  return {
    workspaceId,
    ...(filter.groupId ? { groupId: filter.groupId } : {}),
    ...(filter.tagId
      ? { tags: { some: { workspaceId, tagId: filter.tagId } } }
      : {}),
  };
}

function statusFilter(
  statuses: CalendarStatus[] | undefined,
): Prisma.PostDeliveryWhereInput {
  if (!statuses || statuses.length === 0) return {};
  const or: Prisma.PostDeliveryWhereInput[] = [];
  if (statuses.includes("DRAFT"))
    or.push({ publishingPost: { isDraft: true } });
  const live = (
    s: Prisma.PostDeliveryWhereInput,
  ): Prisma.PostDeliveryWhereInput => ({
    publishingPost: { isDraft: false },
    ...s,
  });
  if (statuses.includes("SCHEDULED")) {
    or.push(live({ deliveryStatus: { in: ["PENDING", "PUBLISHING"] } }));
  }
  if (statuses.includes("PUBLISHED"))
    or.push(live({ deliveryStatus: "PUBLISHED" }));
  if (statuses.includes("FAILED")) or.push(live({ deliveryStatus: "FAILED" }));
  return { OR: or };
}

const firstMedia = {
  orderBy: { position: "asc" },
  take: 1,
  select: {
    mediaAsset: {
      select: { storagePath: true, contentType: true, mediaType: true },
    },
  },
} as const;

/** Deliveries with a send time in [from, to), for the calendar. */
export async function listCalendarDeliveries(
  workspaceId: string,
  range: { from: Date; to: Date },
  filter: CalendarFilter,
  db?: Db,
) {
  return resolveDb(db).postDelivery.findMany({
    where: {
      workspaceId,
      scheduledTime: { gte: range.from, lt: range.to },
      ...(filter.profileId ? { profileId: filter.profileId } : {}),
      publishingPost: postFilter(workspaceId, filter),
      AND: [statusFilter(filter.statuses)],
    },
    orderBy: [{ scheduledTime: "asc" }, { id: "asc" }],
    take: 2000,
    select: {
      id: true,
      scheduledTime: true,
      deliveryStatus: true,
      errorMessage: true,
      profile: { select: { id: true, name: true, networkType: true } },
      publishingPost: {
        select: {
          id: true,
          text: true,
          isDraft: true,
          networkTexts: { select: { network: true, text: true } },
          media: firstMedia,
          _count: { select: { media: true } },
        },
      },
    },
  });
}

/** Drafts without send times (shown in the list view). */
export async function listUndatedDrafts(
  workspaceId: string,
  filter: CalendarFilter,
  db?: Db,
) {
  const statuses = filter.statuses ?? [];
  if (statuses.length > 0 && !statuses.includes("DRAFT")) return [];
  return resolveDb(db).publishingPost.findMany({
    where: {
      ...postFilter(workspaceId, filter),
      isDraft: true,
      deliveries: { none: {} },
      ...(filter.profileId
        ? { profiles: { some: { workspaceId, profileId: filter.profileId } } }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: {
      id: true,
      text: true,
      updatedAt: true,
      profiles: {
        select: {
          profile: { select: { id: true, name: true, networkType: true } },
        },
      },
      media: firstMedia,
      _count: { select: { media: true } },
    },
  });
}

// ---------------------------------------------------------------------------
// Sent posts
// ---------------------------------------------------------------------------

export async function listSentDeliveries(
  workspaceId: string,
  options: {
    take: number;
    profileId?: string;
    groupId?: string;
    /** Cursor: only deliveries sent before this one. */
    before?: { scheduledTime: Date; id: string } | null;
  },
  db?: Db,
) {
  const before = options.before;
  return resolveDb(db).postDelivery.findMany({
    where: {
      workspaceId,
      deliveryStatus: "PUBLISHED",
      ...(options.profileId ? { profileId: options.profileId } : {}),
      ...(options.groupId
        ? { publishingPost: { workspaceId, groupId: options.groupId } }
        : {}),
      ...(before
        ? {
            OR: [
              { scheduledTime: { lt: before.scheduledTime } },
              { scheduledTime: before.scheduledTime, id: { lt: before.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ scheduledTime: "desc" }, { id: "desc" }],
    take: options.take,
    select: {
      id: true,
      scheduledTime: true,
      profile: { select: { id: true, name: true, networkType: true } },
      publishingPost: {
        select: {
          id: true,
          text: true,
          networkTexts: { select: { network: true, text: true } },
          media: firstMedia,
          _count: { select: { media: true } },
        },
      },
      publishedMessage: {
        select: {
          id: true,
          permaLink: true,
          createdTime: true,
          lifetimeMetrics: {
            orderBy: { capturedAt: "desc" },
            take: 1,
            select: { metrics: true, capturedAt: true },
          },
        },
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/**
 * Due deliveries across ALL workspaces, for the scheduler: PENDING, of a
 * non-draft post, with a send time at or before `now`. The one global query
 * in this file; it returns only ids, and each delivery is then published
 * with its own workspace id.
 */
export async function findDueDeliveries(
  now: Date,
  options: { take: number; workspaceIds?: string[] },
  db?: Db,
) {
  return resolveDb(db).postDelivery.findMany({
    where: {
      deliveryStatus: "PENDING",
      scheduledTime: { lte: now },
      publishingPost: { isDraft: false },
      ...(options.workspaceIds
        ? { workspaceId: { in: options.workspaceIds } }
        : {}),
    },
    orderBy: { scheduledTime: "asc" },
    take: options.take,
    select: { id: true, workspaceId: true, scheduledTime: true },
  });
}

/** Everything publishing a delivery needs: text overrides and ordered media. */
export async function findPostContentForDelivery(
  workspaceId: string,
  postId: string,
  db?: Db,
) {
  return resolveDb(db).publishingPost.findFirst({
    where: { workspaceId, id: postId },
    select: {
      text: true,
      isDraft: true,
      createdById: true,
      networkTexts: { select: { network: true, text: true } },
      media: {
        orderBy: { position: "asc" },
        select: {
          facebookUniversalVideoId: true,
          facebookCustomLabels: true,
          mediaAsset: {
            select: {
              id: true,
              storagePath: true,
              contentType: true,
              sizeBytes: true,
              originalFilename: true,
              mediaType: true,
            },
          },
        },
      },
    },
  });
}
