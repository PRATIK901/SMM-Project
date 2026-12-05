import "server-only";

import { SNIFF_BYTES } from "@/lib/media/content-types";
import { createClient } from "@/lib/supabase/server";
import { getServerEnv } from "@/server/env";
import {
  findBucketFileSizeLimit,
  findStoredObject,
} from "@/server/repositories/media";
import { UserError } from "@/server/user-error";

/**
 * The media bucket, reached as the signed-in user: Supabase's storage
 * policies (scripts/storage-setup-sql.ts) decide what they may read, upload
 * and delete, on top of the app's own permission checks. Services take a
 * MediaStorage so tests can swap in a fake.
 */
export interface MediaStorage {
  bucket: string;
  /** The bucket's per-file limit in bytes. Throws if the bucket is missing. */
  fileSizeLimit(): Promise<number>;
  /** Size and stored type of an object in the workspace's folder, or null. */
  stat(
    workspaceId: string,
    path: string,
  ): Promise<{ sizeBytes: number; contentType: string | null } | null>;
  /** The object's first SNIFF_BYTES bytes. */
  head(path: string): Promise<Uint8Array>;
  /** The whole object (used when publishing to a network that needs it). */
  read(path: string): Promise<Uint8Array>;
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
  /** Signed read URLs, valid for `expiresIn` seconds, by path. */
  signedUrls(paths: string[], expiresIn: number): Promise<Map<string, string>>;
}

/** Shown to the user (a UserError) so a missing setup step is obvious. */
export class StorageNotSetUpError extends UserError {
  constructor(bucket: string) {
    super(
      `Media storage isn't set up: the bucket "${bucket}" doesn't exist. Run \`npm run storage:setup\`.`,
    );
    this.name = "StorageNotSetUpError";
  }
}

const HEAD_TIMEOUT_MS = 15_000;

/** Reads at most `max` bytes from a response body, then stops the download. */
export async function readAtMost(
  body: ReadableStream<Uint8Array>,
  max: number,
): Promise<Uint8Array> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const out = new Uint8Array(Math.min(total, max));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, out.length - offset);
    out.set(part, offset);
    offset += part.length;
    if (offset >= out.length) break;
  }
  return out;
}

export async function sessionMediaStorage(): Promise<MediaStorage> {
  const bucket = getServerEnv().SUPABASE_STORAGE_BUCKET;
  const supabase = await createClient();
  const files = () => supabase.storage.from(bucket);

  return {
    bucket,
    async fileSizeLimit() {
      const limit = await findBucketFileSizeLimit(bucket);
      if (limit === null) throw new StorageNotSetUpError(bucket);
      return limit;
    },
    stat: (workspaceId, path) => findStoredObject(workspaceId, bucket, path),
    async head(path) {
      const { data, error } = await files().createSignedUrl(path, 60);
      if (error) throw error;
      const response = await fetch(data.signedUrl, {
        headers: { Range: `bytes=0-${SNIFF_BYTES - 1}` },
        signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
      });
      if (!response.ok || !response.body) {
        throw new Error(
          `Couldn't read the uploaded file (${response.status}).`,
        );
      }
      return readAtMost(response.body, SNIFF_BYTES);
    },
    async read(path) {
      const { data, error } = await files().download(path);
      if (error) throw error;
      return new Uint8Array(await data.arrayBuffer());
    },
    async upload(path, bytes, contentType) {
      const { error } = await files().upload(path, bytes, {
        contentType,
        upsert: false,
      });
      if (error) throw error;
    },
    async remove(paths) {
      if (paths.length === 0) return;
      const { error } = await files().remove(paths);
      if (error) throw error;
    },
    async signedUrls(paths, expiresIn) {
      const urls = new Map<string, string>();
      if (paths.length === 0) return urls;
      const { data, error } = await files().createSignedUrls(paths, expiresIn);
      if (error) throw error;
      for (const item of data) {
        if (item.path && item.signedUrl && !item.error) {
          urls.set(item.path, item.signedUrl);
        }
      }
      return urls;
    },
  };
}
