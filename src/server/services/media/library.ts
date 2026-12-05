import "server-only";

import { randomUUID } from "node:crypto";

import type { MediaType } from "@/generated/prisma/enums";
import {
  BROWSER_IMAGE_TYPES,
  formatBytes,
  type MediaContentType,
  mediaTypeFor,
  SNIFF_BYTES,
  sniffContentType,
} from "@/lib/media/content-types";
import {
  SINGLE_REQUEST_MAX_BYTES,
  URL_IMPORT_MAX_BYTES,
  URL_IMPORT_TIMEOUT_MS,
} from "@/lib/media/upload";
import { getDb } from "@/server/db";
import {
  countScheduledPostsUsingMedia,
  createMediaAsset,
  deleteMediaAsset,
  findMedia,
  listMedia,
  mediaStoragePath,
} from "@/server/repositories/media";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";
import { type DownloadOptions, downloadPublicFile } from "./download";
import type { MediaStorage } from "./storage";

const NOT_FOUND = "That file no longer exists.";
const UNSUPPORTED =
  "That file type isn't supported. The file's contents must be an image, video, PDF or SubRip subtitle file of a supported type.";

function tooLarge(sizeBytes: number, limit: number) {
  return `This file is ${formatBytes(sizeBytes)}. The largest file you can upload is ${formatBytes(limit)}.`;
}

export interface PreparedUpload {
  mediaId: string;
  bucket: string;
  path: string;
  /** Use Supabase's resumable upload (files over 50 MiB). */
  resumable: boolean;
}

/**
 * Step 1 of a browser upload: checks the size against the bucket's limit and
 * picks where the browser uploads the file (`<workspaceId>/<mediaId>`).
 */
export async function prepareMediaUpload(
  actor: Actor,
  input: { sizeBytes: number },
  storage: MediaStorage,
): Promise<PreparedUpload> {
  const limit = await storage.fileSizeLimit();
  if (input.sizeBytes > limit) {
    throw new UserError(tooLarge(input.sizeBytes, limit));
  }
  const mediaId = randomUUID();
  return {
    mediaId,
    bucket: storage.bucket,
    path: mediaStoragePath(actor.workspaceId, mediaId),
    resumable: input.sizeBytes > SINGLE_REQUEST_MAX_BYTES,
  };
}

async function saveAsset(
  actor: Actor,
  data: {
    id: string;
    contentType: MediaContentType;
    sizeBytes: number;
    filename: string;
    source: "upload" | "url";
    url?: string;
  },
) {
  const mediaType = mediaTypeFor(data.contentType);
  await getDb().$transaction(async (tx) => {
    await createMediaAsset(
      actor.workspaceId,
      {
        id: data.id,
        contentType: data.contentType,
        sizeBytes: data.sizeBytes,
        originalFilename: data.filename,
        mediaType,
        uploadedById: actor.userId,
      },
      tx,
    );
    await audit(
      tx,
      actor,
      data.source === "url" ? "media.imported" : "media.uploaded",
      { type: "media", id: data.id },
      {
        filename: data.filename,
        contentType: data.contentType,
        sizeBytes: data.sizeBytes,
        ...(data.url ? { url: data.url } : {}),
      },
    );
  });
  return { id: data.id, mediaType, contentType: data.contentType };
}

/**
 * Step 2 of a browser upload: checks the stored file's real size and bytes,
 * then adds it to the library. A file whose bytes aren't a supported type is
 * deleted from storage again.
 */
export async function completeMediaUpload(
  actor: Actor,
  input: { mediaId: string; filename: string },
  storage: MediaStorage,
) {
  const path = mediaStoragePath(actor.workspaceId, input.mediaId);
  const stored = await storage.stat(actor.workspaceId, path);
  if (!stored) throw new UserError("The upload didn't finish. Try again.");
  if (await findMedia(actor.workspaceId, input.mediaId)) {
    throw new UserError("That file is already in the library.");
  }

  const limit = await storage.fileSizeLimit();
  if (stored.sizeBytes > limit) {
    await storage.remove([path]);
    throw new UserError(tooLarge(stored.sizeBytes, limit));
  }
  const contentType = sniffContentType(await storage.head(path));
  if (!contentType) {
    await storage.remove([path]);
    throw new UserError(UNSUPPORTED);
  }
  return saveAsset(actor, {
    id: input.mediaId,
    contentType,
    sizeBytes: stored.sizeBytes,
    filename: input.filename,
    source: "upload",
  });
}

/**
 * "Upload from a URL": the server downloads the file (time limit, size cap,
 * public addresses only), checks its bytes and stores it.
 */
