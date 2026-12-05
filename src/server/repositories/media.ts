import "server-only";

import type { MediaType } from "@/generated/prisma/enums";

import { type Db, resolveDb } from "./db";

/** Library files are stored at `<workspaceId>/<mediaId>` in the bucket. */
export function mediaStoragePath(workspaceId: string, mediaId: string) {
  return `${workspaceId}/${mediaId}`;
}

export interface MediaFilter {
  /** Part of the file name, case-insensitive. */
  search?: string;
  mediaType?: MediaType;
  take: number;
}

const mediaSelect = {
  id: true,
  storagePath: true,
  contentType: true,
  sizeBytes: true,
  originalFilename: true,
  mediaType: true,
  createdAt: true,
  uploadedBy: { select: { name: true, email: true } },
} as const;

/** Newest first; one extra row tells the caller whether there are more. */
export async function listMedia(
  workspaceId: string,
  filter: MediaFilter,
  db?: Db,
) {
  const search = filter.search?.trim();
  return resolveDb(db).mediaAsset.findMany({
    where: {
      workspaceId,
      ...(filter.mediaType ? { mediaType: filter.mediaType } : {}),
      ...(search
        ? { originalFilename: { contains: search, mode: "insensitive" } }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filter.take,
    select: mediaSelect,
  });
}

export async function findMedia(workspaceId: string, mediaId: string, db?: Db) {
  return resolveDb(db).mediaAsset.findFirst({
    where: { workspaceId, id: mediaId },
    select: mediaSelect,
  });
}

export async function createMediaAsset(
  workspaceId: string,
  data: {
    id: string;
    contentType: string;
    sizeBytes: number;
    originalFilename: string;
    mediaType: MediaType;
    uploadedById: string;
  },
  db?: Db,
) {
  return resolveDb(db).mediaAsset.create({
    data: {
      ...data,
      workspaceId,
      storagePath: mediaStoragePath(workspaceId, data.id),
      sizeBytes: BigInt(data.sizeBytes),
    },
    select: { id: true },
  });
}

/**
 * Posts using the file that are still to be sent: any delivery PENDING or
 * PUBLISHING.
 */
export async function countScheduledPostsUsingMedia(
  workspaceId: string,
  mediaId: string,
  db?: Db,
) {
  return resolveDb(db).publishingPost.count({
    where: {
      workspaceId,
      media: { some: { workspaceId, mediaAssetId: mediaId } },
      deliveries: {
        some: {
          workspaceId,
          deliveryStatus: { in: ["PENDING", "PUBLISHING"] },
        },
      },
    },
  });
}

/**
 * Removes the file from any (draft or sent) post that uses it, then deletes
 * it. Returns the number of library rows deleted (0 if it was not found).
 */
export async function deleteMediaAsset(
  workspaceId: string,
  mediaId: string,
  db?: Db,
): Promise<number> {
  const client = resolveDb(db);
  await client.publishingPostMedia.deleteMany({
    where: { workspaceId, mediaAssetId: mediaId },
  });
  const { count } = await client.mediaAsset.deleteMany({
    where: { workspaceId, id: mediaId },
  });
  return count;
}

/**
 * Size and stored content type of an uploaded object, read from Supabase
 * Storage's `storage.objects` table. Only paths inside the workspace's own
 * folder are looked up.
 */
export async function findStoredObject(
  workspaceId: string,
  bucket: string,
  path: string,
  db?: Db,
): Promise<{ sizeBytes: number; contentType: string | null } | null> {
  if (!path.startsWith(`${workspaceId}/`)) return null;
  const rows = await resolveDb(db).$queryRaw<
    { size: string | null; mimetype: string | null }[]
  >`select metadata->>'size' as size, metadata->>'mimetype' as mimetype
    from storage.objects where bucket_id = ${bucket} and name = ${path}`;
  const row = rows[0];
  if (!row || row.size === null) return null;
  return { sizeBytes: Number(row.size), contentType: row.mimetype };
}

/** The bucket's per-file size limit in bytes (null = the project's limit). */
export async function findBucketFileSizeLimit(
  bucket: string,
  db?: Db,
): Promise<number | null> {
  const rows = await resolveDb(db).$queryRaw<
    { file_size_limit: bigint | number | null }[]
  >`select file_size_limit from storage.buckets where id = ${bucket}`;
  const value = rows[0]?.file_size_limit;
  return value === null || value === undefined ? null : Number(value);
}

/**
 * Files in the workspace's folder of the bucket that have no media library
 * entry and were uploaded before `before`: uploads that were never
 * registered (the browser stopped, or the type check refused the file and
 * its removal failed). At most `take`.
 */
export async function findOrphanedObjects(
  workspaceId: string,
  bucket: string,
  before: Date,
  take: number,
  db?: Db,
): Promise<string[]> {
  const rows = await resolveDb(db).$queryRaw<{ name: string }[]>`
    select o.name from storage.objects o
     where o.bucket_id = ${bucket}
       and o.name like ${`${workspaceId}/%`}
       and o.created_at < ${before}
       and not exists (
         select 1 from "media_assets" m
          where m."workspaceId" = ${workspaceId}::uuid and m."storagePath" = o.name
       )
     order by o.created_at
     limit ${take}`;
  return rows.map((r) => r.name);
}
