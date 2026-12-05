/**
 * Upload rules and form schemas for the media library. Safe for client and
 * server.
 */
import { z } from "zod";

import { MEDIA_CONTENT_TYPES, type MediaContentType } from "./content-types";

const MIB = 1024 * 1024;

/**
 * Files up to this size go up in one request (the reference doc's Simple
 * Media Upload limit, 50 MiB). Larger files use Supabase's resumable (TUS)
 * upload, when the bucket's limit allows them at all.
 */
export const SINGLE_REQUEST_MAX_BYTES = 50 * MIB;

/** Supabase's resumable upload chunk size: "must be set to 6MB". */
export const RESUMABLE_CHUNK_BYTES = 6 * MIB;

/** "Upload from a URL": how long the server waits for the download. */
export const URL_IMPORT_TIMEOUT_MS = 30_000;

/** "Upload from a URL": largest file the server downloads (one request). */
export const URL_IMPORT_MAX_BYTES = SINGLE_REQUEST_MAX_BYTES;

/** Media page size. */
export const MEDIA_PAGE_SIZE = 48;

export const MEDIA_FILTER_TYPES = ["PHOTO", "VIDEO", "DOCUMENT"] as const;

const filename = z
  .string()
  .trim()
  .min(1, "The file needs a name.")
  .max(255, "File names can be at most 255 characters.");

export const prepareUploadSchema = z.object({
  filename,
  sizeBytes: z.number().int().positive("The file is empty."),
  contentType: z.enum(
    Object.keys(MEDIA_CONTENT_TYPES) as [
      MediaContentType,
      ...MediaContentType[],
    ],
    { error: "That file type isn't supported." },
  ),
});

export const completeUploadSchema = z.object({
  mediaId: z.uuid(),
  filename,
});

export const importUrlSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, "Enter a URL.")
    .max(2048, "That URL is too long.")
    .pipe(z.url({ protocol: /^https?$/, error: "Enter an http(s) URL." })),
});

export const deleteMediaSchema = z.object({ mediaId: z.uuid() });
