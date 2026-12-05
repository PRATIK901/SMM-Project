import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { Network, PostType } from "@/generated/prisma/enums";
import { POST_TYPES } from "@/providers/networks";
import type { ProviderMessage } from "@/providers/types";

import { type Db, resolveDb } from "./db";

const CHUNK = 500;

function toRow(
  workspaceId: string,
  profileId: string,
  network: Network,
  message: ProviderMessage,
  id: string,
  parentMessageId: string | null,
): Prisma.MessageCreateManyInput {
  return {
    id,
    workspaceId,
    profileId,
    guid: message.guid,
    network,
    postType: message.postType,
    contentCategory: message.contentCategory,
    text: message.text,
    title: message.title,
    permaLink: message.permaLink,
    fromGuid: message.fromGuid,
    fromName: message.fromName,
    fromScreenName: message.fromScreenName,
    fromProfilePicture: message.fromProfilePicture,
    createdTime: message.createdTime,
    languageCode: message.languageCode,
    hashtags: message.hashtags,
    clickthroughLink: message.clickthroughLink ?? undefined,
    reviewRatings: message.reviewRatings ?? undefined,
    isBoosted: message.isBoosted,
    pinterestBoardName: message.pinterestBoardName,
    // Stored with the doc's keys (visual_media[].media_url / media_type).
    visualMedia:
      message.visualMedia.length > 0
        ? message.visualMedia.map((m) => ({
            media_url: m.mediaUrl,
            media_type: m.mediaType,
          }))
        : undefined,
    parentMessageId,
  };
}

/** ids of this workspace's messages with these guids. */
export async function findMessageIdsByGuid(
  workspaceId: string,
  guids: string[],
  db?: Db,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let i = 0; i < guids.length; i += CHUNK) {
    const rows = await resolveDb(db).message.findMany({
      where: { workspaceId, guid: { in: guids.slice(i, i + CHUNK) } },
      select: { id: true, guid: true },
    });
    for (const row of rows) map.set(row.guid, row.id);
  }
  return map;
}

/**
 * Stores provider messages for one profile, skipping guids already stored
 * in the workspace, and links replies to their parent (when the parent is
 * stored). Parents are inserted before replies. Returns the new messages
 * with their ids and their parents' ids.
 */
export async function storeProviderMessages(
  workspaceId: string,
  profile: { id: string; networkType: Network },
  messages: ProviderMessage[],
  db?: Db,
): Promise<
  { id: string; parentMessageId: string | null; message: ProviderMessage }[]
> {
  if (messages.length === 0) return [];
  const client = resolveDb(db);
  const guids = messages.map((m) => m.guid);
  const parentGuids = messages
    .map((m) => m.parentGuid)
    .filter((g): g is string => g !== null);
  const ids = await findMessageIdsByGuid(
    workspaceId,
    [...new Set([...guids, ...parentGuids])],
    client,
  );
  const fresh = messages.filter((m) => !ids.has(m.guid));
  for (const message of fresh) ids.set(message.guid, crypto.randomUUID());
  const created = fresh.map((message) => ({
    id: ids.get(message.guid)!,
    parentMessageId: message.parentGuid
      ? (ids.get(message.parentGuid) ?? null)
      : null,
    message,
  }));

  // Depth 0 (no parent stored or in this batch), then 1, then 2…
  const depth = new Map<string, number>();
  const byGuid = new Map(fresh.map((m) => [m.guid, m]));
  const depthOf = (m: ProviderMessage, seen = 0): number => {
    if (depth.has(m.guid)) return depth.get(m.guid)!;
    const parent = m.parentGuid ? byGuid.get(m.parentGuid) : undefined;
    const d = parent && seen < 10 ? depthOf(parent, seen + 1) + 1 : 0;
    depth.set(m.guid, d);
    return d;
  };
  const levels: ProviderMessage[][] = [];
  for (const m of fresh) (levels[depthOf(m)] ??= []).push(m);

  for (const level of levels) {
    if (!level) continue;
    for (let i = 0; i < level.length; i += CHUNK) {
      await client.message.createMany({
        data: level
          .slice(i, i + CHUNK)
          .map((m) =>
            toRow(
              workspaceId,
              profile.id,
              profile.networkType,
              m,
              ids.get(m.guid)!,
              m.parentGuid ? (ids.get(m.parentGuid) ?? null) : null,
            ),
          ),
        skipDuplicates: true,
      });
    }
  }
  return created;
}

/** Stores one message (e.g. a published post) and returns its id. */
export async function createMessage(
  workspaceId: string,
  profile: { id: string; networkType: Network },
  message: ProviderMessage,
  extra: { publishingPostId?: string | null; sentById?: string | null },
  db?: Db,
) {
  const client = resolveDb(db);
  const parent = message.parentGuid
    ? await client.message.findFirst({
        where: { workspaceId, guid: message.parentGuid },
        select: { id: true },
      })
    : null;
  return client.message.create({
    data: {
      ...toRow(
        workspaceId,
        profile.id,
        profile.networkType,
        message,
        crypto.randomUUID(),
        parent?.id ?? null,
      ),
      publishingPostId: extra.publishingPostId ?? null,
      sentById: extra.sentById ?? null,
    },
    select: { id: true, guid: true },
  });
}

export async function countMessages(workspaceId: string, db?: Db) {
  return resolveDb(db).message.count({ where: { workspaceId } });
}

/**
 * The profile's own posts (the doc's POST and AD post types) created since
 * `since`, for refreshing their lifetime metrics. At most `take`, newest
 * first.
 */
export async function listRecentProfilePosts(
  workspaceId: string,
  profileId: string,
  since: Date,
  db?: Db,
  take = 500,
) {
  const postTypes = (Object.keys(POST_TYPES) as PostType[]).filter((t) =>
    ["POST", "AD"].includes(POST_TYPES[t].kind),
  );
  return resolveDb(db).message.findMany({
    where: {
      workspaceId,
      profileId,
      postType: { in: postTypes },
      createdTime: { gte: since },
    },
    orderBy: { createdTime: "desc" },
    take,
    select: { id: true, guid: true, postType: true, createdTime: true },
  });
}