export async function importMediaFromUrl(
  actor: Actor,
  input: { url: string },
  storage: MediaStorage,
  download: (
    url: string,
    options: DownloadOptions,
  ) => ReturnType<typeof downloadPublicFile> = downloadPublicFile,
) {
  const limit = Math.min(await storage.fileSizeLimit(), URL_IMPORT_MAX_BYTES);
  const file = await download(input.url, {
    maxBytes: limit,
    timeoutMs: URL_IMPORT_TIMEOUT_MS,
  });
  if (file.bytes.byteLength === 0)
    throw new UserError("That file is empty.", "url");
  const contentType = sniffContentType(file.bytes.subarray(0, SNIFF_BYTES));
  if (!contentType) throw new UserError(UNSUPPORTED, "url");

  const mediaId = randomUUID();
  const path = mediaStoragePath(actor.workspaceId, mediaId);
  await storage.upload(path, file.bytes, contentType);
  try {
    return await saveAsset(actor, {
      id: mediaId,
      contentType,
      sizeBytes: file.bytes.byteLength,
      filename: file.filename,
      source: "url",
      url: input.url,
    });
  } catch (error) {
    await storage.remove([path]).catch(() => undefined);
    throw error;
  }
}

/**
 * Deletes a library file. Refused while a scheduled post (a delivery still
 * PENDING or PUBLISHING) uses it; drafts and sent posts lose the file.
 */
export async function deleteMedia(
  actor: Actor,
  input: { mediaId: string },
  storage: MediaStorage,
) {
  const media = await getDb().$transaction(async (tx) => {
    const found = await findMedia(actor.workspaceId, input.mediaId, tx);
    if (!found) throw new UserError(NOT_FOUND);
    const scheduled = await countScheduledPostsUsingMedia(
      actor.workspaceId,
      input.mediaId,
      tx,
    );
    if (scheduled > 0) {
      throw new UserError(
        `It's used by ${scheduled} scheduled post${scheduled === 1 ? "" : "s"}. Remove it from ${scheduled === 1 ? "that post" : "those posts"} first.`,
      );
    }
    await deleteMediaAsset(actor.workspaceId, input.mediaId, tx);
    await audit(
      tx,
      actor,
      "media.deleted",
      { type: "media", id: found.id },
      { filename: found.originalFilename },
    );
    return found;
  });
  // The row is gone; a failed storage delete only leaves an unreachable file.
  await storage.remove([media.storagePath]).catch((error: unknown) => {
    console.error("Media file left in storage:", media.storagePath, error);
  });
}

export interface MediaItem {
  id: string;
  filename: string;
  contentType: string;
  mediaType: MediaType;
  sizeBytes: number;
  createdAt: Date;
  uploadedBy: string | null;
  /** Signed URL for the thumbnail/preview, if the browser can show it. */
  previewUrl: string | null;
  previewKind: "image" | "video" | null;
}

/** Signed preview URLs last this long (seconds). */
const PREVIEW_URL_SECONDS = 60 * 60;

export async function listMediaPage(
  workspaceId: string,
  filter: { search?: string; mediaType?: MediaType; take: number },
  storage: MediaStorage,
): Promise<{ items: MediaItem[]; hasMore: boolean }> {
  const rows = await listMedia(workspaceId, {
    ...filter,
    take: filter.take + 1,
  });
  const hasMore = rows.length > filter.take;
  const page = rows.slice(0, filter.take);

  const kindOf = (contentType: string, mediaType: MediaType) =>
    mediaType === "VIDEO"
      ? ("video" as const)
      : BROWSER_IMAGE_TYPES.has(contentType as MediaContentType)
        ? ("image" as const)
        : null;
  const previewPaths = page
    .filter((m) => kindOf(m.contentType, m.mediaType))
    .map((m) => m.storagePath);
  const urls = await storage.signedUrls(previewPaths, PREVIEW_URL_SECONDS);

  return {
    hasMore,
    items: page.map((m) => {
      const kind = kindOf(m.contentType, m.mediaType);
      return {
        id: m.id,
        filename: m.originalFilename ?? "Untitled",
        contentType: m.contentType,
        mediaType: m.mediaType,
        sizeBytes: Number(m.sizeBytes),
        createdAt: m.createdAt,
        uploadedBy: m.uploadedBy?.name ?? m.uploadedBy?.email ?? null,
        previewUrl: kind ? (urls.get(m.storagePath) ?? null) : null,
        previewKind: kind,
      };
    }),
  };
}
